import { normalizar } from './busqueda';

/**
 * El criterio de GBO aplicado a una convocatoria (docs/criterio/prompt_gbo.md).
 *
 * Separado a propósito del filtro de `busqueda.ts`: aquel decide qué entra al sistema, este decide
 * en qué radar cae y con qué prioridad. Son dos preguntas distintas y GBO las hace en ese orden.
 *
 * Nada de lo que hay acá adivina: si falta el dato, el juicio lo dice en vez de suponerlo.
 */

/** Dónde cae la convocatoria según el umbral del criterio. */
export type Radar = 'PRINCIPAL' | 'COMPLEMENTARIO' | 'FUERA' | 'SIN_MONTO';

/** Qué le tocaría hacer a GBO. Supervisa y proyecta; no ejecuta obra. */
export type Rol = 'CONSULTORIA' | 'EJECUCION' | 'OTRO';

export interface Juicio {
  radar: Radar;
  rol: Rol;
  sector: string | null;
  /** Si se tomó por limeña, y si eso fue una inferencia del nombre de la entidad. */
  lima: boolean;
  lima_inferida: boolean;
  razon: string;
}

export interface Entrada {
  objeto: string | null;
  entidad: string | null;
  categoria: string | null;
  valor: number | null;
}

export const UMBRAL_PRINCIPAL = 900_000;
export const UMBRAL_COMPLEMENTARIO = 200_000;

/**
 * Entidades nacionales que viven en Lima pero contratan en todo el país.
 *
 * El criterio dice «Lima Metropolitana y región Lima, todos los montos», y eso es sobre dónde está
 * la obra, no dónde tiene su sede quien convoca. Un ministerio con domicilio en Jesús María que
 * licita una carretera en Cusco no es una convocatoria limeña, y tratarla como tal metería al radar
 * principal todo lo que publica el Estado central.
 */
const NACIONALES = [
  'MINISTERIO', 'MTC-', 'PROVIAS', 'PRONIS', 'PRONIED', 'PNSR', 'PNSU', 'AGRORURAL',
  'INABIF', 'SENCICO', 'ESSALUD', 'PETROPERU', 'SUNASS', 'OSITRAN', 'INDECI', 'PERU COMPRAS',
];

/** Palabras que ponen la obra en Lima. SEDAPAL entra: su ámbito es Lima y Callao. */
const LIMEÑAS = ['LIMA', 'CALLAO', 'SEDAPAL'];

// El orden manda: gana el primer sector cuya palabra aparezca en el objeto. Donde una obra
// toca dos mundos —una subestación eléctrica dentro de un campus universitario— el sector
// queda decidido por este orden, no por el peso del trabajo. Si GBO quiere otro criterio,
// se cambia el orden de esta lista y nada más.
const SECTORES: [string, string[]][] = [
  ['HOSPITALES Y SALUD', ['HOSPITAL', 'SALUD', 'POSTA', 'CENTRO MEDICO', 'SANITARI', 'BIOMEDIC']],
  ['CARRETERAS Y TRANSPORTE', ['CARRETERA', 'VIAL', 'CAMINO', 'TRANSITABILIDAD', 'PUENTE', 'PISTA', 'VEREDA', 'FERROVIARI', 'MOVILIDAD URBANA', 'VIAS LOCALES', 'VIA LOCAL', 'PAVIMENT', 'ASFALT', 'BERMA', 'PEATONAL', 'VEHICULAR', 'TROCHA', 'CALLES', 'AVENIDA']],
  ['COLEGIOS Y EDUCACION', ['EDUCATIV', 'COLEGIO', 'INSTITUTO', 'UNIVERSID', 'ESCUELA', 'EDUCACION', 'I.E', 'PRONOEI']],
  ['AGUA, SANEAMIENTO Y RIEGO', ['SANEAMIENTO', 'AGUA POTABLE', 'ALCANTARILL', 'DESAGUE', 'RIEGO', 'IRRIGACION']],
  ['ENERGIA Y OTRAS INFRAESTRUCTURAS', ['ELECTRIFICA', 'ENERGIA', 'SUBESTACION', 'SUB ESTACION', 'ELECTRIC', 'ELECTROMECANIC', 'ENERGET', 'ALUMBRADO', 'LUMINARIA', 'RED SECUNDARIA', 'TRANSMISION', 'RESIDUOS SOLIDOS', 'PLANTA DE TRATAMIENTO']],
  ['SERVICIOS DE SUELOS Y AFINES', ['GEOTECNI', 'GEOLOGIC', 'DIAMANTINA', 'MECANICA DE SUELOS', 'ESTUDIO DE SUELOS', 'PERFORACION', 'INVENTARIO VIAL']],
];

/** Lo que GBO hace: supervisar y proyectar. */
const DE_CONSULTORIA = ['SUPERVISION', 'SUPERVICION', 'CONSULTORIA DE OBRA', 'EXPEDIENTE TECNICO', 'ESTUDIO DE PREINVERSION', 'FICHA TECNICA', 'GERENCIA DE PROYECTO'];

/**
 * Cuando el objeto no dice el sector, lo dice quien convoca.
 *
 * «Supervisión de la elaboración del expediente técnico y ejecución de obra» no nombra ningún
 * sector, pero si lo convoca Electronorte es energía y si lo convoca una dirección regional de
 * transportes es vial. Sin esto, 111 de 440 quedaban sin clasificar.
 */
const SECTOR_POR_ENTIDAD: [string, string[]][] = [
  ['ENERGIA Y OTRAS INFRAESTRUCTURAS', ['ELECTRO', 'ENERGIA', 'MINEM', 'DGER', 'HIDRANDINA', 'ADINELSA']],
  ['CARRETERAS Y TRANSPORTE', ['TRANSPORTES', 'DRTC', 'PROVIAS', 'MTC', 'VIALIDAD']],
  ['AGUA, SANEAMIENTO Y RIEGO', ['SEDAPAL', 'EPS ', 'SEDA', 'AGUA POTABLE', 'PSI', 'PRORRIDRE', 'AGRORURAL']],
  ['HOSPITALES Y SALUD', ['SALUD', 'DIRESA', 'ESSALUD', 'PRONIS', 'HOSPITAL']],
  ['COLEGIOS Y EDUCACION', ['EDUCACION', 'PRONIED', 'UNIVERSIDAD', 'UGEL']],
];

export function sectorDe(objeto: string | null, entidad: string | null = null): string | null {
  const d = normalizar(objeto);
  for (const [sector, palabras] of SECTORES) if (palabras.some((p) => d.includes(p))) return sector;
  const e = normalizar(entidad);
  if (e) for (const [sector, palabras] of SECTOR_POR_ENTIDAD) if (palabras.some((p) => e.includes(p))) return sector;
  return null;
}

export function rolDe(e: Entrada): Rol {
  const d = normalizar(e.objeto);
  if (DE_CONSULTORIA.some((p) => d.includes(p))) return 'CONSULTORIA';
  if (e.categoria === 'works') return 'EJECUCION';
  if (e.categoria === 'services') return 'CONSULTORIA';
  return 'OTRO';
}

export function esLima(entidad: string | null): { lima: boolean; inferida: boolean } {
  const d = normalizar(entidad);
  if (!d) return { lima: false, inferida: false };
  if (NACIONALES.some((p) => d.includes(p))) return { lima: false, inferida: true };
  return { lima: LIMEÑAS.some((p) => d.includes(p)), inferida: true };
}

/** El juicio completo. */
export function juzgar(e: Entrada): Juicio {
  const sector = sectorDe(e.objeto, e.entidad);
  const rol = rolDe(e);
  const { lima, inferida } = esLima(e.entidad);

  if (e.valor === null || e.valor <= 0) {
    return {
      radar: 'SIN_MONTO', rol, sector, lima, lima_inferida: inferida,
      razon: 'La fuente no publica el monto del servicio, así que no entra a un radar comercial. Vigilancia estratégica si hay una razón concreta.',
    };
  }
  if (lima) {
    return { radar: 'PRINCIPAL', rol, sector, lima, lima_inferida: inferida, razon: 'Lima Metropolitana o región Lima: entra con cualquier monto.' };
  }
  if (e.valor > UMBRAL_PRINCIPAL) {
    return { radar: 'PRINCIPAL', rol, sector, lima, lima_inferida: inferida, razon: `Fuera de Lima y por encima de S/ ${UMBRAL_PRINCIPAL.toLocaleString('es-PE')}.` };
  }
  if (e.valor > UMBRAL_COMPLEMENTARIO) {
    return { radar: 'COMPLEMENTARIO', rol, sector, lima, lima_inferida: inferida, razon: `Fuera de Lima, entre S/ ${UMBRAL_COMPLEMENTARIO.toLocaleString('es-PE')} y S/ ${UMBRAL_PRINCIPAL.toLocaleString('es-PE')}.` };
  }
  return { radar: 'FUERA', rol, sector, lima, lima_inferida: inferida, razon: `Fuera de Lima y hasta S/ ${UMBRAL_COMPLEMENTARIO.toLocaleString('es-PE')}: fuera del seguimiento comercial ordinario.` };
}
