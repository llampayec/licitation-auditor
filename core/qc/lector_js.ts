import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';

/**
 * Lector sin programas externos: texto de PDF con pdf.js y reconocimiento de texto con Tesseract en JavaScript.
 * Se usa cuando poppler y Tesseract no están instalados en el equipo (por ejemplo, un Mac Intel sin Homebrew).
 * Es más lento que los programas nativos, pero no exige instalar nada fuera de `npm install`.
 */

/**
 * Carga diferida de las librerías del lector. Se resuelven al usarse, no al compilar: si aún no se ejecutó
 * `npm install`, la plataforma compila igual y solo esta función avisa qué falta.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function importar(modulo: string): Promise<any> {
  try {
    return await import(/* webpackIgnore: true */ modulo);
  } catch {
    throw new Error(`Falta la librería «${modulo}» del lector integrado. Ejecute npm install en la carpeta de la plataforma y reiníciela.`);
  }
}

export interface PaginaCruda {
  texto: string;
}

/** Une los fragmentos de texto de una página en líneas, agrupando por altura. */
function aLineas(items: { str: string; transform: number[]; width: number }[]): string {
  const filas: { y: number; partes: { x: number; s: string; w: number }[] }[] = [];
  for (const it of items) {
    if (!it.str) continue;
    const y = it.transform[5]!;
    const x = it.transform[4]!;
    let fila = filas.find((f) => Math.abs(f.y - y) < 3);
    if (!fila) {
      fila = { y, partes: [] };
      filas.push(fila);
    }
    fila.partes.push({ x, s: it.str, w: it.width });
  }
  filas.sort((a, b) => b.y - a.y);
  return filas
    .map((f) => {
      f.partes.sort((a, b) => a.x - b.x);
      let linea = '';
      let finPrevio = -Infinity;
      for (const p of f.partes) {
        if (linea && p.x - finPrevio > 2) linea += ' ';
        linea += p.s;
        finPrevio = p.x + p.w;
      }
      return linea;
    })
    .join('\n');
}

async function abrirPdf(ruta: string) {
  const pdfjs = await importar('pdfjs-dist/legacy/build/pdf.mjs');
  const datos = new Uint8Array(readFileSync(ruta));
  return pdfjs.getDocument({ data: datos, useSystemFonts: true, isEvalSupported: false, verbosity: 0 }).promise;
}

export async function textoPdfJs(ruta: string, alPagina?: (hecha: number, total: number) => void): Promise<string[]> {
  const doc = await abrirPdf(ruta);
  const paginas: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const c = await p.getTextContent();
    paginas.push(aLineas(c.items as never));
    p.cleanup();
    alPagina?.(i, doc.numPages);
  }
  await doc.destroy();
  return paginas;
}

/**
 * Imagen de una página escaneada, dibujada completa con MuPDF (WebAssembly, sin programas externos).
 * Dibujar la página entera importa: muchos escaneos guardan el fondo en una imagen y el texto en máscaras aparte,
 * de modo que tomar solo la imagen incrustada pierde casi todo el texto.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let abierto: { ruta: string; doc: any } | null = null;

/**
 * Cómo rendir la página, que no es lo mismo según quién la vaya a mirar.
 *
 * Tesseract lee texto negro sobre blanco y el color solo le agrega peso, así que 200 ppp en gris
 * es su punto. Un modelo que ve la página mira también sellos, membretes y firmas, y distingue lo
 * impreso de lo escrito a mano por el color de la tinta: darle la imagen afinada para Tesseract es
 * quitarle de antemano la mitad de lo que sabe leer.
 */
export interface Rendido {
  ppp?: number;
  color?: boolean;
}

export async function paginaComoPng(ruta: string, numero: number, como: Rendido = {}): Promise<Buffer | null> {
  const { ppp = 200, color = false } = como;
  const mupdf = await importar('mupdf');
  if (abierto?.ruta !== ruta) {
    abierto?.doc.destroy?.();
    abierto = { ruta, doc: mupdf.Document.openDocument(readFileSync(ruta), 'application/pdf') };
  }
  const doc = abierto.doc;
  if (numero < 1 || numero > doc.countPages()) return null;
  const pagina = doc.loadPage(numero - 1);
  try {
    const escala = ppp / 72;
    const espacio = color ? mupdf.ColorSpace.DeviceRGB : mupdf.ColorSpace.DeviceGray;
    const pix = pagina.toPixmap(mupdf.Matrix.scale(escala, escala), espacio, false, true);
    try {
      return Buffer.from(pix.asPNG());
    } finally {
      pix.destroy?.();
    }
  } finally {
    pagina.destroy?.();
  }
}

/** Carpeta con los datos de idioma: se copian una vez desde los paquetes npm, sin descargar nada. */
function carpetaIdiomas(): string {
  const destino = path.join(process.env.DATA_ROOT ?? './data/revisiones', '.tessdata');
  mkdirSync(destino, { recursive: true });
  for (const l of ['spa', 'eng']) {
    const f = path.join(destino, `${l}.traineddata.gz`);
    if (existsSync(f)) continue;
    copyFileSync(path.join(process.cwd(), 'node_modules', '@tesseract.js-data', l, '4.0.0_best_int', `${l}.traineddata.gz`), f);
  }
  return destino;
}

type Trabajador = { recognize: (img: Buffer | string) => Promise<{ data: { text: string; confidence: number } }> };

/** Cuántas páginas se reconocen a la vez: un trabajador por núcleo libre, hasta cuatro. */
export function trabajadoresOcr(): number {
  const pedido = Number(process.env.OCR_TRABAJADORES);
  if (Number.isInteger(pedido) && pedido > 0) return Math.min(pedido, 8);
  return Math.max(1, Math.min(4, availableParallelism() - 1));
}

let grupo: Promise<Trabajador[]> | null = null;
const libres: Trabajador[] = [];
const enEspera: ((t: Trabajador) => void)[] = [];

async function obtenerGrupo(): Promise<Trabajador[]> {
  grupo ??= (async () => {
    const { createWorker } = await importar('tesseract.js');
    const langs = (process.env.OCR_LANGS ?? 'spa+eng').split('+').filter((l) => l === 'spa' || l === 'eng').join('+') || 'spa+eng';
    const carpeta = carpetaIdiomas();
    const ts = (await Promise.all(
      Array.from({ length: trabajadoresOcr() }, () => createWorker(langs, 1, {
        langPath: carpeta,
        gzip: true,
        cachePath: carpeta,
        // El motor escribe un aviso por cada renglón que no reconoce. En una página escaneada son
        // cientos, y sepultan cualquier salida útil sin aportar nada: no son errores, son renglones.
        logger: () => {},
        errorHandler: () => {},
      })),
    )) as unknown as Trabajador[];
    libres.push(...ts);
    return ts;
  })();
  return grupo;
}

async function tomar(): Promise<Trabajador> {
  await obtenerGrupo();
  const t = libres.shift();
  if (t) return t;
  return new Promise((res) => enEspera.push(res));
}

function soltar(t: Trabajador) {
  const siguiente = enEspera.shift();
  if (siguiente) siguiente(t);
  else libres.push(t);
}

export async function ocrBufferJs(img: Buffer | string): Promise<{ texto: string; confianza: number | null }> {
  const t = await tomar();
  try {
    const r = await t.recognize(img);
    return { texto: r.data.text.trim(), confianza: Number.isFinite(r.data.confidence) ? Math.round(r.data.confidence * 10) / 10 : null };
  } finally {
    soltar(t);
  }
}

export async function ocrPaginaPdfJs(ruta: string, numero: number) {
  const png = await paginaComoPng(ruta, numero);
  if (!png) return { texto: '', confianza: null };
  return ocrBufferJs(png);
}
