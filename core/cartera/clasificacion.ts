/**
 * La semana de gracia y los sectores.
 *
 * Aquí vivía la lista de «acciones inmediatas» (vencida sin decidir, cronograma movido, elevada,
 * sin revisar hoy, falta el resultado). Willy la redujo el 2026-12-06 a una sola, «falta el
 * resultado», y el mismo día la retiró también: la presentada sin resultado se cierra sola el día
 * después de su buena pro (`cerrarPresentadasSinResultado`). Las otras repetían avisos que la
 * ficha, el Centro o las fichas por leer ya daban, y convertían la cartera en una lista de
 * pendientes que GBO no pidió.
 */

/**
 * Cuántos días se queda abierta una convocatoria que venció sin que GBO la tomara, antes de pasar
 * sola a Cerradas.
 *
 * Corridos, no hábiles: el plazo del SEACE no espera a los feriados, y una convocatoria que venció
 * el viernes está igual de vencida el lunes.
 */
export const GRACIA_DIAS = 7;

/** Días corridos desde que venció, o null si no venció o ya pasó la gracia. */
export function diasVencida(presentacion: string | null, hoy: string): number | null {
  if (!presentacion) return null;
  const dia = presentacion.slice(0, 10);
  if (dia >= hoy) return null;
  const d = Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${dia}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(d) && d <= GRACIA_DIAS ? Math.max(0, d) : null;
}

/**
 * Los sectores, en un solo lugar.
 *
 * Los usan las convocatorias para repartirse y los profesionales del repositorio para decir en qué
 * tipo de obra han trabajado. Dos listas separadas se habrían desincronizado al primer sector nuevo.
 *
 * Son los cinco del prompt de GBO, en su orden y con sus nombres (Willy, 2026-12-07). «Energía y
 * otras infraestructuras» reúne también suelos, geotecnia y servicios técnicos, como dice el prompt.
 * Internacionales y Obras por Impuestos no son sectores sino canales (`CANALES`): adentro hay vías,
 * colegios y saneamiento.
 */
export const SECTORES = [
  ['CARRETERA', 'Carreteras y transporte'],
  ['COLEGIOS', 'Colegios y educación'],
  ['HOSPITALES', 'Hospitales y salud'],
  ['SANEAMIENTO', 'Agua, saneamiento y riego'],
  ['ENERGIA', 'Energía y otras infraestructuras'],
] as const satisfies readonly (readonly [string, string])[];

export type Sector = (typeof SECTORES)[number][0];

export const NOMBRE_SECTOR: Record<string, string> = Object.fromEntries(SECTORES);

/**
 * El tipo de trabajo: la columna CLASE del Excel de Mónica. Se guarda en `procesos.familia`.
 * OXI dejó de ser un tipo de trabajo el 2026-12-07: es un canal, y sus procesos son supervisiones
 * o ejecuciones como cualquier otro.
 */
export const TIPOS_TRABAJO = [
  ['CONSULTORIA', 'Consultoría de obra'],
  ['OBRA', 'Ejecución de obra'],
  ['SERVICIO', 'Servicio'],
] as const satisfies readonly (readonly [string, string])[];

export const NOMBRE_TIPO: Record<string, string> = Object.fromEntries(TIPOS_TRABAJO);

/** Cómo se convoca y se financia: las dos hojas del Excel que no son de un sector. */
export const CANALES = [
  ['NACIONAL', 'Nacional'],
  ['OXI', 'Obras por Impuestos'],
  ['INTERNACIONAL', 'Internacional'],
] as const satisfies readonly (readonly [string, string])[];

export const NOMBRE_CANAL: Record<string, string> = Object.fromEntries(CANALES);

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
