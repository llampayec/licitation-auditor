import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { REGLAS } from './reglas';
import { esLegible } from './texto';

const execBase = promisify(execFile);
/** Homebrew instala en /opt/homebrew/bin (Mac con Apple Silicon) o /usr/local/bin (Intel); un servidor lanzado desde algunos entornos no las tiene en el PATH. */
const RUTAS_EXTRA = ['/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin'];
const exec: typeof execBase = ((cmd: string, args: string[], opts: Record<string, unknown> = {}) => {
  const actual = (process.env.PATH ?? '').split(':');
  const PATH = [...actual, ...RUTAS_EXTRA.filter((r) => !actual.includes(r))].join(':');
  return execBase(cmd, args, { ...opts, env: { ...process.env, PATH } });
}) as typeof execBase;

/**
 * Extracción de texto por página.
 *  - PDF con capa de texto: `pdftotext` (Poppler), una página por salto de página.
 *  - Página escaneada (casi sin texto): se rasteriza a 300 ppp con `pdftoppm` y pasa por Tesseract.
 *  - Imágenes: Tesseract directo. DOCX: mammoth. XLSX: una hoja por página.
 * Requisitos del equipo: poppler-utils y tesseract-ocr (con el idioma español; chino si hay originales en chino).
 */

export interface PaginaExtraida {
  pagina: number;
  texto: string;
  origen: 'texto' | 'ocr';
  confianza_ocr: number | null;
  legible: boolean;
}

export type Avance = (hecho: number, total: number) => void;

/** auto: usa poppler y Tesseract si están instalados y, si no, el lector en JavaScript. nativo / js fuerzan uno. */
let modoCache: 'nativo' | 'js' | null = null;
export async function modoLector(): Promise<'nativo' | 'js'> {
  const pedido = process.env.LECTOR ?? 'auto';
  if (pedido === 'nativo' || pedido === 'js') return pedido;
  if (!modoCache) {
    const h = await herramientasDisponibles();
    modoCache = h.pdftotext && h.pdftoppm && h.tesseract ? 'nativo' : 'js';
  }
  return modoCache;
}

const idiomasOcr = () => process.env.OCR_LANGS ?? 'spa+eng';
const proveedorOcr = () => process.env.OCR_PROVIDER ?? 'tesseract';

async function existe(cmd: string): Promise<boolean> {
  try {
    await exec(cmd, ['--version'], { timeout: 10_000 }).catch((e: NodeJS.ErrnoException & { stderr?: string }) => {
      if (e.code === 'ENOENT') throw e;
    });
    return true;
  } catch {
    return false;
  }
}

export async function herramientasDisponibles() {
  return { pdftotext: await existe('pdftotext'), pdftoppm: await existe('pdftoppm'), tesseract: await existe('tesseract') };
}

/** Texto y confianza media de una imagen con Tesseract (formato TSV). */
export async function ocrImagen(ruta: string): Promise<{ texto: string; confianza: number | null }> {
  if (proveedorOcr() === 'none') return { texto: '', confianza: null };
  if ((await modoLector()) === 'js') return (await import('./lector_js')).ocrBufferJs(ruta);
  const { stdout } = await exec('tesseract', [ruta, 'stdout', '-l', idiomasOcr(), '--psm', '3', 'tsv'], {
    maxBuffer: 64 * 1024 * 1024,
    timeout: 240_000,
  });
  const lineas = new Map<string, string[]>();
  const confs: number[] = [];
  for (const fila of stdout.split('\n').slice(1)) {
    const c = fila.split('\t');
    if (c.length < 12) continue;
    const conf = Number(c[10]);
    const palabra = c.slice(11).join('\t').trim();
    if (!palabra || conf < 0) continue;
    const clave = `${c[2]}-${c[3]}-${c[4]}`;
    lineas.set(clave, [...(lineas.get(clave) ?? []), palabra]);
    confs.push(conf);
  }
  const texto = [...lineas.values()].map((l) => l.join(' ')).join('\n');
  const confianza = confs.length ? Math.round((confs.reduce((a, b) => a + b, 0) / confs.length) * 10) / 10 : null;
  return { texto, confianza };
}

async function ocrPaginaPdf(ruta: string, pagina: number): Promise<{ texto: string; confianza: number | null }> {
  if ((await modoLector()) === 'js') return (await import('./lector_js')).ocrPaginaPdfJs(ruta, pagina);
  const dir = mkdtempSync(path.join(tmpdir(), 'qc-ocr-'));
  try {
    await exec('pdftoppm', ['-r', '300', '-f', String(pagina), '-l', String(pagina), '-png', ruta, path.join(dir, 'p')], { timeout: 120_000 });
    const png = readdirSync(dir).find((f) => f.endsWith('.png'));
    if (!png) return { texto: '', confianza: null };
    return await ocrImagen(path.join(dir, png));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function paginasPdf(ruta: string, avance?: Avance): Promise<PaginaExtraida[]> {
  let crudas: string[];
  if ((await modoLector()) === 'js') {
    crudas = await (await import('./lector_js')).textoPdfJs(ruta);
  } else {
    const { stdout } = await exec('pdftotext', ['-layout', '-enc', 'UTF-8', ruta, '-'], { maxBuffer: 256 * 1024 * 1024, timeout: 300_000 });
    crudas = stdout.split('\f');
    if (crudas.length > 1 && crudas[crudas.length - 1]!.trim() === '') crudas.pop();
  }
  // Las páginas escaneadas se reconocen varias a la vez (en el lector integrado, una por trabajador de Tesseract).
  const js = (await modoLector()) === 'js';
  const simultaneas = js ? (await import('./lector_js')).trabajadoresOcr() : 2;
  const salida: PaginaExtraida[] = new Array(crudas.length);
  let hechas = 0;
  let siguiente = 0;
  const unaPagina = async (i: number) => {
    let texto = crudas[i]!;
    let origen: 'texto' | 'ocr' = 'texto';
    let confianza: number | null = null;
    if (texto.replace(/\s+/g, '').length < REGLAS.minimo_caracteres_pagina && proveedorOcr() !== 'none') {
      try {
        const r = await ocrPaginaPdf(ruta, i + 1);
        if (r.texto.replace(/\s+/g, '').length > texto.replace(/\s+/g, '').length) {
          texto = r.texto;
          origen = 'ocr';
          confianza = r.confianza;
        }
      } catch {
        /* sin Tesseract la página queda sin texto y se marca como ilegible */
      }
    }
    salida[i] = { pagina: i + 1, texto, origen, confianza_ocr: confianza, legible: esLegible(texto, origen, confianza) };
    avance?.(++hechas, crudas.length);
  };
  await Promise.all(
    Array.from({ length: Math.min(simultaneas, crudas.length) }, async () => {
      while (siguiente < crudas.length) await unaPagina(siguiente++);
    }),
  );
  return salida;
}

async function paginasDocx(ruta: string): Promise<PaginaExtraida[]> {
  const mammoth = await import('mammoth');
  const { value } = await mammoth.extractRawText({ path: ruta });
  return enBloques(value);
}

/** Texto plano o Markdown (por ejemplo, unas bases convertidas): mismo reparto en bloques que un Word. */
async function paginasTexto(ruta: string): Promise<PaginaExtraida[]> {
  const t = readFileSync(ruta, 'utf8');
  // Si el archivo trae saltos de página, se respetan.
  if (t.includes('\f')) {
    return t
      .split('\f')
      .map((x, i) => ({ pagina: i + 1, texto: x.trim(), origen: 'texto' as const, confianza_ocr: null, legible: esLegible(x, 'texto', null) }));
  }
  return enBloques(t);
}

function enBloques(value: string): PaginaExtraida[] {
  // Sin páginas fijas: se reparte el texto en bloques de unos 3 000 caracteres, cortando en saltos de párrafo.
  const bloques: string[] = [];
  let actual = '';
  for (const parrafo of value.split(/\n{1,}/)) {
    if (actual.length + parrafo.length > 3000 && actual) {
      bloques.push(actual);
      actual = '';
    }
    actual += (actual ? '\n' : '') + parrafo;
  }
  if (actual) bloques.push(actual);
  return bloques.map((t, i) => ({ pagina: i + 1, texto: t, origen: 'texto' as const, confianza_ocr: null, legible: esLegible(t, 'texto', null) }));
}

async function paginasXlsx(ruta: string): Promise<PaginaExtraida[]> {
  const ExcelJS = (await import('exceljs')).default;
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.readFile(ruta);
  const salida: PaginaExtraida[] = [];
  libro.eachSheet((hoja) => {
    const filas: string[] = [`Hoja: ${hoja.name}`];
    hoja.eachRow((fila) => {
      const celdas = (fila.values as unknown[]).slice(1).map((v) => (v === null || v === undefined ? '' : typeof v === 'object' ? String((v as { result?: unknown; text?: unknown }).result ?? (v as { text?: unknown }).text ?? '') : String(v)));
      if (celdas.some((c) => c !== '')) filas.push(celdas.join(' | '));
    });
    const texto = filas.join('\n');
    salida.push({ pagina: salida.length + 1, texto, origen: 'texto', confianza_ocr: null, legible: esLegible(texto, 'texto', null) });
  });
  return salida;
}

async function paginaImagen(ruta: string): Promise<PaginaExtraida[]> {
  const r = await ocrImagen(ruta);
  return [{ pagina: 1, texto: r.texto, origen: 'ocr', confianza_ocr: r.confianza, legible: esLegible(r.texto, 'ocr', r.confianza) }];
}

export async function extraerPaginas(ruta: string, extension: string, avance?: Avance): Promise<PaginaExtraida[]> {
  switch (extension) {
    case 'pdf':
      return paginasPdf(ruta, avance);
    case 'docx':
      return paginasDocx(ruta);
    case 'xlsx':
      return paginasXlsx(ruta);
    case 'md':
    case 'txt':
      return paginasTexto(ruta);
    case 'jpg':
    case 'jpeg':
    case 'png':
      return paginaImagen(ruta);
    default:
      throw new Error(`Formato no admitido: ${extension}`);
  }
}

export function leerArchivo(ruta: string): Buffer {
  return readFileSync(ruta);
}

/** Con el lector en JavaScript no hay nada que instalar; solo se exige poppler y Tesseract si se forzó el modo nativo. */
export async function exigirHerramientas() {
  if ((await modoLector()) === 'js') return;
  const h = await herramientasDisponibles();
  const faltan = [!h.pdftotext && 'pdftotext', !h.pdftoppm && 'pdftoppm', proveedorOcr() !== 'none' && !h.tesseract && 'tesseract'].filter(Boolean);
  if (faltan.length) throw new Error(`Faltan programas de lectura (${faltan.join(', ')}). Instálelos o quite LECTOR=nativo del .env para usar el lector integrado.`);
}
