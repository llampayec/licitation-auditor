/**
 * Título legible de una convocatoria a partir del objeto que publica la entidad.
 *
 * El objeto suele empezar con una fórmula igual para todas («Contratación del servicio de consultoría
 * de obra para la supervisión de la ejecución de la obra: …») y el nombre del proyecto viene después de
 * los dos puntos. Aquí se deja el nombre del proyecto, sin el CUI final, y se pasa de MAYÚSCULAS a
 * mayúscula inicial en cada palabra.
 */

const MENORES = new Set(['de', 'del', 'la', 'el', 'las', 'los', 'en', 'y', 'e', 'para', 'al', 'a', 'con', 'por', 'o', 'u']);
const SIGLAS = new Set(['cui', 'rnp', 'pip', 'gr', 'cop', 'iesp', 'psi', 'seace', 'sedapal', 'ii', 'iii', 'iv', 'vi', 'vii']);

function proporcionMayusculas(t: string): number {
  const letras = t.replace(/[^\p{L}]/gu, '');
  if (!letras) return 0;
  return letras.replace(/[^\p{Lu}]/gu, '').length / letras.length;
}

function palabra(p: string, primera: boolean): string {
  const bajo = p.toLowerCase();
  if (/\d/.test(p) || /\./.test(p) || SIGLAS.has(bajo.replace(/[^\p{L}]/gu, ''))) return p.toUpperCase();
  if (!primera && MENORES.has(bajo)) return bajo;
  return bajo.charAt(0).toUpperCase() + bajo.slice(1);
}

export function tituloConvocatoria(objeto: string | null | undefined, max = 150): string | null {
  if (!objeto) return null;
  let t = objeto.replace(/[¿?"“”«»]/g, '').replace(/\s+/g, ' ').trim();
  const dosPuntos = t.indexOf(':');
  if (dosPuntos > 0 && dosPuntos < 170 && t.length - dosPuntos > 25 && !/\bTRAMO$/i.test(t.slice(0, dosPuntos).trim())) t = t.slice(dosPuntos + 1).trim();
  t = t.replace(/[,\s-]*(con\s+)?(cui|c[oó]digo [uú]nico)\b.*$/i, '').replace(/[,\s]*seg[uú]n t[eé]rminos.*$/i, '').trim();
  // El lugar (distrito, provincia) va al final y recorta el título justo donde está lo que distingue al proyecto.
  const sinLugar = t.replace(/[,\s-]+(distritos?|provincia|departamento)\b.*$/i, '').trim();
  if (sinLugar.length > 25) t = sinLugar;
  t = t.replace(/^[¿\s]+|[\s¿.,-]+$/g, '');
  if (!t) return null;
  if (proporcionMayusculas(t) > 0.6) t = t.split(' ').map((p, i) => palabra(p, i === 0)).join(' ');
  else t = t.charAt(0).toUpperCase() + t.slice(1);
  return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, '') + '…' : t;
}
