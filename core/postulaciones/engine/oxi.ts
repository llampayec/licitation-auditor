import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { DB } from '@/lib/db';
import { crearOportunidad, criteriosActivos } from '../db/repo';
import { lineaSugerida, normalizar } from './busqueda';

/**
 * Búsqueda de Obras por Impuestos (Ley 29230). Estos procesos no pasan por el SEACE: cada entidad publica la convocatoria
 * de la Entidad Privada Supervisora en su página de gob.pe, y ProInversión y el MEF difunden algunos. Se buscan en internet
 * con la herramienta de búsqueda de Claude y se guardan como oportunidades con su enlace a la fuente.
 */

export interface ResultadoOxi {
  revisadas: number;
  nuevas: number;
  /** Motivo por el que no se buscó (falta la clave de Claude). */
  omitida?: string;
  busquedas?: number;
}

const Hallazgo = z.object({
  proceso: z.string().nullish(),
  entidad: z.string().nullish(),
  objeto: z.string().min(10),
  monto: z.number().nullish(),
  publicada: z.string().nullish(),
  presentacion: z.string().nullish(),
  region: z.string().nullish(),
  url: z.string().url(),
});
type Hallazgo = z.infer<typeof Hallazgo>;

const fecha = (v: string | null | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

function instrucciones(db: DB, hoy: string): string {
  const palabras = [...new Set(criteriosActivos(db).flatMap((c) => JSON.parse(c.incluir) as string[]))].slice(0, 20);
  const lineas = (db.prepare(`SELECT DISTINCT linea FROM procesos WHERE linea IS NOT NULL`).all() as { linea: string }[]).map((l) => l.linea);
  return [
    `Hoy es ${hoy}. Busca en internet convocatorias vigentes de procesos de selección de Obras por Impuestos (Ley 29230, OxI) en el Perú`,
    'publicadas en los últimos 30 días o con presentación de propuestas desde hoy, en especial la contratación de la Entidad Privada Supervisora',
    '(supervisión de la elaboración del expediente técnico y de la ejecución de la obra).',
    'La empresa interesada es una consultora de ingeniería (GBO Ingenieros) que hace supervisión de obras, expedientes técnicos y estudios.',
    `Sus líneas: ${lineas.join(', ') || 'carreteras, colegios, hospitales, agua y saneamiento'}.`,
    `Palabras que suelen tener los objetos que le interesan: ${palabras.join(', ')}.`,
    'Fuentes útiles: gob.pe (páginas de gobiernos regionales y municipalidades), proinversion.gob.pe, investinperu.pe, mef.gob.pe.',
    'Responde SOLO con un JSON: {"procesos": [{"proceso": "número del proceso, p. ej. PS N° 003-2026-GR CUSCO/CE-OXI", "entidad": "...",',
    '"objeto": "nombre del proyecto o servicio", "monto": número en soles o null, "publicada": "AAAA-MM-DD" o null,',
    '"presentacion": "AAAA-MM-DD" o null, "region": "...", "url": "enlace a la convocatoria o las bases"}]}.',
    'Incluye solo procesos que encontraste en una fuente con su enlace; no inventes datos. Máximo 15. Si no hay, {"procesos": []}.',
  ].join(' ');
}

/** Llama a Claude con la búsqueda en internet y devuelve los procesos que reporta. */
async function preguntarClaude(texto: string): Promise<{ hallazgos: Hallazgo[]; busquedas: number }> {
  const clave = process.env.ANTHROPIC_API_KEY!;
  const base = process.env.ANTHROPIC_API_URL ?? 'https://api.anthropic.com';
  const r = await fetch(`${base}/v1/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': clave, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5',
      max_tokens: 4000,
      messages: [{ role: 'user', content: texto }],
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 6, user_location: { type: 'approximate', country: 'PE', timezone: 'America/Lima' } }],
    }),
  });
  if (!r.ok) throw new Error(`Claude respondió ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = (await r.json()) as { content: { type: string; text?: string }[]; usage?: { server_tool_use?: { web_search_requests?: number } } };
  const salida = j.content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('');
  const json = salida.slice(salida.indexOf('{'), salida.lastIndexOf('}') + 1);
  const crudo = (() => {
    try {
      return JSON.parse(json) as { procesos?: unknown[] };
    } catch {
      return { procesos: [] };
    }
  })();
  const hallazgos = (crudo.procesos ?? []).flatMap((p) => {
    const v = Hallazgo.safeParse(p);
    return v.success ? [v.data] : [];
  });
  return { hallazgos, busquedas: j.usage?.server_tool_use?.web_search_requests ?? 0 };
}

/** Guarda los hallazgos que no estaban ni en la bandeja ni en la cartera. */
export function guardarHallazgosOxi(db: DB, hallazgos: Hallazgo[], ahora: string): number {
  const criterio = criteriosActivos(db)[0];
  const objetos = (db.prepare('SELECT objeto FROM procesos WHERE objeto IS NOT NULL').all() as { objeto: string }[]).map((p) => normalizar(p.objeto).slice(0, 70));
  let nuevas = 0;
  for (const h of hallazgos) {
    const llave = normalizar(`${h.entidad ?? ''}|${h.proceso ?? h.objeto}`);
    const ocid = `OXI-${createHash('sha1').update(llave).digest('hex').slice(0, 16)}`;
    const objeto = normalizar(h.objeto).slice(0, 70);
    if (objetos.some((o) => o && (o.includes(objeto.slice(0, 50)) || objeto.includes(o.slice(0, 50))))) continue;
    const o = crearOportunidad(
      db,
      {
        ocid,
        nomenclatura: h.proceso ?? null,
        entidad: h.entidad ?? null,
        objeto: h.objeto,
        tipo: 'Obras por Impuestos',
        region: h.region ?? null,
        valor_referencial: h.monto && h.monto > 0 ? h.monto : null,
        moneda: 'PEN',
        publicada_en: fecha(h.publicada),
        presentacion: fecha(h.presentacion),
        criterio_id: criterio?.id ?? null,
        linea_sugerida: criterio ? lineaSugerida(h.objeto, criterio) : null,
        fuente: 'OXI',
        url: h.url,
      },
      ahora,
    );
    if (o) nuevas++;
  }
  return nuevas;
}

export async function buscarOxi(db: DB, ahora = new Date().toISOString()): Promise<ResultadoOxi> {
  if (!process.env.ANTHROPIC_API_KEY) return { revisadas: 0, nuevas: 0, omitida: 'Falta la clave de Claude (ANTHROPIC_API_KEY): la búsqueda en internet la hace Claude.' };
  const hoy = new Date(Date.parse(ahora) - 5 * 3600_000).toISOString().slice(0, 10);
  const { hallazgos, busquedas } = await preguntarClaude(instrucciones(db, hoy));
  const vigentes = hallazgos.filter((h) => !fecha(h.presentacion) || h.presentacion! >= hoy);
  const nuevas = db.transaction(() => guardarHallazgosOxi(db, vigentes, ahora))();
  return { revisadas: hallazgos.length, nuevas, busquedas };
}
