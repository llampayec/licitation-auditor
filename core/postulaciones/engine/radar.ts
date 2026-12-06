/**
 * Qué es «el radar» y en qué orden se muestra (paso 5 de docs/estado.md).
 *
 * Decidido por Willy el 2026-12-06: **primero siempre el monto, de mayor a menor**. GBO vio una
 * convocatoria de S/ 75 mil encabezando la bandeja y le pareció absurdo; ellos miran «del millón
 * para arriba». El prompt ordena por sector y pone la consultoría antes que la obra; aquí el
 * sector y el rol quedan como filtros y como etiqueta de cada fila, y el orden lo manda el monto.
 * Lo que no tiene monto publicado va al final de su vista, nunca arriba, y se dice «Sin valor
 * publicado».
 *
 * Las vistas parten lo detectado sin decidir en pedazos que no se pisan: cada fila NUEVA cae en
 * exactamente una. Nada se descarta solo: lo cerrado y lo chico siguen a un clic y contados.
 *
 * Una sola definición para la bandeja, la cola de fichas, la cartera y el inicio: antes cada
 * pantalla contaba su universo y decían cifras distintas (2 246 «por decidir» contra 294 fichas).
 */

export type VistaRadar = 'radar' | 'complementario' | 'sin_dato' | 'menores' | 'cerradas';

export const VISTAS: { clave: VistaRadar; nombre: string; explica: string }[] = [
  { clave: 'radar', nombre: 'Radar principal', explica: 'Más de S/ 900 mil fuera de Lima, todo monto en Lima, y Obras por Impuestos. Sin señal de cierre.' },
  { clave: 'complementario', nombre: 'Complementario', explica: 'Fuera de Lima, de S/ 200 mil a S/ 900 mil. Sin señal de cierre.' },
  { clave: 'sin_dato', nombre: 'Sin monto o sin lugar', explica: 'El SEACE no publicó el valor referencial, o no se sabe dónde es la obra. Puede ser grande: hay que mirarlo.' },
  { clave: 'menores', nombre: 'Menores a S/ 200 mil', explica: 'Fuera de Lima y hasta S/ 200 mil: fuera del seguimiento ordinario de GBO.' },
  { clave: 'cerradas', nombre: 'Cerradas', explica: 'Con buena pro, contrato o desierto publicado, o con la presentación ya pasada.' },
];

/** Cerrada: con señal publicada o vigencia CERRADA (presentación pasada). */
const cerrada = (a: string) => `(${a}senal_cierre IS NOT NULL OR COALESCE(${a}vigencia, '') = 'CERRADA')`;

/**
 * La condición SQL de una vista, sobre la tabla `oportunidades` con el alias dado ('' sin alias).
 * Con `soloSeace` quedan fuera las de Obras por Impuestos, que no tienen ficha en el SEACE.
 */
export function condicionVista(vista: VistaRadar, alias = 'o', opciones: { soloSeace?: boolean } = {}): string {
  const a = alias ? `${alias}.` : '';
  const nueva = `${a}estado = 'NUEVA'`;
  const abierta = `NOT ${cerrada(a)}`;
  const oxi = `COALESCE(${a}fuente, 'SEACE') = 'OXI'`;
  switch (vista) {
    case 'radar':
      return opciones.soloSeace
        ? `${nueva} AND ${abierta} AND ${a}tramo = 'PRINCIPAL' AND NOT ${oxi}`
        : `${nueva} AND ${abierta} AND (${a}tramo = 'PRINCIPAL' OR ${oxi})`;
    case 'complementario':
      return `${nueva} AND ${abierta} AND ${a}tramo = 'COMPLEMENTARIO' AND NOT ${oxi}`;
    case 'sin_dato':
      return `${nueva} AND ${abierta} AND NOT ${oxi} AND COALESCE(${a}tramo, 'SIN_MONTO') IN ('SIN_MONTO', 'SIN_UBICACION')`;
    case 'menores':
      return `${nueva} AND ${abierta} AND NOT ${oxi} AND ${a}tramo = 'FUERA_DE_SEGUIMIENTO'`;
    case 'cerradas':
      return `${nueva} AND ${cerrada(a)}`;
  }
}

/**
 * El orden de Willy: monto de mayor a menor; lo que no tiene monto, al final. A igual monto,
 * lo que se presenta antes y lo más reciente.
 */
export function ordenPorMonto(alias = 'o'): string {
  const a = alias ? `${alias}.` : '';
  return `COALESCE(${a}valor_referencial, 0) <= 0, ${a}valor_referencial DESC, ${a}presentacion IS NULL, ${a}presentacion, ${a}publicada_en DESC, ${a}id`;
}

export const esVista = (v: string | undefined): v is VistaRadar => VISTAS.some((x) => x.clave === v);

/** Sectores en el orden del prompt (docs/criterio/prompt_gbo.md, secciones 2 a 6), con su nombre en pantalla. */
export const SECTORES_RADAR: { clave: string; nombre: string }[] = [
  { clave: 'CARRETERAS Y TRANSPORTE', nombre: 'Carreteras y transporte' },
  { clave: 'COLEGIOS Y EDUCACION', nombre: 'Colegios y educación' },
  { clave: 'HOSPITALES Y SALUD', nombre: 'Hospitales y salud' },
  { clave: 'AGUA, SANEAMIENTO Y RIEGO', nombre: 'Agua, saneamiento y riego' },
  { clave: 'ENERGIA Y OTRAS INFRAESTRUCTURAS', nombre: 'Energía y otras infraestructuras' },
  { clave: 'SERVICIOS DE SUELOS Y AFINES', nombre: 'Servicios de suelos y afines' },
];

export const nombreSector = (s: string | null | undefined) => SECTORES_RADAR.find((x) => x.clave === s)?.nombre ?? null;

export const NOMBRE_ROL: Record<string, string> = { CONSULTORIA: 'Consultoría', EJECUCION: 'Obra', OTRO: 'Otro' };

/** Filas por página en la bandeja: 2 245 tarjetas de una vez colgaban el navegador (evidencia §13). */
export const POR_PAGINA = 50;
