import { z } from 'zod';
import type { DB } from '@/lib/db';
import { configIA, pedir, type ConfigIA } from '@/core/qc/ia/cliente';
import { cargarInstruccion } from '@/core/qc/ia/instrucciones';
import { paginaComoPng, type Rendido } from '@/core/qc/lector_js';
import { guardarLectura, lecturaDe } from './lecturas';
import { parecido } from './analisis';

/**
 * Lee un certificado mirando la página, no su texto.
 *
 * El reconocimiento de caracteres entrega el texto desordenado y sin saber qué es cada cosa; de
 * ahí había que adivinar con expresiones regulares cuál de las fechas de la página era el periodo
 * trabajado. Medido sobre los certificados de GBO, esa adivinanza acertaba el 90 %: fallaba al
 * confundir la fecha de emisión con el periodo, y no sabía leer una tabla.
 *
 * Un modelo que ve la página entiende su forma —prosa o tabla, derecha o al revés— y devuelve los
 * campos ya separados. Lo que no cambia es la regla: lo que el papel no dice vuelve en null, y lo
 * que se leyó a medias vuelve marcado como dudoso.
 */

export const EsquemaCertificado = z.object({
  es_certificado: z.boolean(),
  persona: z.string().trim().min(1).nullable(),
  empleador: z.string().trim().min(1).nullable(),
  obra: z.string().trim().min(1).nullable(),
  cargo: z.string().trim().min(1).nullable(),
  desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  hasta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  colegiatura: z.string().trim().min(1).nullable(),
  cui: z.string().trim().min(1).nullable(),
  snip: z.string().trim().min(1).nullable(),
  dudosos: z.array(z.string()).default([]),
});

export type CertificadoLeido = z.infer<typeof EsquemaCertificado>;

/** Un periodo al revés es siempre un error de lectura: se rechaza y el modelo reintenta. */
function coherente(c: CertificadoLeido): string | null {
  if (c.desde && c.hasta && c.hasta < c.desde) {
    return `El periodo ${c.desde} a ${c.hasta} termina antes de empezar; revisa la página y corrige o devuelve null.`;
  }
  return null;
}

export interface LecturaIA {
  datos: CertificadoLeido;
  modelo: string;
  uso: { entrada: number; salida: number };
  /** true cuando salió de la base y no costó una llamada. */
  deCache: boolean;
}

/** La instrucción con su versión: identifica qué prompt produjo una lectura. */
export const INSTRUCCION = 'certificate_reader';

/**
 * Cómo se le rinde la página al modelo.
 *
 * En color y a 300 ppp. Antes salía del mismo rasterizado que alimenta a Tesseract —gris y a 200—
 * y eso se escribió aquí como si fuera una virtud: «lo que ve el modelo es exactamente lo que
 * vería el OCR». Era un defecto. Tesseract quiere texto negro sobre blanco; el modelo distingue un
 * sello de un membrete y una firma de una línea impresa por el color de la tinta, y comparar los
 * dos lectores con la imagen afinada para uno de ellos no comparaba nada.
 */
const COMO_LO_VE_EL_MODELO: Rendido = { ppp: 300, color: true };

/**
 * El modelo que puede mirar la página.
 *
 * El de texto del control de calidad no acepta imágenes, y mandarle una no falla con un mensaje
 * claro: según el proveedor devuelve un 404 por modelo inexistente, o peor, contesta algo. Esto
 * vivía como una línea suelta en el script de medición, y el segundo script que llamó a este
 * lector la olvidó y gastó trece intentos contra un modelo de texto. Quien sabe que hay una
 * imagen de por medio es este archivo: la decisión se toma acá y los que llaman no pueden errarla.
 */
export function configVision(base: ConfigIA = configIA()): ConfigIA {
  if (base.proveedor !== 'groq') return base;
  return { ...base, modelo: process.env.GROQ_VISION_MODEL ?? 'qwen/qwen3.8-27b' };
}

/**
 * Qué produjo una lectura: la instrucción, su versión y cómo se rindió la página.
 *
 * El rasterizado entra en la clave porque cambia lo que el modelo tiene delante. Si no entrara,
 * mejorar la imagen devolvería las lecturas viejas desde el caché y la medición nueva mediría la
 * anterior.
 */
export const sello = (como: Rendido = COMO_LO_VE_EL_MODELO) => {
  const imagen = `${como.ppp ?? 200}${como.color ? 'c' : 'g'}`;
  try {
    return `${INSTRUCCION}@${cargarInstruccion(INSTRUCCION).version}+${imagen}`;
  } catch {
    return `${INSTRUCCION}+${imagen}`;
  }
};

/**
 * La página en PNG, sin pasarse del tamaño que acepta el proveedor.
 *
 * A 300 ppp en color una página puede pesar varios megas, y en base64 abulta un tercio más. Si se
 * pasa, se vuelve a rendir más chica antes de gastar la llamada y no después de que la rechacen.
 */
const TOPE_BYTES = 6 * 1024 * 1024;

async function paginaParaElModelo(ruta: string, pagina: number): Promise<Buffer | null> {
  let ultima: Buffer | null = null;
  for (const como of [COMO_LO_VE_EL_MODELO, { ppp: 220, color: true }, { ppp: 200, color: false }]) {
    const png = await paginaComoPng(ruta, pagina, como);
    if (!png) return null;
    ultima = png;
    if (png.length <= TOPE_BYTES) return png;
  }
  return ultima;
}

/**
 * Lee la página de un certificado con el modelo configurado.
 *
 * La lectura se guarda bajo el sello de arriba, de modo que repetir no cuesta y cambiar el prompt
 * o el rasterizado invalida sin borrar nada: las lecturas viejas quedan, bajo su propia clave.
 */
export async function leerCertificadoConIA(
  ruta: string,
  pagina: number,
  base: ConfigIA = configIA(),
  /** Con base y fuente, la lectura se guarda y no se vuelve a pedir. */
  cache?: { db: DB; fuenteId: string },
): Promise<LecturaIA | null> {
  const cfg = configVision(base);
  const instruccion = sello();
  if (cache) {
    const previa = lecturaDe(cache.db, cache.fuenteId, pagina, instruccion);
    if (previa) return { datos: previa.datos, modelo: previa.modelo, uso: { entrada: 0, salida: 0 }, deCache: true };
  }

  const png = await paginaParaElModelo(ruta, pagina);
  if (!png) return null;
  const imagen = `data:image/png;base64,${png.toString('base64')}`;
  const r = await pedir(cfg, INSTRUCCION, { pagina }, EsquemaCertificado, coherente, imagen);
  if (cache) guardarLectura(cache.db, cache.fuenteId, pagina, instruccion, cfg.modelo, r.datos);
  return { datos: r.datos, modelo: cfg.modelo, uso: r.uso, deCache: false };
}

/**
 * Lee el documento, que no siempre es una página.
 *
 * Un certificado puede ocupar un rango, y un consorcio emite una sola constancia que cubre a
 * varios de su equipo: entonces la primera página es la de otra persona. Leer siempre la primera
 * fue lo que hizo que un certificado archivado bajo un ingeniero pareciera nombrar a otro.
 *
 * Se para en cuanto encuentra lo que busca, y nunca pasa del tope: un rango mal escrito —uno
 * declara veinte páginas— no puede convertirse en veinte llamadas al modelo.
 */
export async function leerDocumentoConIA(
  ruta: string,
  desde: number,
  hasta: number,
  base: ConfigIA = configIA(),
  cache?: { db: DB; fuenteId: string },
  opciones: { esperaA?: string | null; tope?: number } = {},
): Promise<LecturaIA[]> {
  const { esperaA, tope = 4 } = opciones;
  const ultima = Math.min(hasta, desde + tope - 1);
  const leidas: LecturaIA[] = [];
  for (let pagina = desde; pagina <= ultima; pagina++) {
    const r = await leerCertificadoConIA(ruta, pagina, base, cache);
    if (!r) continue;
    leidas.push(r);
    if (!r.datos.es_certificado) continue;
    // Sin nombre que buscar, el primer certificado del rango es el del documento.
    if (!esperaA) break;
    if (parecido(r.datos.persona, esperaA) >= 0.5) break;
  }
  return leidas;
}
