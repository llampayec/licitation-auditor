import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { etapaActual, etapas, llenadoDe, type Etapa, type EstadoEtapa } from '@/core/postulaciones/tuberia';

let db: DB;
const U = 'u-monica';

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
});

function postular(): string {
  const proceso = db.transaction(() =>
    crearProceso(db, { nomenclatura: 'CP-9-2026', origen: 'SEACE', linea: 'CARRETERAS', objeto: 'SUPERVISIÓN' }, U),
  )();
  db.prepare("UPDATE procesos SET decision = 'PARTICIPAR' WHERE id = ?").run(proceso);
  sincronizarPostulacion(db, proceso, { autor: U });
  return proceso;
}

const et = (numero: number, estado: EstadoEtapa, extra: Partial<Etapa> = {}): Etapa => ({
  numero,
  nombre: `Paso ${numero}`,
  corto: `P${numero}`,
  estado,
  hechas: 0,
  total: 0,
  llenado: 0,
  dias: null,
  meta: null,
  vencida: false,
  siSeGana: false,
  ...extra,
});

describe('cuánto se pinta de cada tramo', () => {
  it('lo terminado se pinta entero', () => {
    expect(llenadoDe('TERMINADO', 0, 0)).toBe(1);
  });

  it('lo que no empezó queda vacío', () => {
    expect(llenadoDe('PENDIENTE', 0, 10)).toBe(0);
    expect(llenadoDe('NO_APLICA', 5, 10)).toBe(0);
  });

  it('en curso se pinta lo que lleva el checklist', () => {
    expect(llenadoDe('EN_CURSO', 5, 10)).toBe(0.5);
    expect(llenadoDe('EN_CURSO', 10, 10)).toBe(1);
  });

  it('una etapa empezada se ve empezada aunque no tenga nada hecho', () => {
    expect(llenadoDe('EN_CURSO', 0, 10)).toBeGreaterThan(0);
    expect(llenadoDe('EN_CURSO', 0, 10)).toBeLessThan(0.1);
  });

  it('una etapa abierta sin checklist también', () => {
    expect(llenadoDe('EN_CURSO', 0, 0)).toBeGreaterThan(0);
  });
});

describe('qué etapa se abre', () => {
  it('la que se está trabajando', () => {
    expect(etapaActual([et(3, 'TERMINADO'), et(4, 'EN_CURSO'), et(5, 'PENDIENTE')])).toBe(4);
  });

  it('si ninguna está abierta, la primera que falta', () => {
    expect(etapaActual([et(3, 'TERMINADO'), et(4, 'PENDIENTE'), et(5, 'PENDIENTE')])).toBe(4);
  });

  it('no abre una que depende de ganar si hay otra por delante', () => {
    expect(etapaActual([et(7, 'TERMINADO'), et(8, 'PENDIENTE', { siSeGana: true }), et(9, 'PENDIENTE', { siSeGana: true })])).toBe(9);
  });

  it('si está todo hecho, la última', () => {
    expect(etapaActual([et(3, 'TERMINADO'), et(4, 'TERMINADO')])).toBe(4);
  });

  it('sin etapas no hay ninguna', () => {
    expect(etapaActual([])).toBeNull();
  });
});

describe('las etapas de una convocatoria', () => {
  it('solo las de preparar la propuesta', () => {
    const t = etapas(db, postular(), '2026-11-20', new Set())!;
    expect(t.etapas.map((e) => e.numero)).toEqual([3, 4, 5, 6, 7]);
  });

  it('con las de después de ganar cuando se piden', () => {
    const t = etapas(db, postular(), '2026-11-20', new Set(), { conGanados: true })!;
    expect(t.etapas.map((e) => e.numero)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(t.etapas.filter((e) => e.siSeGana).map((e) => e.numero)).toEqual([8, 9, 10, 11, 12]);
  });

  it('cada tramo trae su etiqueta corta', () => {
    const t = etapas(db, postular(), '2026-11-20', new Set())!;
    expect(t.etapas.find((e) => e.numero === 7)!.corto).toBe('Buena pro');
    expect(t.etapas.find((e) => e.numero === 7)!.nombre).toBe('Seguimiento hasta la buena pro');
  });

  it('el checklist cargado se cuenta en el tramo', () => {
    const t = etapas(db, postular(), '2026-11-20', new Set())!;
    expect(t.etapas.find((e) => e.numero === 4)!.total).toBeGreaterThan(0);
    expect(t.etapas.find((e) => e.numero === 4)!.hechas).toBe(0);
  });

  it('abre una etapa y no ninguna de las que no existen', () => {
    const t = etapas(db, postular(), '2026-11-20', new Set())!;
    expect(t.etapas.some((e) => e.numero === t.actual)).toBe(true);
  });

  it('una convocatoria sin postulación no tiene etapas', () => {
    const suelto = db.transaction(() =>
      crearProceso(db, { nomenclatura: 'CP-10-2026', origen: 'SEACE', linea: 'CARRETERAS', objeto: 'SUPERVISIÓN' }, U),
    )();
    expect(etapas(db, suelto, '2026-11-20', new Set())).toBeNull();
  });
});
