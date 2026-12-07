import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { DB } from '@/lib/db';
import { crearOportunidad, criteriosActivos } from '../db/repo';
import { DIAS_DE_BARRIDO, lineaSugerida, normalizar } from './busqueda';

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
  /** Con qué lector se lee. PAGINA es el navegador con el modelo; los demás, datos estructurados. */
  adaptador: string;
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

/**
 * Quita lo que no es texto para no gastar la ventana del modelo en marcado, pero conserva los
 * enlaces de los títulos.
 *
 * Borrar las etiquetas sin más se lleva los `href`, y entonces cada convocatoria encontrada
 * queda apuntando a la página de búsqueda en vez de a su propio aviso, que es inservible para
 * quien la tiene que abrir. Se guarda el enlace solo de los textos largos: el título de un
 * resultado pasa de treinta caracteres y una entrada de menú no, así que el menú no infla el
 * texto.
 */
export function textoDePagina(html: string, tope = 40_000): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<a\b[^>]*\bhref=["'](https?:\/\/[^"']+|\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, dentro: string) => {
      const texto = dentro.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return texto.length > 30 ? ` ${texto} [${href}] ` : ` ${texto} `;
    })
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
    .slice(0, tope);
}

/**
 * Descarta lo que ya no sirve.
 *
 * Con fecha de presentación la regla es simple: si pasó, fuera. Sin ella no se puede afirmar
 * que haya vencido —no saberlo no es vencer— pero una publicación más vieja que la ventana de
 * barrido tampoco es una oportunidad viva: los buscadores de las entidades devuelven años de
 * historial mezclados, y el primer corte trajo convocatorias de mayo de 2025. Se usa la misma
 * ventana que el barrido del SEACE, que es la que pide el prompt.
 */
export function vigentes(cs: Convocatoria[], hoy: string): Convocatoria[] {
  const limite = new Date(Date.parse(`${hoy}T00:00:00.000Z`) - DIAS_DE_BARRIDO * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return cs.filter((c) => {
    const p = fecha(c.presentacion);
    if (p) return p >= hoy;
    const pub = fecha(c.publicada);
    return !pub || pub >= limite;
  });
}

/**
 * Identificador estable de un hallazgo sin ocid.
 *
 * Manda el enlace propio del aviso: cada publicación tiene su dirección y dos búsquedas que
 * den con ella devuelven la misma. La entidad y el código no sirven de llave porque cada
 * buscador escribe el nombre a su manera —«MUNIRIOJA - Municipalidad Provincial de Rioja» y
 * «Municipalidad Provincial de Rioja» son la misma— y el código aparece con y sin sufijo.
 * Cuando el aviso no trae enlace propio y cae al del portal, se vuelve a entidad más código.
 *
 * No lleva el portal adentro a propósito: el mismo aviso difundido por dos portales es un
 * solo proceso.
 */
export function identificador(c: Convocatoria, urlFuente?: string): string {
  // La portada del sitio («https://www.gob.pe») tampoco es un enlace propio: el modelo la pone cuando
  // el aviso no trae el suyo, y como llave juntaría en un solo hallazgo avisos distintos.
  const propio = c.enlace && c.enlace !== urlFuente && !esPortada(c.enlace) ? c.enlace.split('#')[0]! : null;
  const llave = propio ?? normalizar(`${c.entidad ?? ''}|${c.codigo ?? c.objeto}`);
  return `WEB-${createHash('sha1').update(llave).digest('hex').slice(0, 16)}`;
}

function esPortada(enlace: string): boolean {
  try {
    return new URL(enlace).pathname.replace(/\/+$/, '') === '';
  } catch {
    return false;
  }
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
        ocid: identificador(c, fuente.url),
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

/**
 * Parte el texto en trozos que entren en una llamada, cortando por renglón para no partir una
 * convocatoria al medio. Truncar perdía el resto de la página: el 2026-12-04 un tope de 7.000
 * caracteres dejó una sola convocatoria donde había doce.
 */
export function enTrozos(texto: string, tamano: number): string[] {
  if (texto.length <= tamano) return [texto];
  const trozos: string[] = [];
  let resto = texto;
  while (resto.length > tamano) {
    const corte = resto.lastIndexOf('\n', tamano);
    const i = corte > tamano * 0.5 ? corte : resto.lastIndexOf(' ', tamano);
    const j = i > tamano * 0.5 ? i : tamano;
    trozos.push(resto.slice(0, j));
    resto = resto.slice(j);
  }
  if (resto.trim()) trozos.push(resto);
  return trozos;
}

/** Las dos operaciones con el mundo exterior, separadas para poder probar sin red ni modelo. */
export interface Lector {
  traer: (url: string, fuente?: FuenteWeb) => Promise<string>;
  extraer: (datos: { fuente: FuenteWeb; hoy: string; interesa: string[]; texto: string }) => Promise<Respuesta>;
  /** Suelta lo que el lector haya abierto, como el navegador. Opcional: los falsos no lo tienen. */
  cerrar?: () => Promise<void>;
}

/** Las fuentes activas; con `clases`, sólo las de esas clases (la búsqueda diaria lee sólo OXI). */
export function fuentesActivas(db: DB, clases?: readonly string[]): FuenteWeb[] {
  const todas = db
    .prepare("SELECT id, nombre, url, clase, busca, adaptador FROM fuentes_web WHERE estado = 'ACTIVA' ORDER BY id")
    .all() as FuenteWeb[];
  return clases ? todas.filter((f) => clases.includes(f.clase)) : todas;
}

/** Cuántos caracteres entran en una llamada al modelo. El resto de la página va en otra. */
export const TROZO = Number(process.env.PORTAL_TROZO) || 7_000;

/**
 * Extrae un trozo y, si el proveedor lo rechaza por tamaño, lo parte en dos y lo vuelve a pedir.
 *
 * El plan gratuito de Groq admite 8 000 tokens por minuto y rechaza entero el pedido que pase de
 * eso: medido el 2026-12-06, un trozo de 6 900 caracteres de gob.pe más las instrucciones pedía
 * 8 633. Esperar no sirve, partir sí. Tres mitades seguidas bastan: debajo de 900 caracteres ya
 * no es la página lo que sobra.
 */
async function extraerPartiendo(lector: Lector, datos: Parameters<Lector['extraer']>[0], profundidad = 0): Promise<Convocatoria[]> {
  try {
    return (await lector.extraer(datos)).convocatorias;
  } catch (e) {
    const porTamano = e instanceof Error && /por tamaño/i.test(e.message);
    if (!porTamano || profundidad >= 3 || datos.texto.length < 1_800) throw e;
    const salida: Convocatoria[] = [];
    for (const mitad of enTrozos(datos.texto, Math.ceil(datos.texto.length / 2)))
      salida.push(...(await extraerPartiendo(lector, { ...datos, texto: mitad }, profundidad + 1)));
    return salida;
  }
}

export async function leerFuente(db: DB, fuente: FuenteWeb, lector: Lector, ahora: string, ejecucionId?: string | null): Promise<LecturaFuente> {
  const hoy = new Date(Date.parse(ahora) - 5 * 3600_000).toISOString().slice(0, 10);
  const interesa = [...new Set(criteriosActivos(db).flatMap((c) => JSON.parse(c.incluir) as string[]))].slice(0, 20);
  const r: LecturaFuente = { fuente: fuente.nombre, halladas: 0, nuevas: 0 };
  try {
    const texto = await lector.traer(fuente.url, fuente);
    if (!texto) throw new Error('la página no devolvió texto');
    const convocatorias: Convocatoria[] = [];
    // Los datos estructurados se leen de una, enteros: trocear un JSON lo rompe.
    const partes = fuente.adaptador === 'PAGINA' ? enTrozos(texto, TROZO) : [texto];
    for (const trozo of partes) convocatorias.push(...(await extraerPartiendo(lector, { fuente, hoy, interesa, texto: trozo })));
    const vistos = new Set<string>();
    const unicas = convocatorias.filter((c) => {
      const k = identificador(c, fuente.url);
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    });
    const utiles = vigentes(unicas, hoy);
    r.halladas = utiles.length;
    r.nuevas = db.transaction(() => guardarHallazgos(db, fuente, utiles, ahora, ejecucionId))();
    db.prepare('UPDATE fuentes_web SET revisada_en = ?, ultimo_error = NULL, halladas = ? WHERE id = ?').run(ahora, r.halladas, fuente.id);
  } catch (e) {
    r.error = e instanceof Error ? e.message : String(e);
    // Un fallo de hoy no decide el estado de la fila: eso lo decide una persona al leer el
    // error. Lo que sí queda es el rastro de qué pasó y cuándo.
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
  opciones: { ahora?: string; ejecucionId?: string | null; clases?: readonly string[] } = {},
): Promise<ResultadoFuentes> {
  const ahora = opciones.ahora ?? new Date().toISOString();
  const res: ResultadoFuentes = { revisadas: 0, nuevas: 0, por_fuente: [] };
  try {
    for (const f of fuentesActivas(db, opciones.clases)) {
      const r = await leerFuente(db, f, lector, ahora, opciones.ejecucionId);
      res.por_fuente.push(r);
      res.revisadas += r.halladas;
      res.nuevas += r.nuevas;
    }
  } finally {
    await lector.cerrar?.();
  }
  return res;
}
