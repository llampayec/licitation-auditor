import { REGLAS } from './reglas';

/** Utilidades de texto: normalización, legibilidad, idioma y coincidencia de fragmentos citados. */

export const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');

export function normalizar(t: string): string {
  return sinTildes(t).toLowerCase().replace(/\s+/g, ' ').trim();
}

const tokens = (t: string) => normalizar(t).match(/[a-z0-9一-鿿]{3,}|[一-鿿]/g) ?? [];

/** Proporción de caracteres que son letras, dígitos, espacios o puntuación habitual. */
export function proporcionValida(t: string): number {
  if (t.length === 0) return 0;
  const validos = t.match(/[\p{L}\p{N}\s.,;:()/%$€¿?¡!\-–—"'«»°#&+=\[\]]/gu)?.length ?? 0;
  return validos / t.length;
}

export function esLegible(texto: string, origen: 'texto' | 'ocr', confianzaOcr: number | null): boolean {
  const limpio = texto.replace(/\s+/g, '');
  if (limpio.length < REGLAS.minimo_caracteres_pagina) return false;
  if (proporcionValida(texto) < REGLAS.proporcion_minima_valida) return false;
  if (origen === 'ocr' && confianzaOcr !== null && confianzaOcr < REGLAS.confianza_minima_ocr) return false;
  return true;
}

const ES = new Set(['de', 'la', 'el', 'que', 'y', 'en', 'los', 'las', 'para', 'con', 'por', 'del', 'se', 'una', 'su']);
const EN = new Set(['the', 'and', 'of', 'to', 'in', 'for', 'with', 'is', 'that', 'on', 'by', 'this', 'are', 'be']);

/** Idioma dominante de un texto: es, en, zh u otro. Heurística simple, suficiente para marcar traducciones. */
export function detectarIdioma(texto: string): 'es' | 'en' | 'zh' | 'otro' {
  const cjk = texto.match(/[一-鿿]/g)?.length ?? 0;
  const letras = texto.replace(/\s+/g, '').length;
  if (letras > 0 && cjk / letras > 0.2) return 'zh';
  const palabras = normalizar(texto).split(/[^a-z]+/).filter(Boolean);
  if (palabras.length < 15) return 'otro';
  let es = 0;
  let en = 0;
  for (const p of palabras) {
    if (ES.has(p)) es++;
    if (EN.has(p)) en++;
  }
  if (es === 0 && en === 0) return 'otro';
  return es >= en ? 'es' : 'en';
}

/**
 * ¿El fragmento citado aparece en el texto de la página? Coincidencia literal normalizada o, si no,
 * cobertura de palabras del fragmento (tolerancia para texto reconocido por OCR).
 */
export function fragmentoEnTexto(fragmento: string, texto: string, minimo = REGLAS.coincidencia_minima): boolean {
  const f = normalizar(fragmento);
  const t = normalizar(texto);
  if (f.length === 0) return false;
  if (t.includes(f)) return true;
  const palabras = tokens(fragmento);
  if (palabras.length === 0) return false;
  const enPagina = new Set(tokens(texto));
  const halladas = palabras.filter((p) => enPagina.has(p)).length;
  return halladas / palabras.length >= minimo;
}

/** Números con al menos 3 dígitos y fechas, para comparar un original con su traducción. */
export function datosClave(texto: string): { numeros: Set<string>; fechas: Set<string> } {
  const numeros = new Set<string>();
  const fechas = new Set<string>();
  const limpio = texto.replace(/(\d)[\s.,'](?=\d{3}\b)/g, '$1');
  for (const m of limpio.matchAll(/\d{3,}(?:[.,]\d{1,2})?/g)) numeros.add(m[0].replace(',', '.'));
  for (const m of texto.matchAll(/\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})\b/g)) {
    fechas.add(`${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`);
  }
  for (const m of texto.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) fechas.add(m[0]);
  return { numeros, fechas };
}
