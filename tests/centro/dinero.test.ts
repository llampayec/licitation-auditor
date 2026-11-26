import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { dineroPostulado, grupoDe } from '@/core/centro/dinero';
import type { ResultadoPostulacion, SituacionPostulacion } from '@/core/postulaciones/db/schema';

let db: DB;
const U = 'u-monica';
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
  n = 0;
});

/** Una convocatoria con su postulación en la situación que se quiera probar. */
function postular(
  valor: number | null,
  situacion: SituacionPostulacion,
  extra: { resultado?: ResultadoPostulacion; adjudicado?: number; moneda?: string; buenaPro?: string } = {},
): string {
  const id = db.transaction(() =>
    crearProceso(db, { nomenclatura: `CP-${++n}`, origen: 'SEACE', linea: 'COLEGIOS', objeto: 'MEJORAMIENTO' }, U),
  )();
  db.prepare('UPDATE procesos SET valor_referencial = ?, moneda = ? WHERE id = ?').run(valor, extra.moneda ?? 'PEN', id);
  db.prepare(
    `INSERT INTO postulaciones (id, proceso_id, situacion, resultado, monto_adjudicado, creado_en, actualizado_en)
     VALUES (?, ?, ?, ?, ?, '2026-11-17T10:00:00Z', '2026-11-17T10:00:00Z')`,
  ).run(`POS-${n}`, id, situacion, extra.resultado ?? null, extra.adjudicado ?? null);
  if (extra.buenaPro) {
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'BUENA_PRO', ?, 'SEACE', 'CONFIRMADO', 'sistema')`).run(id, extra.buenaPro);
  }
  return id;
}

describe('en qué grupo cae cada postulación', () => {
  it('cuenta como ganado tanto la situación como el resultado', () => {
    expect(grupoDe({ situacion: 'GANADA', resultado: null })).toBe('ganado');
    expect(grupoDe({ situacion: 'CERRADA', resultado: 'GANO' })).toBe('ganado');
  });

  it('junta en «sin buena pro» todo lo que se resolvió en contra', () => {
    expect(grupoDe({ situacion: 'NO_GANADA', resultado: null })).toBe('sinBuenaPro');
    expect(grupoDe({ situacion: 'PRESENTADA', resultado: 'DESCALIFICADO_ERROR_FORMAL' })).toBe('sinBuenaPro');
    expect(grupoDe({ situacion: 'PRESENTADA', resultado: 'DESIERTO' })).toBe('sinBuenaPro');
    expect(grupoDe({ situacion: 'CERRADA', resultado: null })).toBe('sinBuenaPro');
  });

  it('una presentada espera mientras su buena pro no llegue', () => {
    expect(grupoDe({ situacion: 'PRESENTADA', resultado: null, buena_pro: '2026-12-01' }, '2026-11-20')).toBe('esperando');
  });

  it('una presentada cuya buena pro ya pasó no está esperando: falta anotar el resultado', () => {
    expect(grupoDe({ situacion: 'PRESENTADA', resultado: null, buena_pro: '2026-07-03' }, '2026-11-20')).toBe('sinResultado');
  });

  it('sin fecha de buena pro no se adivina: sigue esperando', () => {
    expect(grupoDe({ situacion: 'PRESENTADA', resultado: null, buena_pro: null }, '2026-11-20')).toBe('esperando');
    expect(grupoDe({ situacion: 'PRESENTADA', resultado: null })).toBe('esperando');
  });

  it('deja fuera lo que todavía no se decidió postular', () => {
    expect(grupoDe({ situacion: 'EVALUANDO', resultado: null })).toBeNull();
    expect(grupoDe({ situacion: 'NO_POSTULADA', resultado: null })).toBeNull();
  });
});

describe('dinero postulado', () => {
  it('suma lo que está en juego y lo separa de lo ya ganado', () => {
    postular(1_000_000, 'EN_PREPARACION');
    postular(2_000_000, 'EN_PREPARACION');
    postular(3_000_000, 'PRESENTADA');
    postular(4_000_000, 'GANADA');
    postular(5_000_000, 'NO_GANADA');

    const d = dineroPostulado(db);
    expect(d.enPreparacion).toEqual({ n: 2, monto: 3_000_000 });
    expect(d.esperando).toEqual({ n: 1, monto: 3_000_000 });
    expect(d.ganado).toEqual({ n: 1, monto: 4_000_000 });
    expect(d.sinBuenaPro).toEqual({ n: 1, monto: 5_000_000 });
    expect(d.enJuego).toEqual({ n: 3, monto: 6_000_000 });
    expect(d.total).toEqual({ n: 5, monto: 15_000_000 });
  });

  it('no cuenta lo que se está evaluando ni lo descartado', () => {
    postular(1_000_000, 'EN_PREPARACION');
    postular(9_000_000, 'EVALUANDO');
    postular(9_000_000, 'NO_POSTULADA');

    const d = dineroPostulado(db);
    expect(d.total).toEqual({ n: 1, monto: 1_000_000 });
  });

  it('en lo ganado manda el monto adjudicado sobre el valor referencial', () => {
    postular(4_000_000, 'GANADA', { adjudicado: 3_600_000 });
    expect(dineroPostulado(db).ganado).toEqual({ n: 1, monto: 3_600_000 });
  });

  it('usa el valor referencial cuando la ganada no tiene monto adjudicado anotado', () => {
    postular(4_000_000, 'GANADA');
    expect(dineroPostulado(db).ganado).toEqual({ n: 1, monto: 4_000_000 });
  });

  it('cuenta aparte las convocatorias sin valor referencial, en vez de darlas por cero', () => {
    postular(2_000_000, 'PRESENTADA');
    postular(null, 'PRESENTADA');

    const d = dineroPostulado(db);
    expect(d.esperando).toEqual({ n: 2, monto: 2_000_000 });
    expect(d.sinImporte).toBe(1);
  });

  it('deja fuera del total lo que está en otra moneda y dice cuánto quedó fuera', () => {
    postular(2_000_000, 'PRESENTADA');
    postular(500_000, 'PRESENTADA', { moneda: 'USD' });

    const d = dineroPostulado(db);
    expect(d.total).toEqual({ n: 1, monto: 2_000_000 });
    expect(d.otrasMonedas).toEqual([{ moneda: 'USD', n: 1 }]);
  });

  it('sin nada postulado devuelve ceros, no se cae', () => {
    const d = dineroPostulado(db);
    expect(d.total).toEqual({ n: 0, monto: 0 });
    expect(d.ganado).toEqual({ n: 0, monto: 0 });
    expect(d.sinImporte).toBe(0);
    expect(d.otrasMonedas).toEqual([]);
  });
});

describe('el hueco de los resultados sin anotar', () => {
  it('sale del dinero en juego y se cuenta aparte', () => {
    postular(1_000_000, 'EN_PREPARACION');
    postular(2_000_000, 'PRESENTADA', { buenaPro: '2026-12-15' });
    postular(40_000_000, 'PRESENTADA', { buenaPro: '2026-07-03' });

    const d = dineroPostulado(db, 'PEN', '2026-11-20');
    expect(d.sinResultado).toEqual({ n: 1, monto: 40_000_000 });
    expect(d.esperando).toEqual({ n: 1, monto: 2_000_000 });
    expect(d.enJuego).toEqual({ n: 2, monto: 3_000_000 });
  });

  it('el total sigue incluyéndolo: se postuló, aunque no se sepa cómo terminó', () => {
    postular(40_000_000, 'PRESENTADA', { buenaPro: '2026-07-03' });
    const d = dineroPostulado(db, 'PEN', '2026-11-20');
    expect(d.total).toEqual({ n: 1, monto: 40_000_000 });
  });

  it('sin fecha de hoy nada se mueve: la cifra de siempre', () => {
    postular(40_000_000, 'PRESENTADA', { buenaPro: '2026-07-03' });
    const d = dineroPostulado(db);
    expect(d.esperando).toEqual({ n: 1, monto: 40_000_000 });
    expect(d.sinResultado).toEqual({ n: 0, monto: 0 });
  });
});
