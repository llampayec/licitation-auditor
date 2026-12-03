import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { DB } from '@/lib/db';
import { crearOportunidad, criteriosActivos } from '../db/repo';
import { lineaSugerida, normalizar } from './busqueda';

/**
 * Lectura de los portales que no publican en el SEACE.
 *
 * El prompt de GBO nombra dieciséis fuentes obligatorias y los datos abiertos del OECE cubren
 * una. Las demás —OxI y APP, banca multilateral, programas nacionales— tienen cada una su
 * página. Lo que el área operativa hace hoy es darle esos enlaces a un chatbot y pedirle que
 * los lea.
 *
 * Acá se hace lo mismo con una diferencia que importa: **navegamos nosotros y el modelo solo
 * extrae**. Pedirle al modelo que busque en internet obliga a un proveedor con herramienta de
 * búsqueda, encarece cada corrida y vuelve el resultado imposible de reproducir. Trayendo la
 * página por HTTP y pasándole el texto, cualquier modelo sirve, la misma página da el mismo
 * resultado, y queda registrado qué se leyó.
 *
 * Lo que sale de acá es un hallazgo, no un hecho: entra como oportunidad con su portal por
 * fuente y su enlace, para que alguien lo confirme contra el aviso original.
 */

export const Convocatoria = z.object({
  codigo: z.string().nullish(),
  entidad: z.string().nullish(),
  objeto: z.string().min(10),
  monto: z.number().nullish(),
  moneda: z.string().nullish(),
  publicada: z.string().nullish(),
  presentacion: z.string().nullish(),
  region: z.string().nullish(),
  enlace: z.string().url(),
});
export type Convocatoria = z.infer<typeof Convocatoria>;

export const Respuesta = z.object({ convocatorias: z.array(Convocatoria) });
export type Respuesta = z.infer<typeof Respuesta>;

export interface FuenteWeb {
  id: number;
  nombre: string;
  url: string;
  clase: string;
  busca: string | null;
}

export interface LecturaFuente {
  fuente: string;
  halladas: number;
  nuevas: number;
  error?: string;
}

export interface ResultadoFuentes {
  revisadas: number;
  nuevas: number;
  por_fuente: LecturaFuente[];
}

/** Una fecha solo vale si viene completa. Un plazo no es una fecha. */
const fecha = (v: string | null | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** Quita lo que no es texto para no gastar la ventana del modelo en marcado. */
export function textoDePagina(html: string, tope = 40_000): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
    .slice(0, tope);
}

/** Descarta lo vencido. Sin fecha de presentación no se descarta nada: no saberlo no es vencer. */
export function vigentes(cs: Convocatoria[], hoy: string): Convocatoria[] {
  return cs.filter((c) => {
    const p = fecha(c.presentacion);
    return !p || p >= hoy;
  });
}

/**
 * Identificador estable de un hallazgo sin ocid. No lleva el portal adentro a propósito: el
 * mismo aviso difundido por ProInversión y por la entidad que convoca es un solo proceso, y
 * si el portal entrara en la llave entraría una vez por portal.
 */
export function identificador(c: Convocatoria): string {
  const llave = normalizar(`${c.entidad ?? ''}|${c.codigo ?? c.objeto}`);
  return `WEB-${createHash('sha1').update(llave).digest('hex').slice(0, 16)}`;
}

/** Guarda lo que no esté ya en la bandeja ni en la cartera. Devuelve cuántas entraron. */
export function guardarHallazgos(
  db: DB,
  fuente: FuenteWeb,
  cs: Convocatoria[],
  ahora: string,
  ejecucionId?: string | null,
): number {
  const criterio = criteriosActivos(db)[0];
  const enCartera = (db.prepare('SELECT objeto FROM procesos WHERE objeto IS NOT NULL').all() as { objeto: string }[]).map((p) =>
    normalizar(p.objeto).slice(0, 70),
  );
  let nuevas = 0;
  for (const c of cs) {
    const objeto = normalizar(c.objeto).slice(0, 70);
    if (enCartera.some((o) => o && (o.includes(objeto.slice(0, 50)) || objeto.includes(o.slice(0, 50))))) continue;
    const o = crearOportunidad(
      db,
      {
        ocid: identificador(c),
        nomenclatura: c.codigo ?? null,
        entidad: c.entidad ?? null,
        objeto: c.objeto,
        tipo: fuente.clase === 'OXI' ? 'Obras por Impuestos' : fuente.nombre,
        region: c.region ?? null,
        valor_referencial: c.monto && c.monto > 0 ? c.monto : null,
        moneda: c.moneda ?? 'PEN',
        publicada_en: fecha(c.publicada),
        presentacion: fecha(c.presentacion),
        criterio_id: criterio?.id ?? null,
        linea_sugerida: criterio ? lineaSugerida(c.objeto, criterio) : null,
        fuente: fuente.clase,
        url: c.enlace,
      },
      ahora,
      ejecucionId,
    );
    if (o) nuevas++;
  }
  return nuevas;
}

/** Las dos operaciones con el mundo exterior, separadas para poder probar sin red ni modelo. */
export interface Lector {
  traer: (url: string) => Promise<string>;
  extraer: (datos: { fuente: FuenteWeb; hoy: string; interesa: string[]; texto: string }) => Promise<Respuesta>;
}

export function fuentesActivas(db: DB): FuenteWeb[] {
  return db
    .prepare('SELECT id, nombre, url, clase, busca FROM fuentes_web WHERE activo = 1 ORDER BY id')
    .all() as FuenteWeb[];
}

export async function leerFuente(db: DB, fuente: FuenteWeb, lector: Lector, ahora: string, ejecucionId?: string | null): Promise<LecturaFuente> {
  const hoy = new Date(Date.parse(ahora) - 5 * 3600_000).toISOString().slice(0, 10);
  const interesa = [...new Set(criteriosActivos(db).flatMap((c) => JSON.parse(c.incluir) as string[]))].slice(0, 20);
  const r: LecturaFuente = { fuente: fuente.nombre, halladas: 0, nuevas: 0 };
  try {
    const texto = textoDePagina(await lector.traer(fuente.url));
    if (!texto) throw new Error('la página no devolvió texto');
    const { convocatorias } = await lector.extraer({ fuente, hoy, interesa, texto });
    const utiles = vigentes(convocatorias, hoy);
    r.halladas = utiles.length;
    r.nuevas = db.transaction(() => guardarHallazgos(db, fuente, utiles, ahora, ejecucionId))();
    db.prepare('UPDATE fuentes_web SET revisada_en = ?, ultimo_error = NULL, halladas = ? WHERE id = ?').run(ahora, r.halladas, fuente.id);
  } catch (e) {
    r.error = e instanceof Error ? e.message : String(e);
    db.prepare('UPDATE fuentes_web SET revisada_en = ?, ultimo_error = ? WHERE id = ?').run(ahora, r.error, fuente.id);
  }
  return r;
}

/**
 * Recorre los portales activos. Una fuente que falla no detiene a las demás: queda su error
 * anotado en la fila y la corrida sigue.
 */
export async function buscarEnFuentesWeb(
  db: DB,
  lector: Lector,
  opciones: { ahora?: string; ejecucionId?: string | null } = {},
): Promise<ResultadoFuentes> {
  const ahora = opciones.ahora ?? new Date().toISOString();
  const res: ResultadoFuentes = { revisadas: 0, nuevas: 0, por_fuente: [] };
  for (const f of fuentesActivas(db)) {
    const r = await leerFuente(db, f, lector, ahora, opciones.ejecucionId);
    res.por_fuente.push(r);
    res.revisadas += r.halladas;
    res.nuevas += r.nuevas;
  }
  return res;
}
