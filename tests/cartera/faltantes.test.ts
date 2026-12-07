import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { decidirProceso } from '@/core/cartera/decision';
import { veredictoDe } from '@/core/cartera/faltantes';

let db: DB;
const U = 'u-monica';
const HOY = '2026-11-19';
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
  n = 0;
});

/** Una convocatoria del SEACE con su fecha de presentación por delante. */
function convocatoria(presentacion: string | null = '2026-11-24'): string {
  const id = db.transaction(() =>
    crearProceso(db, { nomenclatura: `CP-${++n}-2026`, origen: 'SEACE', linea: 'CARRETERAS', objeto: 'SUPERVISIÓN DE LA OBRA' }, U),
  )();
  if (presentacion) {
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', ?, 'SEACE', 'CONFIRMADO', 'sistema')`).run(id, presentacion);
  }
  return id;
}

const hechasTodas = (id: string) =>
  db
    .prepare(
      `UPDATE actividades SET hecha_en = '2026-11-18T10:00:00Z' WHERE paso_id IN (SELECT pp.id FROM pasos_postulacion pp JOIN postulaciones po ON po.id = pp.postulacion_id WHERE po.proceso_id = ?)`,
    )
    .run(id);

describe('qué le falta a una convocatoria', () => {
  it('una por evaluar no pide nada: nadie está obligado a mirarla', () => {
    expect(veredictoDe(db, convocatoria(), HOY).texto).toBeNull();
  });

  it('una marcada REVISAR pide decir GO o NO GO mientras la fecha está por delante', () => {
    const p = convocatoria();
    decidirProceso(db, p, 'EVALUANDO', U, HOY);
    const v = veredictoDe(db, p, HOY);
    expect(v.faltantes.map((f) => f.clave)).toEqual(['DECIDIR']);
    expect(v.texto).toBe('Decir GO o NO GO.');
  });

  it('una marcada REVISAR con la fecha pasada ya no pide nada', () => {
    const p = convocatoria('2026-11-18');
    decidirProceso(db, p, 'EVALUANDO', U, HOY);
    expect(veredictoDe(db, p, HOY).faltantes).toEqual([]);
  });

  it('una GO pide terminar las tareas de la lista y dice cuántas quedan', () => {
    const p = convocatoria();
    decidirProceso(db, p, 'PARTICIPAR', U, HOY);
    const v = veredictoDe(db, p, HOY);
    expect(v.faltantes.map((f) => f.clave)).toEqual(['EXPEDIENTE']);
    expect(v.texto).toMatch(/^Terminar \d+ tareas de la lista\.$/);
  });

  it('una GO con la lista terminada no pide nada', () => {
    const p = convocatoria();
    decidirProceso(db, p, 'PARTICIPAR', U, HOY);
    hechasTodas(p);
    expect(veredictoDe(db, p, HOY).texto).toBeNull();
  });
});

describe('cuando no hay nada que hacer', () => {
  it('elevada al OECE: no pide tareas y explica por qué', () => {
    const p = convocatoria();
    decidirProceso(db, p, 'PARTICIPAR', U, HOY);
    db.prepare(
      `INSERT INTO acciones_seace (proceso_id, categoria, fecha, accion, leida_en, autor) VALUES (?, 'ELEVACION', '2026-11-16', 'Elevacion de observaciones', '2026-11-19T09:00:00Z', 'sistema')`,
    ).run(p);
    const v = veredictoDe(db, p, HOY);
    expect(v.faltantes).toEqual([]);
    expect(v.advertencias[0]).toContain('elevada al OECE');
    expect(v.advertencias[0]).toContain('16/11');
  });

  it('con NO GO queda cerrada y en silencio', () => {
    const p = convocatoria();
    decidirProceso(db, p, 'DESCARTADO', U, HOY);
    expect(veredictoDe(db, p, HOY).texto).toBeNull();
  });

  it('ya presentada: se espera la buena pro y no se pide nada', () => {
    const p = convocatoria();
    decidirProceso(db, p, 'PARTICIPAR', U, HOY);
    db.prepare("UPDATE procesos SET decision = 'PRESENTADO' WHERE id = ?").run(p);
    expect(veredictoDe(db, p, HOY).faltantes).toEqual([]);
  });
});
