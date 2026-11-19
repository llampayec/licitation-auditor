import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { alertasAbiertas, cerrarAlertas } from '@/core/centro/alertas';

let db: DB;
const U = 'u-monica';
const W = 'u-willy';
let n = 0;

const AHORA = '2026-11-19T12:00:00Z';

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'w@gbo.pe', 'Willy', 'x', 'ADMIN')`).run(W);
  n = 0;
});

function convocatoria(nomenclatura = `CP-${++n}-2026`): string {
  return db.transaction(() => crearProceso(db, { nomenclatura, origen: 'SEACE', linea: 'CARRETERAS', objeto: 'SUPERVISIÓN DE LA OBRA' }, U))();
}

/** Una fecha que se movió, tal como la escribe la lectura del SEACE. */
function movio(proceso: string, hito: string, antes: string | null, ahora: string, opciones: { tipo?: string; fecha?: string } = {}): number {
  const r = db
    .prepare('INSERT INTO historial (fecha, autor, proceso_id, campo, valor_anterior, valor_nuevo, tipo) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(opciones.fecha ?? '2026-11-19T09:25:00Z', 'sistema', proceso, `hito.${hito}`, antes, ahora, opciones.tipo ?? 'DIFERENCIA');
  return Number(r.lastInsertRowid);
}

describe('qué abre una alerta', () => {
  it('una fecha que se movió, con el antes y el después', () => {
    const p = convocatoria();
    movio(p, 'PRESENTACION', '2026-11-20', '2026-11-24');
    const [a] = alertasAbiertas(db, U, AHORA);
    expect(a!.cambios).toHaveLength(1);
    expect(a!.cambios[0]!.nombre).toBe('Presentación');
    expect(a!.cambios[0]!.antes).toBe('2026-11-20');
    expect(a!.cambios[0]!.ahora).toBe('2026-11-24');
    expect(a!.cambios[0]!.corrimiento).toBe(4);
  });

  it('cuenta los días hacia atrás cuando la fecha se adelanta', () => {
    const p = convocatoria();
    movio(p, 'PRESENTACION', '2026-11-24', '2026-11-20');
    expect(alertasAbiertas(db, U, AHORA)[0]!.cambios[0]!.corrimiento).toBe(-4);
  });

  it('la presentación y la integración son de tono alto; las demás, normal', () => {
    const uno = convocatoria('CP-PRES-2026');
    movio(uno, 'PRESENTACION', '2026-11-20', '2026-11-24');
    const otro = convocatoria('CP-BP-2026');
    movio(otro, 'BUENA_PRO', '2026-11-23', '2026-12-02');
    const r = alertasAbiertas(db, U, AHORA);
    expect(r.find((x) => x.nomenclatura === 'CP-PRES-2026')!.tono).toBe('ALTA');
    expect(r.find((x) => x.nomenclatura === 'CP-BP-2026')!.tono).toBe('NORMAL');
    // Lo que mueve el plan va primero, aunque lo otro sea más reciente.
    expect(r[0]!.nomenclatura).toBe('CP-PRES-2026');
  });

  it('una corrección escrita a mano no le avisa a quien la escribió', () => {
    const p = convocatoria();
    movio(p, 'PRESENTACION', '2026-11-20', '2026-11-24', { tipo: 'EDICION' });
    expect(alertasAbiertas(db, U, AHORA)).toHaveLength(0);
  });

  it('solo cambió la hora: el día es el mismo y no hay nada que reordenar', () => {
    const p = convocatoria();
    movio(p, 'PRESENTACION', '2026-11-24', '2026-11-24 23:59');
    expect(alertasAbiertas(db, U, AHORA)).toHaveLength(0);
  });

  it('una fecha que se completa por primera vez no es un cambio', () => {
    const p = convocatoria();
    movio(p, 'BUENA_PRO', null, '2026-12-02');
    expect(alertasAbiertas(db, U, AHORA)).toHaveLength(0);
  });

  it('una convocatoria cerrada ya no avisa', () => {
    const p = convocatoria();
    movio(p, 'PRESENTACION', '2026-11-20', '2026-11-24');
    db.prepare("UPDATE procesos SET cerrado_en = '2026-11-19T10:00:00Z' WHERE id = ?").run(p);
    expect(alertasAbiertas(db, U, AHORA)).toHaveLength(0);
  });

  it('el mismo hito movido dos veces vale una vez, con lo último', () => {
    const p = convocatoria();
    movio(p, 'PRESENTACION', '2026-11-20', '2026-11-22', { fecha: '2026-11-19T09:00:00Z' });
    movio(p, 'PRESENTACION', '2026-11-22', '2026-11-24', { fecha: '2026-11-19T09:25:00Z' });
    const [a] = alertasAbiertas(db, U, AHORA);
    expect(a!.cambios).toHaveLength(1);
    expect(a!.cambios[0]!.ahora).toBe('2026-11-24');
  });

  it('agrupa por convocatoria y pone la presentación antes que el resto', () => {
    const p = convocatoria();
    movio(p, 'BUENA_PRO', '2026-11-23', '2026-12-02');
    movio(p, 'PRESENTACION', '2026-11-20', '2026-11-24');
    const r = alertasAbiertas(db, U, AHORA);
    expect(r).toHaveLength(1);
    expect(r[0]!.cambios.map((c) => c.hito)).toEqual(['PRESENTACION', 'BUENA_PRO']);
  });
});

describe('el acuse', () => {
  it('«Entendido» cierra solo esos cambios', () => {
    const p = convocatoria();
    const id = movio(p, 'PRESENTACION', '2026-11-20', '2026-11-24');
    movio(convocatoria(), 'PRESENTACION', '2026-11-20', '2026-11-25');
    expect(cerrarAlertas(db, U, [id], AHORA)).toBe(1);
    const r = alertasAbiertas(db, U, AHORA);
    expect(r).toHaveLength(1);
    expect(r[0]!.proceso).not.toBe(p);
  });

  it('es de cada persona: que Mónica lo vea no lo cierra para Willy', () => {
    const p = convocatoria();
    const id = movio(p, 'PRESENTACION', '2026-11-20', '2026-11-24');
    cerrarAlertas(db, U, [id], AHORA);
    expect(alertasAbiertas(db, U, AHORA)).toHaveLength(0);
    expect(alertasAbiertas(db, W, AHORA)).toHaveLength(1);
  });

  it('si la fecha vuelve a moverse, es una alerta nueva aunque la anterior esté cerrada', () => {
    const p = convocatoria();
    const id = movio(p, 'PRESENTACION', '2026-11-20', '2026-11-24', { fecha: '2026-11-19T09:00:00Z' });
    cerrarAlertas(db, U, [id], AHORA);
    expect(alertasAbiertas(db, U, AHORA)).toHaveLength(0);
    movio(p, 'PRESENTACION', '2026-11-24', '2026-11-27', { fecha: '2026-11-19T11:00:00Z' });
    expect(alertasAbiertas(db, U, AHORA)).toHaveLength(1);
  });

  it('cerrar dos veces no se cuenta dos veces', () => {
    const p = convocatoria();
    const id = movio(p, 'PRESENTACION', '2026-11-20', '2026-11-24');
    cerrarAlertas(db, U, [id], AHORA);
    expect(cerrarAlertas(db, U, [id], AHORA)).toBe(0);
  });
});

describe('confirmar las fechas apaga la marca de la cartera', () => {
  it('deja cambio_cronograma_en en nulo', async () => {
    const { confirmarFichaSeace } = await import('@/core/centro/plan');
    const p = convocatoria();
    db.prepare("UPDATE procesos SET cambio_cronograma_en = '2026-11-19' WHERE id = ?").run(p);
    confirmarFichaSeace(db, p, { usuario: U });
    const r = db.prepare('SELECT cambio_cronograma_en c FROM procesos WHERE id = ?').get(p) as { c: string | null };
    expect(r.c).toBeNull();
  });
});
