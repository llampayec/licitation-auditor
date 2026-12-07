import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { apagarCronogramaCambiado, corregirFechas, estadoRevision } from '@/core/cartera/cronograma';
import { filtrarCartera } from '@/core/cartera/vista';

let db: DB;
const U = 'u-monica';
const HOY = '2026-11-12';

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
});

function proceso(nom: string, presentacion: string): string {
  const id = db.transaction(() => crearProceso(db, { nomenclatura: nom, origen: 'SEACE', linea: 'COLEGIOS', objeto: 'MEJORAMIENTO' }, U))();
  db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', ?, 'SEACE', 'CONFIRMADO', 'sistema')`).run(id, presentacion);
  db.prepare('UPDATE procesos SET revision_pendiente = 0').run();
  return id;
}

const fecha = (id: string, tipo: string) => (db.prepare('SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = ?').get(id, tipo) as { fecha: string } | undefined)?.fecha;

describe('corregir las fechas desde la ficha', () => {
  it('guarda sólo las que cambian, a nombre de quien las puso', () => {
    const id = proceso('CP-1', '2026-11-23T10:00');
    expect(corregirFechas(db, id, { PRESENTACION: '2026-11-25', BUENA_PRO: '2026-12-02' }, U)).toBe(2);
    expect(fecha(id, 'PRESENTACION')).toBe('2026-11-25');
    expect(fecha(id, 'BUENA_PRO')).toBe('2026-12-02');
    const h = db.prepare(`SELECT campo, autor FROM historial WHERE proceso_id = ? AND campo LIKE 'hito.%' ORDER BY id`).all(id);
    expect(h).toEqual([
      { campo: 'hito.PRESENTACION', autor: U },
      { campo: 'hito.BUENA_PRO', autor: U },
    ]);
  });

  it('una fecha en blanco no borra la guardada', () => {
    const id = proceso('CP-2', '2026-11-23');
    expect(corregirFechas(db, id, { PRESENTACION: '' }, U)).toBe(0);
    expect(fecha(id, 'PRESENTACION')).toBe('2026-11-23');
  });

  it('el mismo día con otra hora no cuenta como cambio', () => {
    const id = proceso('CP-3', '2026-11-23T10:00');
    expect(corregirFechas(db, id, { PRESENTACION: '2026-11-23' }, U)).toBe(0);
    expect(fecha(id, 'PRESENTACION')).toBe('2026-11-23T10:00');
  });

  it('poner las fechas a mano apaga el aviso de cronograma cambiado, sin contar como lectura de la ficha', () => {
    const id = proceso('CP-4', '2026-11-23');
    db.prepare(`UPDATE procesos SET revision_pendiente = 1, motivo_revision = 'Cronograma cambiado', cambio_cronograma_en = ? WHERE id = ?`).run('2026-11-11', id);
    expect(apagarCronogramaCambiado(db, id, U)).toBe(true);
    expect(db.prepare('SELECT revision_pendiente, motivo_revision, cambio_cronograma_en, ultima_revision_ficha FROM procesos WHERE id = ?').get(id)).toEqual({
      revision_pendiente: 0,
      motivo_revision: null,
      cambio_cronograma_en: null,
      ultima_revision_ficha: null,
    });
    expect(apagarCronogramaCambiado(db, id, U)).toBe(false); // sin aviso, no escribe nada
  });
});

describe('color de la revisión en el SEACE', () => {
  it('azul hoy, amarillo al día hábil siguiente, rojo después o si nunca se revisó', () => {
    const id = proceso('CP-R', '2026-11-25');
    const f = new Set<string>();
    expect(estadoRevision(db, id, HOY, f).tono).toBe('ROJO');
    db.prepare('UPDATE procesos SET ultima_revision_ficha = ? WHERE id = ?').run('2026-11-12T15:00:00.000Z', id); // jueves 12, 10:00 Lima
    expect(estadoRevision(db, id, '2026-11-12', f).tono).toBe('AZUL');
    expect(estadoRevision(db, id, '2026-11-13', f).tono).toBe('AMARILLO');
    expect(estadoRevision(db, id, '2026-11-16', f).tono).toBe('ROJO');
    db.prepare('UPDATE procesos SET ultima_revision_ficha = ? WHERE id = ?').run('2026-11-13T15:00:00.000Z', id); // viernes
    expect(estadoRevision(db, id, '2026-11-16', f).tono).toBe('AMARILLO'); // el lunes siguiente
  });
});

describe('filtro de la cartera por fecha y monto', () => {
  it('filtra por rango de presentación y valor referencial, y ordena por monto', () => {
    const fila = (id: string, presentacion: string | null, vr: number | null) => ({ id, presentacion, valorReferencial: vr }) as never;
    const filas = [fila('a', '2026-11-18', 900_000), fila('b', '2026-11-25', 4_000_000), fila('c', null, 6_000_000), fila('d', '2026-12-20', 2_000_000)];
    const ids = (r: { id: string }[]) => r.map((x) => x.id);
    expect(ids(filtrarCartera(filas, { desde: '2026-11-16', hasta: '2026-11-30' }))).toEqual(['a', 'b']);
    // Sin orden elegido, manda la fecha: la presentación más cercana primero y sin fecha al final.
    expect(ids(filtrarCartera(filas, { min: 1_000_000 }))).toEqual(['b', 'd', 'c']);
    expect(ids(filtrarCartera(filas, { min: 1_000_000, max: 5_000_000, orden: 'monto' }))).toEqual(['b', 'd']);
    expect(ids(filtrarCartera(filas, { orden: 'monto' }))).toEqual(['c', 'b', 'd', 'a']);
  });
});
