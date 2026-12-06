import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { cerrarAviso, resumenAviso } from '@/core/centro/aviso';

let db: DB;
const U = 'u-monica';
const HOY = '2026-11-20';
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
  n = 0;
});

const convocatoria = () =>
  db.transaction(() => crearProceso(db, { nomenclatura: `CP-${++n}-2026`, origen: 'SEACE', linea: 'CARRETERAS', objeto: `SUPERVISIÓN DE LA OBRA ${n}` }, U))();

function mueve(proceso: string, antes: string, ahora: string, fecha = '2026-11-20T10:00:00.000Z', tipo = 'CAMBIO', autor = 'sistema') {
  db.prepare(
    `INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', ?, 'SEACE', 'CONFIRMADO', 'sistema')
     ON CONFLICT (proceso_id, tipo) DO UPDATE SET fecha = excluded.fecha`,
  ).run(proceso, ahora);
  db.prepare(`INSERT INTO historial (proceso_id, campo, valor_anterior, valor_nuevo, tipo, fecha, autor) VALUES (?, 'hito.PRESENTACION', ?, ?, ?, ?, ?)`).run(proceso, antes, ahora, tipo, fecha, autor);
}
let a = 0;
const accion = (proceso: string, categoria: string, texto: string, leida = '2026-11-20T10:00:00.000Z') =>
  db.prepare(`INSERT INTO acciones_seace (proceso_id, nro, accion, fecha, motivo, categoria, leida_en, autor) VALUES (?, ?, ?, '2026-11-19 10:00:00', NULL, ?, ?, ?)`).run(proceso, ++a, texto, categoria, leida, U);

describe('el aviso de notificaciones', () => {
  it('sin notificaciones no aparece', () => {
    expect(resumenAviso(db, U, HOY)).toBeNull();
  });

  it('resume por tipo', () => {
    const [p, q] = [convocatoria(), convocatoria()];
    mueve(p, '2026-11-24', '2026-12-02');
    accion(p, 'ELEVACION', 'Elevacion de observaciones ante el OSCE');
    accion(q, 'INTEGRACION', 'Integracion de bases');
    accion(q, 'BUENA_PRO', 'Otorgamiento de la buena pro');
    accion(q, 'SUSPENSION', 'Suspensión del procedimiento');
    expect(resumenAviso(db, U, HOY)).toMatchObject({ fechas: 1, elevaciones: 1, bases: 1, buenaPro: 1, otras: 1, total: 5 });
  });

  it('cerrado, no vuelve por lo mismo; vuelve sólo con lo que llegó después', () => {
    const p = convocatoria();
    mueve(p, '2026-11-24', '2026-12-02', '2026-11-20T10:00:00.000Z');
    cerrarAviso(db, U, '2026-11-20T11:00:00.000Z');
    expect(resumenAviso(db, U, HOY)).toBeNull();
    accion(p, 'INTEGRACION', 'Integracion de bases', '2026-11-20T12:00:00.000Z');
    expect(resumenAviso(db, U, HOY)).toMatchObject({ fechas: 0, bases: 1, total: 1, firma: '2026-11-20T12:00:00.000Z' });
  });

  it('cerrado, no lo reabre lo que no es noticia: reimportación del Excel, reversión ni edición propia', () => {
    const p = convocatoria();
    mueve(p, '2026-11-24', '2026-12-02', '2026-11-20T10:00:00.000Z');
    cerrarAviso(db, U, '2026-11-20T11:00:00.000Z');
    mueve(p, '2026-12-02', '2026-12-04', '2026-11-20T12:00:00.000Z', 'EDICION', U);
    mueve(p, '2026-12-04', '2026-12-05', '2026-11-20T13:00:00.000Z', 'MIGRACION', 'sistema');
    mueve(p, '2026-12-05', '2026-12-06', '2026-11-20T14:00:00.000Z', 'CAMBIO', 'reversion');
    expect(resumenAviso(db, U, HOY)).toBeNull();
  });

  it('lo nuevo del radar no lo dispara', () => {
    db.prepare(
      `INSERT INTO oportunidades (id, ocid, nomenclatura, objeto, valor_referencial, moneda, detectada_en, estado, fuente, tramo, rol, vigencia)
       VALUES ('OPO-0001', 'ocds-1', 'CP-CON-1-2026', 'SUPERVISIÓN', 3000000, 'PEN', '2026-11-20T09:00:00.000Z', 'NUEVA', 'SEACE', 'PRINCIPAL', 'CONSULTORIA', 'VIGENTE_PROBABLE')`,
    ).run();
    expect(resumenAviso(db, U, HOY)).toBeNull();
  });
});
