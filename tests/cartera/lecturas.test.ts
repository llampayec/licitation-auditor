import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { ahoraISO } from '@/core/cartera/db/repo';
import { aplicarFuente } from '@/core/cartera/engine/diff';
import { lecturasDesde } from '@/core/cartera/lecturas';
import { corregirFechaSeace } from '@/core/cartera/cronograma';

let db: DB;

const proceso = (id: string, presentacion: string) => {
  db.prepare(
    `INSERT INTO procesos (id, nomenclatura, origen, entidad, objeto, valor_referencial, moneda, creado_en, creado_por, actualizado_en)
     VALUES (?, ?, 'SEACE', 'GR', 'SUPERVISIÓN DE LA OBRA DEL HOSPITAL', 2000000, 'PEN', '2026-11-01', 'sistema', '2026-11-01')`,
  ).run(id, `CP-${id}`);
  aplicarFuente(db, id, { fuente: 'SEACE', campos: {}, hitos: [{ tipo: 'PRESENTACION', fecha: presentacion, hora: null }] }, { autor: 'sistema', hoy: '2026-12-07' });
};

/** Lo que hace la ruta de la extensión: la captura y, en el mismo instante, las fechas que mueve. */
const leer = (id: string, usuario: string, presentacion: string) => {
  const en = ahoraISO();
  db.prepare(`INSERT INTO capturas_ficha (proceso_id, capturado_en, usuario, nomenclatura, cronograma) VALUES (?, ?, ?, ?, '[]')`).run(id, en, usuario, `CP-${id}`);
  aplicarFuente(db, id, { fuente: 'FICHA_SEACE', campos: {}, hitos: [{ tipo: 'PRESENTACION', fecha: presentacion, hora: '23:59' }] }, { autor: usuario, hoy: '2026-12-07' });
  return en;
};

beforeEach(() => {
  db = abrirBase(':memory:');
});

describe('la ficha recién leída, para avisar en la plataforma abierta', () => {
  it('trae la lectura con la fecha que cambió, de antes a después', () => {
    proceso('PRO-0001', '2026-12-10');
    const antes = new Date(Date.now() - 1000).toISOString();
    leer('PRO-0001', 'U-1', '2026-12-18');
    const [l] = lecturasDesde(db, 'U-1', antes);
    expect(l).toMatchObject({ procesoId: 'PRO-0001', nomenclatura: 'CP-PRO-0001' });
    expect(l!.cambios).toEqual([{ tipo: 'PRESENTACION', antes: '2026-12-10', despues: '2026-12-18 23:59' }]);
  });

  it('una lectura que confirma las mismas fechas llega sin cambios', () => {
    proceso('PRO-0001', '2026-12-10');
    const antes = new Date(Date.now() - 1000).toISOString();
    db.prepare(`INSERT INTO capturas_ficha (proceso_id, capturado_en, usuario, nomenclatura, cronograma) VALUES ('PRO-0001', ?, 'U-1', 'CP-PRO-0001', '[]')`).run(ahoraISO());
    expect(lecturasDesde(db, 'U-1', antes)).toMatchObject([{ procesoId: 'PRO-0001', cambios: [] }]);
  });

  it('sólo lo de quien pregunta y sólo después del momento pedido', () => {
    proceso('PRO-0001', '2026-12-10');
    proceso('PRO-0002', '2026-12-11');
    leer('PRO-0001', 'U-1', '2026-12-18');
    const despues = new Date(Date.now() + 5).toISOString();
    expect(lecturasDesde(db, 'U-1', despues)).toEqual([]);
    const antes = new Date(Date.now() - 60_000).toISOString();
    leer('PRO-0002', 'U-2', '2026-12-20');
    expect(lecturasDesde(db, 'U-1', antes).map((l) => l.procesoId)).toEqual(['PRO-0001']);
    expect(lecturasDesde(db, 'U-2', antes).map((l) => l.procesoId)).toEqual(['PRO-0002']);
  });

  it('una lectura guardada en el mismo milisegundo del cursor no se pierde', () => {
    proceso('PRO-0001', '2026-12-10');
    const en = leer('PRO-0001', 'U-1', '2026-12-18');
    expect(lecturasDesde(db, 'U-1', en).map((l) => l.procesoId)).toEqual(['PRO-0001']);
  });

  it('con más de veinte juntas trae las veinte más recientes, de la más vieja a la más nueva', () => {
    const fila = db.prepare(`INSERT INTO capturas_ficha (proceso_id, capturado_en, usuario, nomenclatura, cronograma) VALUES ('PRO-0001', ?, 'U-1', 'CP-PRO-0001', '[]')`);
    proceso('PRO-0001', '2026-12-10');
    for (let i = 0; i < 25; i++) fila.run(`2026-12-07T15:00:${String(i).padStart(2, '0')}.000Z`);
    const leidas = lecturasDesde(db, 'U-1', '2026-12-07T14:00:00.000Z').map((l) => l.en);
    expect(leidas).toHaveLength(20);
    expect(leidas[0]).toBe('2026-12-07T15:00:05.000Z');
    expect(leidas.at(-1)).toBe('2026-12-07T15:00:24.000Z');
  });

  it('una fecha editada a mano en esos segundos no cuenta como parte de la lectura', () => {
    proceso('PRO-0001', '2026-12-10');
    const antes = new Date(Date.now() - 1000).toISOString();
    db.prepare(`INSERT INTO capturas_ficha (proceso_id, capturado_en, usuario, nomenclatura, cronograma) VALUES ('PRO-0001', ?, 'U-1', 'CP-PRO-0001', '[]')`).run(ahoraISO());
    corregirFechaSeace(db, 'PRO-0001', 'PRESENTACION', '2026-12-22', 'U-1');
    expect(lecturasDesde(db, 'U-1', antes)).toMatchObject([{ procesoId: 'PRO-0001', cambios: [] }]);
  });
});
