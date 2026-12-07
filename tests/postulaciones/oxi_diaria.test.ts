import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { buscarHoy, tocaBuscar, ultimaBusqueda } from '@/core/postulaciones/engine/diaria';
import type { Convocatoria, Lector } from '@/core/postulaciones/engine/fuentesWeb';
import type { ClienteOcds } from '@/core/cartera/ocds/client';

let db: DB;
beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES ('u', 'm@gbo.pe', 'M', 'x', 'ADMIN')`).run();
});
afterEach(() => vi.unstubAllEnvs());

const cliente = { explorar: async () => ({ results: [], pagination: { num_pages: 1 } }) } as unknown as ClienteOcds;

const conv = (objeto: string, enlace: string): Convocatoria => ({
  codigo: null,
  entidad: 'Gobierno Regional de Cusco',
  objeto,
  monto: 25_000_000,
  moneda: 'PEN',
  publicada: null,
  presentacion: '2099-12-31',
  region: 'Cusco',
  enlace,
});

/** Un lector de mentira que anota qué páginas le pidieron y falla en las que se le diga. */
function lectorDe(respuestas: Record<string, Convocatoria[] | Error>) {
  const pedidas: string[] = [];
  const lector: Lector = {
    traer: async (url) => {
      pedidas.push(url);
      return 'texto de la página';
    },
    extraer: async ({ fuente }) => {
      const r = Object.entries(respuestas).find(([clave]) => fuente.url.includes(clave))?.[1] ?? [];
      if (r instanceof Error) throw r;
      return { convocatorias: r };
    },
  };
  return { lector, pedidas };
}

describe('Obras por Impuestos en la búsqueda diaria', () => {
  it('lee sólo las búsquedas de gob.pe y guarda lo hallado como oportunidad OXI', async () => {
    const { lector, pedidas } = lectorDe({
      'empresa%20privada%20supervisora': [conv('Supervisión de la obra Mejoramiento de la I.E. 501 en Cusco', 'https://www.gob.pe/institucion/regioncusco/noticias/1')],
    });
    const r = await buscarHoy(db, { cliente, lector });
    expect(pedidas.length).toBeGreaterThan(0);
    expect(pedidas.every((u) => u.startsWith('https://www.gob.pe/busquedas'))).toBe(true);
    expect(r.oxi).toMatchObject({ nuevas: 1, fallidas: 0, fuentes: pedidas.length });
    expect(r.oxi.error).toBeUndefined();
    const o = db.prepare('SELECT fuente, tipo, url FROM oportunidades').get();
    expect(o).toEqual({ fuente: 'OXI', tipo: 'Obras por Impuestos', url: 'https://www.gob.pe/institucion/regioncusco/noticias/1' });
  });

  it('una página que falla se dice con su nombre y no tapa lo que las otras encontraron', async () => {
    const { lector } = lectorDe({
      'empresa%20privada%20supervisora': [conv('Supervisión de la obra Mejoramiento de la I.E. 501 en Cusco', 'https://www.gob.pe/institucion/regioncusco/noticias/1')],
      'entidad%20privada%20supervisora': new Error('la fuente respondió 503'),
    });
    const r = await buscarHoy(db, { cliente, lector });
    expect(r.oxi.nuevas).toBe(1);
    expect(r.oxi.fallidas).toBe(1);
    expect(r.oxi.error).toMatch(/entidad privada supervisora: la fuente respondió 503/);
  });

  it('un trozo que el modelo rechaza por tamaño se parte en dos y se vuelve a pedir', async () => {
    const largos: number[] = [];
    const lector: Lector = {
      traer: async () => Array.from({ length: 80 }, (_, i) => `Renglón ${i} del buscador de gob.pe con texto de relleno`).join('\n'),
      extraer: async ({ fuente, texto }) => {
        largos.push(texto.length);
        if (texto.length > 3_000) throw new Error('Groq rechazó la llamada por tamaño. Baje GROQ_MAX_CARACTERES.');
        return { convocatorias: fuente.id === 10 && texto.startsWith('Renglón 0') ? [conv('Supervisión de la obra Mejoramiento de la I.E. 501 en Cusco', 'https://www.gob.pe/institucion/regioncusco/noticias/1')] : [] };
      },
    };
    const r = await buscarHoy(db, { cliente, lector });
    expect(r.oxi.fallidas).toBe(0);
    expect(r.oxi.nuevas).toBe(1);
    expect(largos.some((n) => n > 3_000) && largos.some((n) => n <= 3_000)).toBe(true);
  });

  it('dos avisos con la portada del sitio por enlace no se juntan en uno', async () => {
    const { lector } = lectorDe({
      'empresa%20privada%20supervisora': [
        conv('Supervisión de la obra Mejoramiento de la I.E. 501 en Cusco', 'https://www.gob.pe'),
        conv('Supervisión del Mejoramiento del camino vecinal Mishquerume en Junín', 'https://www.gob.pe/'),
      ],
    });
    const r = await buscarHoy(db, { cliente, lector });
    expect(r.oxi.nuevas).toBe(2);
  });

  it('sin modelo configurado no busca y lo dice, en vez de leer con respuestas inventadas', async () => {
    vi.stubEnv('AI_PROVIDER', '');
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const r = await buscarHoy(db, { cliente });
    expect(r.oxi.omitida).toMatch(/No hay modelo configurado/);
    expect(db.prepare('SELECT COUNT(*) n FROM oportunidades').get()).toEqual({ n: 0 });
  });
});

describe('búsqueda diaria', () => {
  it('corre una vez al día desde la hora configurada y guarda el resumen', async () => {
    expect(tocaBuscar(db, new Date('2026-11-16T12:00:00Z'))).toBe(false); // 7:00 en Lima, antes de las 8:00
    expect(tocaBuscar(db, new Date('2026-11-16T13:30:00Z'))).toBe(true);
    const r = await buscarHoy(db, { cliente, lector: lectorDe({}).lector });
    expect(r.seace.error).toBeUndefined();
    expect(ultimaBusqueda(db)?.en).toBe(r.en);
    expect(tocaBuscar(db, new Date(Date.parse(r.en) + 60_000))).toBe(false);
  });
});
