/**
 * El único lugar donde se decide qué le pasa a una convocatoria y cuál de esas cosas va primero.
 *
 * Antes había dos. El tablero repartía por el orden del veredicto y la cartera por el suyo, y como
 * una convocatoria vencida a la que además le movieron el cronograma cae en los dos, cada pantalla
 * la contaba en un montón distinto: el tablero decía 4 vencidas sin decisión y la cartera 1, sobre
 * las mismas. Dos listas de condiciones sobre los mismos hechos no se contradicen a veces: se
 * contradicen siempre, y basta que alguien agregue un caso a una sola para que vuelva a pasar.
 *
 * Acá vive la lista de prioridad y la definición de la ventana de gracia. Lo que cada pantalla
 * agrega son las palabras y los botones, no el criterio.
 */

/**
 * Cuántos días se queda a la vista una convocatoria que venció sin decisión.
 *
 * Corridos, no hábiles: el plazo del SEACE no espera a los feriados, y una convocatoria que venció
 * el viernes está igual de vencida el lunes.
 */
export const GRACIA_DIAS = 7;

export type ClaveAccion = 'VENCIO' | 'RESULTADO' | 'CRONOGRAMA' | 'ELEVADO' | 'REVISAR';

/** El orden en que se atienden cuando una convocatoria cae en varias. */
export const PRIORIDAD: ClaveAccion[] = ['VENCIO', 'RESULTADO', 'CRONOGRAMA', 'ELEVADO', 'REVISAR'];

/** Los hechos de los que depende la clasificación. Ninguno es una decisión de la plataforma. */
export interface Hechos {
  /** El estado en la cartera: PREPARANDO, EVALUANDO, PRESENTADA, VENCIDA… */
  estado: string;
  /** Si es un estado que todavía se trabaja. */
  activa: boolean;
  presentacion: string | null;
  buenaPro: string | null;
  cronogramaCambio: string | null;
  elevado: string | null;
  revisadaHoy: boolean;
  /**
   * Nadie la tomó todavía: llegó del radar y sigue «Por evaluar».
   *
   * Desde que la cartera recibe todo el radar principal (2026-12-06), cientos de filas están así y
   * nadie está obligado a evaluarlas. Pedirles algo —mirar la ficha hoy, decidir antes de que
   * venza— convertiría la cartera en una lista de pendientes que GBO no pidió.
   */
  porEvaluar?: boolean;
}

/** Días corridos desde que venció, o null si no venció o ya pasó la gracia. */
export function diasVencida(presentacion: string | null, hoy: string): number | null {
  if (!presentacion) return null;
  const dia = presentacion.slice(0, 10);
  if (dia >= hoy) return null;
  const d = Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${dia}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(d) && d <= GRACIA_DIAS ? Math.max(0, d) : null;
}

/** Qué le pasa a una convocatoria, o null si no le pasa nada que pida atención. */
export function clasificar(h: Hechos, hoy: string): ClaveAccion | null {
  if (h.porEvaluar) return null;
  // Una en preparación cuya fecha pasó ya no pide nada: preguntar si se presentó era ruido, y Willy
  // lo sacó (2026-12-06). La presentación la confirma la ficha del SEACE o quien cambie la decisión.
  if (h.estado === 'VENCIDA' && diasVencida(h.presentacion, hoy) !== null) return 'VENCIO';
  if (h.estado === 'PRESENTADA' && h.buenaPro !== null && h.buenaPro < hoy) return 'RESULTADO';
  if (h.cronogramaCambio !== null) return 'CRONOGRAMA';
  if (h.elevado !== null) return 'ELEVADO';
  if (h.activa && h.presentacion !== null && h.presentacion >= hoy && !h.revisadaHoy) return 'REVISAR';
  return null;
}

/**
 * Los sectores, en un solo lugar.
 *
 * Los usan las convocatorias para repartirse y los profesionales del repositorio para decir en qué
 * tipo de obra han trabajado. Dos listas separadas se habrían desincronizado al primer sector nuevo.
 */
export const SECTORES = [
  ['CARRETERA', 'Carreteras'],
  ['COLEGIOS', 'Colegios'],
  ['HOSPITALES', 'Hospitales'],
  ['SANEAMIENTO', 'Saneamiento'],
  ['SUELOS', 'Mecánica de suelos'],
  ['INTERNACIONAL', 'Internacionales'],
] as const satisfies readonly (readonly [string, string])[];

export type Sector = (typeof SECTORES)[number][0];

export const NOMBRE_SECTOR: Record<string, string> = Object.fromEntries(SECTORES);

/** Los sectores de un profesional, guardados como códigos separados por coma. */
export function leerSectores(csv: string | null): string[] {
  return (csv ?? '')
    .split(',')
    .map((x) => x.trim().toUpperCase())
    .filter((x) => x in NOMBRE_SECTOR);
}

/** Normaliza lo elegido en un formulario: sin repetidos, en el orden de la lista. */
export function escribirSectores(elegidos: string[]): string | null {
  const s = new Set(elegidos.map((x) => x.trim().toUpperCase()));
  const r = SECTORES.map(([c]) => c).filter((c) => s.has(c));
  return r.length ? r.join(',') : null;
}
