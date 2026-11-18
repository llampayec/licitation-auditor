import { describe, it, expect, beforeEach } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso, editarEquipo } from '@/core/cartera/db/repo';
import { aplicarFuente } from '@/core/cartera/engine/diff';
import { recalcular } from '@/core/cartera/engine/recalculo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import {
  bandejaOportunidades,
  contarBandeja,
  datosExportacion,
  detallePostulacion,
  listarPostulaciones,
} from '@/core/postulaciones/db/consultas';
import { agregarActividad, alternarActividad, cambiarFechaLimite, crearOportunidad, postulacionDe, quitarActividad, terminarPaso } from '@/core/postulaciones/db/repo';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { descartarOportunidad } from '@/core/postulaciones/engine/oportunidades';

let db: DB;
const usuario = 'u-monica';
const HOY = '2026-11-09';
const CORTE = '2026-11-10';
let feriados: ReadonlySet<string>;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(usuario);
  feriados = leerConfiguracion(db).feriadosSet;
});

/** Proceso con presentación de propuestas y decisión de postular tomada. */
function enPreparacion(nom: string, presentacion: string, decidida = '2026-11-04T15:00:00.000Z') {
  const id = db.transaction(() => crearProceso(db, { nomenclatura: nom, origen: 'SEACE', linea: 'HOSPITALES' }, usuario))();
  aplicarFuente(
    db,
    id,
    { fuente: 'FICHA_SEACE', campos: { entidad: 'GR PASCO' }, hitos: [{ tipo: 'PRESENTACION', fecha: presentacion }] },
    { autor: usuario, hoy: HOY },
  );
  recalcular(db, id, HOY, leerConfiguracion(db));
  sincronizarPostulacion(db, id, { ahora: decidida });
  editarEquipo(db, id, { decision: 'PARTICIPAR' }, usuario);
  sincronizarPostulacion(db, id, { ahora: decidida, autor: usuario });
  return id;
}

describe('matriz de postulaciones', () => {
  it('muestra las que tienen decisión de postular y deja fuera las que siguen en evaluación', () => {
    enPreparacion('CP CON-SM-1-2026-A-1', '2026-11-20');
    // Un proceso de la cartera sin decisión tomada: su postulación existe pero no está en marcha.
    const sinDecidir = db.transaction(() =>
      crearProceso(db, { nomenclatura: 'CP CON-SM-2-2026-B-1', origen: 'SEACE', linea: 'HOSPITALES' }, usuario),
    )();
    sincronizarPostulacion(db, sinDecidir, { ahora: '2026-11-04T15:00:00.000Z' });
    const enMarcha = listarPostulaciones(db, {}, HOY, feriados, CORTE);
    expect(enMarcha.map((f) => f.proceso.nomenclatura)).toEqual(['CP CON-SM-1-2026-A-1']);
    expect(listarPostulaciones(db, { vista: 'sin_decidir' }, HOY, feriados, CORTE)).toHaveLength(1);
    expect(listarPostulaciones(db, { vista: 'todas' }, HOY, feriados, CORTE)).toHaveLength(2);
  });

  it('calcula días en cancha, paso más lento y días que faltan', () => {
    enPreparacion('CP CON-SM-1-2026-A-1', '2026-11-20');
    const [f] = listarPostulaciones(db, {}, HOY, feriados, CORTE);
    expect(f!.faltan).toBe(9); // del lun 9 al vie 20 de noviembre
    // Decidida el miércoles 4; el paso 4 lleva 3 días hábiles al lunes 9.
    expect(f!.pasos.find((p) => p.numero === 4)!.dias).toBe(3);
    expect(f!.masLento!.numero).toBe(3);
    expect(f!.masLento!.responsable).toBe('Por definir');
    expect(f!.periodo).toBe('ANTES');
  });

  it('filtra por paso en curso y por periodo', () => {
    const id = enPreparacion('CP CON-SM-1-2026-A-1', '2026-11-20');
    const post = postulacionDe(db, id)!;
    terminarPaso(db, post.id, 4, '2026-11-06T15:00:00.000Z', 'EQUIPO', { autor: usuario, procesoId: id });
    enPreparacion('CP CON-SM-2-2026-B-1', '2026-11-25', '2026-11-11T15:00:00.000Z');
    expect(listarPostulaciones(db, { paso: '4' }, HOY, feriados, CORTE)).toHaveLength(1);
    expect(listarPostulaciones(db, { periodo: 'DESPUES' }, HOY, feriados, CORTE)).toHaveLength(1);
    expect(listarPostulaciones(db, { periodo: 'ANTES' }, HOY, feriados, CORTE)).toHaveLength(1);
  });

  it('la ficha trae los 12 pasos con sus puntos de control', () => {
    const id = enPreparacion('CP CON-SM-1-2026-A-1', '2026-11-20');
    const d = detallePostulacion(db, id, HOY, feriados)!;
    expect(d.pasos).toHaveLength(12);
    const p4 = d.pasos.find((x) => x.paso.numero === 4)!;
    expect(p4.catalogo.nombre).toBe('Propuesta técnica');
    expect(p4.responsable).toBe('Mónica');
    // Las actividades de cada paso las define GBO; hasta entonces el catálogo no trae ninguna.
    expect(p4.puntos).toEqual([]);
  });
});

describe('actividades manuales', () => {
  it('se agregan a un paso, se marcan y se quitan', () => {
    const id = enPreparacion('CP CON-SM-1-2026-A-1', '2026-11-20');
    const post = postulacionDe(db, id)!;
    agregarActividad(db, post.id, 4, '  Armar plantel clave ', '2026-11-12', '2026-11-09T15:00:00.000Z', { autor: usuario, procesoId: id });
    agregarActividad(db, post.id, 4, '   ', '2026-11-12', '2026-11-09T15:00:00.000Z', { autor: usuario, procesoId: id });
    // El paso ya trae el checklist estándar: lo que se agrega a mano se distingue por no venir del catálogo.
    const propias = () =>
      detallePostulacion(db, id, HOY, feriados)!.pasos.find((x) => x.paso.numero === 4)!.actividades.filter((a) => !a.delChecklist);
    expect(propias().map((a) => [a.nombre, a.fecha_limite])).toEqual([['Armar plantel clave', '2026-11-12']]);
    // Sin fecha límite válida no se registra.
    expect(() => agregarActividad(db, post.id, 4, 'Sin fecha', '', '2026-11-09T15:00:00.000Z', { autor: usuario, procesoId: id })).toThrow();
    cambiarFechaLimite(db, propias()[0]!.id, '2026-11-14', { autor: usuario, procesoId: id });
    expect(() => cambiarFechaLimite(db, propias()[0]!.id, '', { autor: usuario, procesoId: id })).toThrow();
    alternarActividad(db, propias()[0]!.id, true, '2026-11-10T15:00:00.000Z', { autor: usuario, procesoId: id });
    expect(propias()[0]).toMatchObject({ fecha_limite: '2026-11-14', hecha_en: '2026-11-10T15:00:00.000Z', hecha_por: 'Mónica' });
    // El paso 5 no tiene checklist estándar, así que sigue vacío.
    expect(detallePostulacion(db, id, HOY, feriados)!.pasos.find((x) => x.paso.numero === 5)!.actividades).toEqual([]);
    quitarActividad(db, propias()[0]!.id);
    expect(propias()).toEqual([]);
  });
});

describe('bandeja', () => {
  function oportunidad(ocid: string, presentacion: string | null = null) {
    return crearOportunidad(
      db,
      {
        ocid,
        nomenclatura: `CP CON-SM-${ocid}-2026-X-1`,
        objeto: 'SUPERVISION',
        tipo: 'Concurso Público para Consultoría',
        presentacion,
        linea_sugerida: 'HOSPITALES',
        criterio_id: 1,
      },
      '2026-11-09T12:00:00.000Z',
    )!;
  }

  it('separa lo pendiente de lo decidido y cuenta cada estado', () => {
    oportunidad('1', '2026-11-30');
    const b = oportunidad('2');
    descartarOportunidad(db, b.id, 'Plazo insuficiente', usuario);
    expect(bandejaOportunidades(db).map((o) => o.ocid)).toEqual(['1']);
    const decididas = bandejaOportunidades(db, { estado: 'decididas' });
    expect(decididas).toHaveLength(1);
    expect(decididas[0]!.motivo_descarte).toBe('Plazo insuficiente');
    expect(decididas[0]!.decidida_por_nombre).toBe('Mónica');
    expect(decididas[0]!.criterio_nombre).toContain('Consultoría de obra');
    expect(contarBandeja(db)).toEqual({ nuevas: 1, evaluando: 0, postuladas: 0, descartadas: 1 });
  });

  it('ordena primero las que presentan antes', () => {
    oportunidad('tarde', '2026-12-20');
    oportunidad('pronto', '2026-11-12');
    oportunidad('sinfecha');
    expect(bandejaOportunidades(db).map((o) => o.ocid)).toEqual(['pronto', 'tarde', 'sinfecha']);
  });
});

describe('datos de la exportación', () => {
  it('entrega oportunidades, postulaciones, pasos y puntos de control', () => {
    enPreparacion('CP CON-SM-1-2026-A-1', '2026-11-20');
    crearOportunidad(db, { ocid: 'o-1', nomenclatura: 'CP X', objeto: 'SUPERVISION', criterio_id: 1 }, '2026-11-09T12:00:00.000Z');
    const d = datosExportacion(db, HOY, feriados, CORTE);
    expect(d.catalogo).toHaveLength(12);
    expect(d.oportunidades).toHaveLength(1);
    expect(d.postulaciones).toHaveLength(1);
    expect(d.postulaciones[0]!.pasos).toHaveLength(12);
    expect(d.puntos).toEqual([]);
  });
});
