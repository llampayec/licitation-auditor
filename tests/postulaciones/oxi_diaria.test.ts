import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { guardarHallazgosOxi, buscarOxi } from '@/core/postulaciones/engine/oxi';
import { buscarHoy, tocaBuscar, ultimaBusqueda } from '@/core/postulaciones/engine/diaria';
import type { ClienteOcds } from '@/core/cartera/ocds/client';

let db: DB;
beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES ('u', 'm@gbo.pe', 'M', 'x', 'ADMIN')`).run();
});

const hallazgo = (objeto: string, proceso = 'PS N° 003-2026-GR CUSCO/CE-OXI') => ({
  proceso,
  entidad: 'Gobierno Regional de Cusco',
  objeto,
  monto: 25_000_000,
  publicada: '2026-11-10',
  presentacion: '2026-11-28',
  region: 'Cusco',
  url: 'https://www.gob.pe/institucion/regioncusco/informes-publicaciones/1',
});

describe('Obras por Impuestos', () => {
  it('guarda lo nuevo como oportunidad OXI y no repite ni duplica lo que ya está en la cartera', () => {
    db.transaction(() => crearProceso(db, { nomenclatura: null, origen: 'MANUAL', linea: 'Obras por impuestos', objeto: 'MEJORAMIENTO DEL CAMINO VECINAL CRUCE MISHQUERUME LA LAGUNA BUENOS AIRES EN EL DISTRITO X' }, 'u'))();
    const ahora = '2026-11-16T13:00:00Z';
    const n = guardarHallazgosOxi(db, [hallazgo('Supervisión de la obra Mejoramiento de la I.E. 501 en Cusco'), hallazgo('Mejoramiento del camino vecinal cruce Mishquerume La Laguna Buenos Aires en el distrito X', 'PS 9')], ahora);
    expect(n).toBe(1);
    expect(guardarHallazgosOxi(db, [hallazgo('Supervisión de la obra Mejoramiento de la I.E. 501 en Cusco')], ahora)).toBe(0);
    const o = db.prepare('SELECT fuente, url, tipo, presentacion FROM oportunidades').get() as Record<string, string>;
    expect(o).toMatchObject({ fuente: 'OXI', tipo: 'Obras por Impuestos', presentacion: '2026-11-28' });
    expect(o.url).toMatch(/^https:\/\/www\.gob\.pe/);
  });

  it('sin clave de Claude no busca y lo dice', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const r = await buscarOxi(db);
    expect(r.omitida).toMatch(/clave de Claude/);
    vi.unstubAllEnvs();
  });
});

describe('búsqueda diaria', () => {
  it('corre una vez al día desde la hora configurada y guarda el resumen', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    expect(tocaBuscar(db, new Date('2026-11-16T12:00:00Z'))).toBe(false); // 7:00 en Lima, antes de las 8:00
    expect(tocaBuscar(db, new Date('2026-11-16T13:30:00Z'))).toBe(true);
    const cliente = { explorar: async () => ({ results: [], pagination: { num_pages: 1 } }) } as unknown as ClienteOcds;
    const r = await buscarHoy(db, { cliente });
    expect(r.seace.error).toBeUndefined();
    expect(r.oxi.omitida).toBeTruthy();
    expect(ultimaBusqueda(db)?.en).toBe(r.en);
    expect(tocaBuscar(db, new Date(Date.parse(r.en) + 60_000))).toBe(false);
    vi.unstubAllEnvs();
  });
});

describe('decidir una oportunidad', () => {
  it('evaluar la pasa a la cartera en evaluación y postular después usa el mismo proceso', async () => {
    const { evaluarOportunidad, postularOportunidad, descartarOportunidad } = await import('@/core/postulaciones/engine/oportunidades');
    guardarHallazgosOxi(db, [hallazgo('Supervisión de la obra Mejoramiento de la I.E. 501 en Cusco'), hallazgo('Supervisión del hospital de Sicuani', 'PS 7')], '2026-11-16T13:00:00Z');
    const [a, b] = (db.prepare('SELECT id FROM oportunidades ORDER BY id').all() as { id: string }[]).map((x) => x.id);
    const pro = evaluarOportunidad(db, a!, 'u');
    const p = db.prepare('SELECT decision, entidad, valor_referencial, linea FROM procesos WHERE id = ?').get(pro) as Record<string, unknown>;
    expect(p).toMatchObject({ decision: 'EVALUANDO', entidad: 'Gobierno Regional de Cusco', valor_referencial: 25_000_000 });
    expect((db.prepare(`SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = 'PRESENTACION'`).get(pro) as { fecha: string }).fecha).toBe('2026-11-28');
    expect(postularOportunidad(db, a!, 'u')).toBe(pro);
    expect((db.prepare('SELECT decision FROM procesos WHERE id = ?').get(pro) as { decision: string }).decision).toBe('PARTICIPAR');
    expect(db.prepare('SELECT COUNT(*) n FROM procesos').get()).toEqual({ n: 1 });
    descartarOportunidad(db, b!, 'Plazo insuficiente', 'u', 'Presenta en 3 días');
    expect(db.prepare('SELECT estado, motivo_descarte, nota FROM oportunidades WHERE id = ?').get(b)).toEqual({ estado: 'DESCARTADA', motivo_descarte: 'Plazo insuficiente', nota: 'Presenta en 3 días' });
  });
});
