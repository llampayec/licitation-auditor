import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { queHacerHoy, sinRevisarHoy } from '@/core/centro/hoy';

let db: DB;
const U = 'u-monica';
const HOY = '2026-11-19';
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
  n = 0;
});

const feriados = () => leerConfiguracion(db).feriadosSet;

function convocatoria(presentacion: string | null, opciones: { revisada?: string | null } = {}): string {
  const id = db.transaction(() =>
    crearProceso(db, { nomenclatura: `CP-${++n}-2026`, origen: 'SEACE', linea: 'CARRETERAS', objeto: 'SUPERVISIÓN DE LA OBRA' }, U),
  )();
  if (presentacion) {
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', ?, 'SEACE', 'CONFIRMADO', 'sistema')`).run(id, presentacion);
  }
  const r = opciones.revisada === undefined ? '2026-11-19T09:00:00Z' : opciones.revisada;
  db.prepare('UPDATE procesos SET ultima_revision_ficha = ? WHERE id = ?').run(r, id);
  return id;
}

describe('qué hacer hoy', () => {
  it('ordena por fecha de presentación y pone primero lo que ya venció', () => {
    const lejos = convocatoria('2026-12-10');
    const cerca = convocatoria('2026-11-23');
    const vencida = convocatoria('2026-11-17');
    db.prepare("UPDATE procesos SET decision = 'PARTICIPAR' WHERE id = ?").run(vencida);
    sincronizarPostulacion(db, vencida, { autor: U });
    const r = queHacerHoy(db, HOY, feriados());
    expect(r.tareas.map((t) => t.proceso)).toEqual([vencida, cerca, lejos]);
    expect(r.tareas[0]!.vencida).toBe(true);
  });

  it('entre las vencidas va primero la más reciente, no la más antigua', () => {
    const vieja = convocatoria('2025-11-17');
    const reciente = convocatoria('2026-11-18');
    for (const p of [vieja, reciente]) {
      db.prepare("UPDATE procesos SET decision = 'PARTICIPAR' WHERE id = ?").run(p);
      sincronizarPostulacion(db, p, { autor: U });
    }
    const r = queHacerHoy(db, HOY, feriados());
    expect(r.tareas.map((t) => t.proceso)).toEqual([reciente, vieja]);
  });

  it('una convocatoria vieja que nadie decidió no aparece: no hay nada que hacer con ella', () => {
    convocatoria('2025-11-17');
    expect(queHacerHoy(db, HOY, feriados()).tareas).toEqual([]);
  });

  it('una que venció anteayer sí aparece, con el aviso de verificar la fecha', () => {
    const p = convocatoria('2026-11-17');
    const t = queHacerHoy(db, HOY, feriados()).tareas;
    expect(t.map((x) => x.proceso)).toEqual([p]);
    expect(t[0]!.veredicto.siguiente!.clave).toBe('VERIFICAR_VENCIDA');
  });

  it('deja fuera las que no piden nada', () => {
    const p = convocatoria('2026-11-23');
    db.prepare("UPDATE procesos SET decision = 'DESCARTADO' WHERE id = ?").run(p);
    expect(queHacerHoy(db, HOY, feriados()).tareas).toEqual([]);
  });

  it('una convocatoria sin fecha de presentación no apura y no entra', () => {
    convocatoria(null);
    expect(queHacerHoy(db, HOY, feriados()).tareas).toEqual([]);
  });

  it('corta la lista y dice cuántas quedaron', () => {
    for (let i = 0; i < 8; i++) convocatoria('2026-11-25');
    const r = queHacerHoy(db, HOY, feriados(), { limite: 5 });
    expect(r.tareas).toHaveLength(5);
    expect(r.mas).toBe(3);
  });

  it('cada tarea trae su veredicto y el botón que corresponde', () => {
    convocatoria('2026-11-23');
    const t = queHacerHoy(db, HOY, feriados()).tareas[0]!;
    expect(t.veredicto.texto).toContain('Decidir si se postula');
    expect(t.veredicto.siguiente!.accion).toBe('Decidir si se postula');
    expect(t.faltan).not.toBeNull();
  });
});

describe('las que nadie revisó hoy en el SEACE', () => {
  it('cuenta las que tienen presentación por delante y no se revisaron hoy', () => {
    convocatoria('2026-11-23', { revisada: null });
    convocatoria('2026-11-25', { revisada: '2026-11-18T09:00:00Z' });
    convocatoria('2026-11-27'); // revisada hoy
    const r = sinRevisarHoy(db, HOY);
    expect(r.total).toBe(2);
  });

  it('no cuenta las que ya se presentaron', () => {
    convocatoria('2026-11-17', { revisada: null });
    expect(sinRevisarHoy(db, HOY).total).toBe(0);
  });

  it('señala la más próxima para empezar por ahí', () => {
    convocatoria('2026-12-02', { revisada: null });
    const urgente = convocatoria('2026-11-20', { revisada: null });
    expect(sinRevisarHoy(db, HOY).primera).toBe(urgente);
  });

  it('cuenta aparte las que se presentan en los próximos siete días', () => {
    convocatoria('2026-11-21', { revisada: null });
    convocatoria('2026-12-15', { revisada: null });
    const r = sinRevisarHoy(db, HOY);
    expect(r.total).toBe(2);
    expect(r.proximas).toBe(1);
  });
});
