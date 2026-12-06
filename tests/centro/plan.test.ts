import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso, editarEquipo } from '@/core/cartera/db/repo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { pasoDe, postulacionDe } from './ayuda';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import {
  actividadHecha,
  centroDeControl,
  deshacerCierre,
  iniciarCalidadDesdeRevision,
  terminarDesdeCentro,
  restarHabiles,
  urgenciaDe,
} from '@/core/centro/plan';
import { agregarActividad } from '@/core/postulaciones/db/repo';

let db: DB;
const U = 'u-monica';
const HOY = '2026-11-12'; // jueves

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
});

function propuesta(nom: string, presentacion: string, objeto = 'MEJORAMIENTO DEL SERVICIO EDUCATIVO'): { proceso: string; post: string } {
  const proceso = db.transaction(() => crearProceso(db, { nomenclatura: nom, origen: 'SEACE', linea: 'COLEGIOS', objeto }, U))();
  db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', ?, 'SEACE', 'CONFIRMADO', 'sistema')`).run(proceso, presentacion);
  editarEquipo(db, proceso, { decision: 'PARTICIPAR' }, U);
  sincronizarPostulacion(db, proceso, { autor: U });
  return { proceso, post: postulacionDe(db, proceso)!.id };
}

describe('plan contrarreloj', () => {
  const sinFeriados = new Set<string>();
  it('retrocede días hábiles saltando fines de semana y feriados', () => {
    expect(restarHabiles('2026-11-16', 1, sinFeriados)).toBe('2026-11-13'); // lunes → viernes
    expect(restarHabiles('2026-11-16', 3, sinFeriados)).toBe('2026-11-11');
    expect(restarHabiles('2026-11-16', 1, new Set(['2026-11-13']))).toBe('2026-11-12');
  });
  it('clasifica la urgencia', () => {
    expect(urgenciaDe('2026-11-11', HOY, sinFeriados)).toBe('ATRASADA');
    expect(urgenciaDe(HOY, HOY, sinFeriados)).toBe('HOY');
    expect(urgenciaDe('2026-11-16', HOY, sinFeriados)).toBe('PRONTO');
    expect(urgenciaDe('2026-11-25', HOY, sinFeriados)).toBe('LUEGO');
  });

  it('reparte los hitos hacia atrás y propone cerrar cada paso sin tareas', () => {
    propuesta('CP-1', '2026-11-23');
    const c = centroDeControl(db, HOY, leerConfiguracion(db));
    expect(c.planes).toHaveLength(1);
    const venc = Object.fromEntries(c.planes[0]!.hitos.map((h) => [h.paso, h.vence]));
    expect(venc).toEqual({ 3: '2026-11-16', 4: '2026-11-18', 5: '2026-11-19', 6: '2026-11-20' });
    const a3 = c.acciones.find((a) => a.paso === 3)!;
    expect(a3.tipo).toBe('TERMINAR');
    expect(a3.texto).toBe('Formalizar la coordinación con el cliente postor');
    expect(a3.urgencia).toBe('PRONTO');
    expect(c.acciones.find((a) => a.paso === 6)?.tipo).toBe('CALIDAD');
    expect(c.calendario.some((e) => e.tipo === 'PRESENTACION' && e.fecha === '2026-11-23')).toBe(true);
  });

  it('el paso es una sola línea con su avance, no una línea por tarea', () => {
    const { proceso, post } = propuesta('CP-4', '2026-11-23');
    agregarActividad(db, post, 4, 'Pedir cartas de compromiso', '2026-11-11', new Date().toISOString(), { autor: U, procesoId: proceso });
    let c = centroDeControl(db, HOY, leerConfiguracion(db));
    const p4 = c.acciones.filter((x) => x.paso === 4);
    expect(p4).toHaveLength(1);
    expect(p4[0]!.tipo).toBe('TERMINAR');
    // Una tarea con fecha propia y vencida adelanta la del paso, aunque no se muestre sola.
    expect(p4[0]!.urgencia).toBe('ATRASADA');
    expect(c.acciones[0]!.clave).toBe(p4[0]!.clave);
    const antes = p4[0]!.avance!;
    expect(antes.total).toBeGreaterThan(1);
    expect(antes.hechas).toBe(0);

    const tarea = db
      .prepare(`SELECT a.id FROM actividades a JOIN pasos_postulacion pp ON pp.id = a.paso_id WHERE pp.postulacion_id = ? AND a.nombre = 'Pedir cartas de compromiso'`)
      .get(post) as { id: number };
    actividadHecha(db, tarea.id, true, { usuario: U });
    c = centroDeControl(db, HOY, leerConfiguracion(db));
    const despues = c.acciones.find((x) => x.paso === 4)!;
    expect(despues.avance!.hechas).toBe(1);
    expect(despues.urgencia).not.toBe('ATRASADA');
  });

  it('cerrar un paso lo saca de la lista; deshacer lo reabre', () => {
    const { post } = propuesta('CP-2', '2026-11-23');
    terminarDesdeCentro(db, post, 3, { usuario: U });
    expect(pasoDe(db, post, 3)!.estado).toBe('TERMINADO');
    const hoy = hoyLima();
    const c = centroDeControl(db, hoy, leerConfiguracion(db));
    expect(c.acciones.some((a) => a.paso === 3)).toBe(false);
    expect(c.hechos.some((h) => h.paso === 3)).toBe(true);
    deshacerCierre(db, post, 3, hoy, { usuario: U });
    expect(pasoDe(db, post, 3)!.estado).toBe('EN_CURSO');
  });

  it('con resultado del control de calidad toca enviar; enviar la deja presentada y se puede deshacer', () => {
    const { proceso, post } = propuesta('CP-3', '2026-11-23');
    db.prepare(`INSERT INTO qc_revisiones (id, postulacion_id, nombre, objeto, creado_por, creado_en) VALUES ('REV-0001', ?, 'x', 'consultoria', ?, ?)`).run(post, U, new Date().toISOString());
    iniciarCalidadDesdeRevision(db, post, U);
    expect(pasoDe(db, post, 6)!.estado).toBe('EN_CURSO');
    db.prepare(`INSERT INTO qc_corridas (id, revision_id, estado, proveedor, modelo, iniciada_en, usuario) VALUES ('RUN-1','REV-0001','terminada','simulado','simulado',?,?)`).run(new Date().toISOString(), U);
    let c = centroDeControl(db, HOY, leerConfiguracion(db));
    const envio = c.acciones.find((a) => a.paso === 6)!;
    expect(envio.tipo).toBe('ENVIAR');
    expect(envio.vence).toBe('2026-11-23');
    terminarDesdeCentro(db, post, 6, { usuario: U });
    expect(postulacionDe(db, proceso)!.situacion).toBe('PRESENTADA');
    const hoy = hoyLima();
    c = centroDeControl(db, hoy, leerConfiguracion(db));
    expect(c.hechos.some((h) => h.tipo === 'ENVIO')).toBe(true);
    deshacerCierre(db, post, 6, hoy, { usuario: U });
    expect(postulacionDe(db, proceso)!.situacion).toBe('EN_PREPARACION');
    expect(pasoDe(db, post, 6)!.estado).toBe('EN_CURSO');
  });

  it('las oportunidades del radar aparecen para decidir, la de mayor monto primero', () => {
    const op = (id: string, tramo: string, monto: number | null) =>
      db.prepare(`INSERT INTO oportunidades (id, ocid, objeto, entidad, detectada_en, presentacion, estado, tramo, vigencia, valor_referencial)
                  VALUES (?, ?, 'SUPERVISION DE OBRA HOSPITAL', 'GR Puno', ?, NULL, 'NUEVA', ?, 'VIGENTE_PROBABLE', ?)`).run(id, id, HOY, tramo, monto);
    op('OPO-0001', 'PRINCIPAL', 1_200_000);
    op('OPO-0002', 'PRINCIPAL', 5_000_000);
    op('OPO-0003', 'FUERA_DE_SEGUIMIENTO', 75_000); // la de S/ 75 mil que GBO vio arriba
    const c = centroDeControl(db, HOY, leerConfiguracion(db));
    expect(c.decisiones.filter((d) => d.tipo === 'OPORTUNIDAD').map((d) => d.id)).toEqual(['OPO-0002', 'OPO-0001']);
  });
});
