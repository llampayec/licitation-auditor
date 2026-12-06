import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { marcarVisto } from '@/core/centro/novedades';
import { cerrarAviso, resumenAviso } from '@/core/centro/aviso';

let db: DB;
const U = 'u-monica';
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
  marcarVisto(db, U, '2026-11-19T00:00:00.000Z');
  n = 0;
});

const convocatoria = () =>
  db.transaction(() => crearProceso(db, { nomenclatura: `CP-${++n}-2026`, origen: 'SEACE', linea: 'CARRETERAS', objeto: `SUPERVISIÓN DE LA OBRA ${n}` }, U))();

function mueve(proceso: string, antes: string, ahora: string, fecha = '2026-11-20T10:00:00.000Z') {
  db.prepare(
    `INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', ?, 'SEACE', 'CONFIRMADO', 'sistema')
     ON CONFLICT (proceso_id, tipo) DO UPDATE SET fecha = excluded.fecha`,
  ).run(proceso, ahora);
  db.prepare(`INSERT INTO historial (proceso_id, campo, valor_anterior, valor_nuevo, tipo, fecha, autor) VALUES (?, 'hito.PRESENTACION', ?, ?, 'CAMBIO', ?, 'sistema')`).run(proceso, antes, ahora, fecha);
}
const avisa = (proceso: string, texto: string, fecha = '2026-11-20T10:00:00.000Z') =>
  db.prepare(`INSERT INTO historial (proceso_id, campo, valor_anterior, valor_nuevo, tipo, fecha, autor) VALUES (?, 'accion_seace', NULL, ?, 'AVISO', ?, ?)`).run(proceso, texto, fecha, U);

describe('el aviso de cambios', () => {
  it('sin cambios en la cartera no aparece', () => {
    expect(resumenAviso(db, U)).toBeNull();
  });

  it('resume por tipo, contando convocatorias y no líneas', () => {
    const a = convocatoria();
    const b = convocatoria();
    mueve(a, '2026-11-24', '2026-12-02');
    avisa(a, 'Postergación (2026-11-20): Se reprograma por carga laboral del comité');
    avisa(b, 'Elevacion de observaciones (2026-11-20): Motivo Elevacion de observaciones');
    expect(resumenAviso(db, U)).toMatchObject({ conFechas: 1, conAvisos: 1, otras: 0, marco: true });
  });

  it('cerrado, no vuelve por lo mismo; vuelve cuando cambia algo más', () => {
    const a = convocatoria();
    mueve(a, '2026-11-24', '2026-12-02', '2026-11-20T10:00:00.000Z');
    cerrarAviso(db, U, '2026-11-20T11:00:00.000Z');
    expect(resumenAviso(db, U)).toBeNull();
    avisa(a, 'Postergación (2026-11-20): Se reprograma por carga laboral del comité', '2026-11-20T12:00:00.000Z');
    // Vuelve con todo lo que hay desde la marca, que es lo que muestra la lista a la que lleva.
    expect(resumenAviso(db, U)).toMatchObject({ conFechas: 1, conAvisos: 0 });
  });

  it('cerrado, no lo reabre lo que no es un cambio: reimportación del Excel, reversión ni edición propia', () => {
    const a = convocatoria();
    mueve(a, '2026-11-24', '2026-12-02', '2026-11-20T10:00:00.000Z');
    cerrarAviso(db, U, '2026-11-20T11:00:00.000Z');
    const fila = db.prepare(`INSERT INTO historial (proceso_id, campo, valor_anterior, valor_nuevo, tipo, fecha, autor) VALUES (?, 'hito.PRESENTACION', '2026-12-02', '2026-12-02', ?, ?, ?)`);
    fila.run(a, 'EDICION', '2026-11-20T12:00:00.000Z', U);
    fila.run(a, 'MIGRACION', '2026-11-20T13:00:00.000Z', 'sistema');
    fila.run(a, 'CAMBIO', '2026-11-20T14:00:00.000Z', 'reversion');
    fila.run(a, 'DIFERENCIA', '2026-11-20T15:00:00.000Z', 'sistema');
    expect(resumenAviso(db, U)).toBeNull();
  });

  it('marcar visto en el Centro de control también lo apaga', () => {
    mueve(convocatoria(), '2026-11-24', '2026-12-02');
    marcarVisto(db, U, '2026-11-21T00:00:00.000Z');
    expect(resumenAviso(db, U)).toBeNull();
  });

  it('lo nuevo del radar solo no lo dispara', () => {
    db.prepare(
      `INSERT INTO oportunidades (id, ocid, nomenclatura, objeto, valor_referencial, moneda, detectada_en, estado, fuente, tramo, rol, vigencia)
       VALUES ('OPO-0001', 'ocds-1', 'CP-CON-1-2026', 'SUPERVISIÓN', 3000000, 'PEN', '2026-11-20T09:00:00.000Z', 'NUEVA', 'SEACE', 'PRINCIPAL', 'CONSULTORIA', 'VIGENTE_PROBABLE')`,
    ).run();
    expect(resumenAviso(db, U)).toBeNull();
  });
});
