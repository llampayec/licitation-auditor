/**
 * El único lugar donde se decide cómo se ve un importe. Ningún número de dinero se imprime sin pasar por aquí:
 * un importe sin separadores de miles esconde un dígito de más o de menos, y en esta plataforma los importes
 * deciden si una propuesta alcanza el mínimo.
 */

const SIMBOLO: Record<string, string> = { PEN: 'S/', USD: 'US$', EUR: '€', CNY: '¥' };

/** 2400316.52 → 'S/ 2,400,317'. Para fichas y detalle, donde el dígito importa. */
export function monto(n: number | null | undefined, moneda = 'PEN', vacio = '—'): string {
  if (n == null || !Number.isFinite(n)) return vacio;
  return `${SIMBOLO[moneda] ?? moneda} ${Math.round(n).toLocaleString('es-PE')}`;
}

/** 2400316.52 → 'S/ 2.4 M'. Un decimal: la columna se lee en vertical y lo que decide es el orden de magnitud. */
export function millones(n: number | null | undefined, moneda = 'PEN', vacio = '—'): string {
  if (n == null || !Number.isFinite(n)) return vacio;
  const s = SIMBOLO[moneda] ?? moneda;
  return n >= 1e6 ? `${s} ${(n / 1e6).toLocaleString('es-PE', { maximumFractionDigits: 1 })} M` : monto(n, moneda, vacio);
}

/** Lo que el usuario escribió en un campo de importe → número, o null si no escribió nada. */
export function leerMonto(texto: string): number | null {
  const limpio = texto.replace(/[^\d.,-]/g, '').replace(/,/g, '');
  if (!limpio) return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}

/** Un número tal como se muestra mientras se escribe en un campo: '2400316.52' → '2,400,316.52'. */
export function conSeparadores(texto: string): string {
  const limpio = texto.replace(/[^\d.]/g, '');
  if (!limpio) return '';
  const [entera, ...resto] = limpio.split('.');
  const miles = Number(entera || '0').toLocaleString('es-PE');
  return resto.length ? `${miles}.${resto.join('').slice(0, 2)}` : miles;
}
