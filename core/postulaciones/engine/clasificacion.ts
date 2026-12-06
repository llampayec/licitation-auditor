import { normalizar } from './busqueda';
import { NOMBRE_SENAL, type SenalDeCierre } from './cierre';
import { normalizarLugar } from './ubicacion';
import { CORTE_COMPLEMENTARIO, CORTE_PRINCIPAL, sinPisoDeMonto, tramoDe, type Tramo } from './umbral';

/**
 * La clasificación de una convocatoria con el criterio de GBO (docs/criterio/prompt_gbo.md).
 *
 * Es el único clasificador. Hasta el 2026-12-05 había dos con reglas distintas: `umbral.ts`, que se
 * guardaba y veía la interfaz, y `criterio.ts`, que exceptuaba a los ministerios con sede en Lima y
 * calculaba rol y sector pero sólo lo usaba un script. Catorce convocatorias del radar principal
 * caían distinto según a cuál se le preguntara.
 *
 * Responde cuatro preguntas, en este orden: en qué tramo cae (umbral.ts sigue siendo el único
 * sitio de los cortes), qué le tocaría hacer a GBO, de qué sector es y si sigue viva. Nada se
 * descarta acá: todo esto ordena, no filtra. Y nada se adivina: lo que no se sabe se dice.
 */

// ---------------------------------------------------------------------------------------------
// Dónde está la obra
// ---------------------------------------------------------------------------------------------

/**
 * Entidades nacionales que tienen su sede en Lima pero contratan en todo el país.
 *
 * El registro OCDS publica el departamento de quien convoca, no el de la obra. Para un gobierno
 * regional o una municipalidad coinciden; para un ministerio, no. El prompt dice «Lima
 * Metropolitana y región Lima, todos los montos», y eso es sobre la obra: un ministerio con
 * domicilio en Jesús María que licita una carretera en Cusco no es una convocatoria limeña.
 */
const NACIONALES = [
  'MINISTERIO', 'PROGRAMA NACIONAL', 'MTC-', 'PROVIAS', 'PRONIS', 'PRONIED', 'PNSR', 'PNSU', 'AGRORURAL',
  'INABIF', 'SENCICO', 'ESSALUD', 'PETROPERU', 'SUNASS', 'OSITRAN', 'INDECI', 'PERU COMPRAS',
  // Agregadas el 6/12 (aprobado por Willy): figuraban en Lima por su sede y contratan en todo el
  // país. Sedapal, Invermet, la ATU, la SBS, FONAFE y las universidades de la región trabajan en
  // Lima: no van.
  'PROGRAMA SUBSECTORIAL DE IRRIGACION', 'SERVICIO NACIONAL', 'INSTITUTO NACIONAL DE INNOVACION AGRARIA',
  'BANCO DE LA NACION', 'ELECTROPERU', 'FUERZAS ARMADAS', 'SUPERINTENDENCIA NACIONAL', 'ORGANISMO SUPERVISOR',
  'ORGANISMO DE EVALUACION Y FISCALIZACION', 'NORMALIZACION PREVISIONAL', 'ACTIVOS MINEROS',
  'ADMINISTRACION DE INFRAESTRUCTURA ELECTRICA', 'BOMBEROS', 'SEGURO SOCIAL DE SALUD',
];

export function esNacional(entidad: string | null): boolean {
  const e = normalizar(entidad);
  return !!e && NACIONALES.some((p) => e.includes(p));
}

const DEPARTAMENTOS = [
  'AMAZONAS', 'ANCASH', 'APURIMAC', 'AREQUIPA', 'AYACUCHO', 'CAJAMARCA', 'CALLAO', 'CUSCO', 'HUANCAVELICA',
  'HUANUCO', 'ICA', 'JUNIN', 'LA LIBERTAD', 'LAMBAYEQUE', 'LIMA', 'LORETO', 'MADRE DE DIOS', 'MOQUEGUA',
  'PASCO', 'PIURA', 'PUNO', 'SAN MARTIN', 'TACNA', 'TUMBES', 'UCAYALI',
];

/**
 * El departamento que nombra el objeto, si nombra uno solo.
 *
 * Las convocatorias de obra suelen cerrar con «distrito de…, provincia de…, departamento de…».
 * Primero se busca esa fórmula; si no está, cualquier mención de un departamento como palabra
 * entera. Si aparecen dos o más, no se elige: un tramo de carretera entre Cusco y Puno no es de
 * ninguno de los dos para efectos del piso de Lima, y elegir sería suponer.
 *
 * San Martín de Porres es un distrito de Lima, no el departamento de San Martín: se quita antes.
 * Y 91 objetos del OECE traen «\n» escrito como texto, no como salto de línea; sin quitarlo,
 * «\nUCAYALI» se lee «NUCAYALI».
 */
export function departamentoEnObjeto(objeto: string | null): string | null {
  const o = ` ${normalizar((objeto ?? '').replace(/\\n/g, ' ')).replace(/[^A-Z0-9]+/g, ' ')} `.replace(/ SAN MARTIN DE PORRES /g, ' ');
  const unico = (xs: string[]) => (new Set(xs).size === 1 ? xs[0]! : null);

  const explicitos = DEPARTAMENTOS.filter((d) => new RegExp(` (DEPARTAMENTO|REGION) (DE |DEL )?${d} `).test(o));
  if (explicitos.length > 0) return unico(explicitos);

  return unico(DEPARTAMENTOS.filter((d) => o.includes(` ${d} `)));
}

export interface LugarDeLaObra {
  departamento: string | null;
  /** De dónde salió: el registro de quien convoca, el texto del objeto, o ninguno. */
  origen: 'REGISTRO' | 'OBJETO' | 'DESCONOCIDO';
  nacional: boolean;
}

/**
 * El departamento que cuenta para el umbral.
 *
 * Sólo se corrige el caso en que el registro dice Lima y quien convoca es una entidad nacional,
 * porque ése es el único en que el domicilio engaña. Una entidad nacional desconcentrada (Provías
 * zonal Cusco) ya trae su propio departamento en el registro y se respeta.
 */
export function lugarDeLaObra(departamentoRegistro: string | null, entidad: string | null, objeto: string | null): LugarDeLaObra {
  const registro = normalizarLugar(departamentoRegistro);
  const nacional = esNacional(entidad);
  if (registro === 'LIMA' && nacional) {
    const d = departamentoEnObjeto(objeto);
    return { departamento: d, origen: d ? 'OBJETO' : 'DESCONOCIDO', nacional };
  }
  return { departamento: registro, origen: registro ? 'REGISTRO' : 'DESCONOCIDO', nacional };
}

// ---------------------------------------------------------------------------------------------
// Qué le tocaría a GBO y de qué sector es
// ---------------------------------------------------------------------------------------------

/** Qué le tocaría hacer a GBO. Supervisa y proyecta; no ejecuta obra. */
export type Rol = 'CONSULTORIA' | 'EJECUCION' | 'OTRO';

/** Lo que GBO hace: supervisar y proyectar. */
const DE_CONSULTORIA = ['SUPERVISION', 'SUPERVICION', 'CONSULTORIA DE OBRA', 'EXPEDIENTE TECNICO', 'ESTUDIO DE PREINVERSION', 'FICHA TECNICA', 'GERENCIA DE PROYECTO'];

/**
 * Diseño y construcción: «elaboración del expediente técnico y ejecución de obra». Nombra el
 * expediente, pero el contrato es de obra: lo gana un constructor (sección 9 del prompt,
 * contratos integrados). Sin esto, el 6/12 once obras de hasta S/ 168 millones encabezaban la
 * consultoría al ordenar por monto. «Expediente técnico para la ejecución de la obra» sigue siendo
 * consultoría: sólo cuenta la ejecución contratada junto con el expediente.
 */
const DISENO_Y_CONSTRUCCION = [
  /EXPEDIENTE TECNICO[^;:]{0,60}\bY (LA )?EJECUCION (DE|DEL)\b/,
  /^(CONTRATACION (PARA|DE) LA )?EJECUCION (DE (LA )?OBRA|DEL PROYECTO)\b/,
  /DISENO Y CONSTRUCCION/,
];

/** El objeto manda sobre la categoría: una supervisión mal categorizada como obra sigue siendo consultoría. */
export function rolDe(objeto: string | null, categoria: string | null): Rol {
  const d = normalizar(objeto);
  if (!/SUPERVI[SCO]|CONSULTORIA DE OBRA/.test(d) && DISENO_Y_CONSTRUCCION.some((r) => r.test(d))) return 'EJECUCION';
  if (DE_CONSULTORIA.some((p) => d.includes(p))) return 'CONSULTORIA';
  if (categoria === 'works') return 'EJECUCION';
  if (categoria === 'services') return 'CONSULTORIA';
  return 'OTRO';
}

// El orden manda: gana el primer sector cuya palabra aparezca en el objeto. Donde una obra
// toca dos mundos —una subestación eléctrica dentro de un campus universitario— el sector
// queda decidido por este orden, no por el peso del trabajo. Si GBO quiere otro criterio,
// se cambia el orden de esta lista y nada más.
const SECTORES: [string, string[]][] = [
  // Sin «SANITARI» (aprobado por Willy, 6/12): metía en salud las «instalaciones sanitarias», los
  // «servicios sanitarios» de un colegio y los rellenos sanitarios. Lo que es de salud dice salud.
  ['HOSPITALES Y SALUD', ['HOSPITAL', 'SALUD', 'POSTA', 'CENTRO MEDICO', 'BIOMEDIC']],
  ['CARRETERAS Y TRANSPORTE', ['CARRETERA', 'VIAL', 'CAMINO', 'TRANSITABILIDAD', 'PUENTE', 'PISTA', 'VEREDA', 'FERROVIARI', 'MOVILIDAD URBANA', 'VIAS LOCALES', 'VIA LOCAL', 'PAVIMENT', 'ASFALT', 'BERMA', 'PEATONAL', 'VEHICULAR', 'TROCHA', 'CALLES', 'AVENIDA']],
  ['COLEGIOS Y EDUCACION', ['EDUCATIV', 'COLEGIO', 'INSTITUTO', 'UNIVERSID', 'ESCUELA', 'EDUCACION', 'I.E', 'PRONOEI']],
  ['AGUA, SANEAMIENTO Y RIEGO', ['SANEAMIENTO', 'AGUA POTABLE', 'ALCANTARILL', 'DESAGUE', 'RIEGO', 'IRRIGACION']],
  ['ENERGIA Y OTRAS INFRAESTRUCTURAS', ['ELECTRIFICA', 'ENERGIA', 'SUBESTACION', 'SUB ESTACION', 'ELECTRIC', 'ELECTROMECANIC', 'ENERGET', 'ALUMBRADO', 'LUMINARIA', 'RED SECUNDARIA', 'TRANSMISION', 'RESIDUOS SOLIDOS', 'PLANTA DE TRATAMIENTO']],
  ['SERVICIOS DE SUELOS Y AFINES', ['GEOTECNI', 'GEOLOGIC', 'DIAMANTINA', 'MECANICA DE SUELOS', 'ESTUDIO DE SUELOS', 'PERFORACION', 'INVENTARIO VIAL']],
];

/**
 * Cuando el objeto no dice el sector, lo dice quien convoca.
 *
 * «Supervisión de la elaboración del expediente técnico y ejecución de obra» no nombra ningún
 * sector, pero si lo convoca Electronorte es energía y si lo convoca una dirección regional de
 * transportes es vial. Sin esto, 111 de 440 quedaban sin clasificar (2026-12-03).
 */
const SECTOR_POR_ENTIDAD: [string, string[]][] = [
  ['ENERGIA Y OTRAS INFRAESTRUCTURAS', ['ELECTRO', 'ENERGIA', 'MINEM', 'DGER', 'HIDRANDINA', 'ADINELSA']],
  ['CARRETERAS Y TRANSPORTE', ['TRANSPORTES', 'DRTC', 'PROVIAS', 'MTC', 'VIALIDAD']],
  ['AGUA, SANEAMIENTO Y RIEGO', ['SEDAPAL', 'EPS ', 'SEDA', 'AGUA POTABLE', 'PSI', 'PRORRIDRE', 'AGRORURAL']],
  ['HOSPITALES Y SALUD', ['SALUD', 'DIRESA', 'ESSALUD', 'PRONIS', 'HOSPITAL']],
  ['COLEGIOS Y EDUCACION', ['EDUCACION', 'PRONIED', 'UNIVERSIDAD', 'UGEL']],
];

/** Sin sector es un resultado válido: según el prompt, esas obras van a la sección de obras en general. */
export function sectorDe(objeto: string | null, entidad: string | null = null): string | null {
  const d = normalizar(objeto);
  for (const [sector, palabras] of SECTORES) if (palabras.some((p) => d.includes(p))) return sector;
  const e = normalizar(entidad);
  if (e) for (const [sector, palabras] of SECTOR_POR_ENTIDAD) if (palabras.some((p) => e.includes(p))) return sector;
  return null;
}

// ---------------------------------------------------------------------------------------------
// Si sigue viva
// ---------------------------------------------------------------------------------------------

export type Vigencia = 'CERRADA' | 'POR_CONFIRMAR' | 'VIGENTE_PROBABLE';

/**
 * Días desde la convocatoria a partir de los cuales, sin otra prueba, la vigencia pasa a «Por
 * confirmar». Decidido por Willy el 2026-12-05: 90 y no 60, porque en la cartera de GBO una de
 * cada cuatro convocatorias presenta después de los 69 días. Se prefiere dejar alguna cerrada sin
 * marcar antes que esconder una abierta.
 */
export const DIAS_POR_CONFIRMAR = 90;

export interface DatosVigencia {
  /** Señal de cierre publicada en el registro OCDS (cierre.ts), si la hay. */
  senal: SenalDeCierre | null;
  /** Fecha de convocatoria, AAAA-MM-DD. */
  publicada_en: string | null;
  /** Presentación de ofertas leída de la ficha, AAAA-MM-DD con o sin hora, si se conoce. */
  presentacion: string | null;
}

const dias = (desde: string, hasta: string) =>
  Math.round((Date.parse(`${hasta.slice(0, 10)}T00:00:00Z`) - Date.parse(`${desde.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

/**
 * Qué se sabe de si la convocatoria sigue abierta, de la prueba más fuerte a la más débil.
 *
 * Una señal publicada de cierre es un hecho. La fecha de presentación de la ficha también: si ya
 * pasó, se cerró; si no, sigue abierta aunque la convocatoria tenga más de 90 días, que es
 * justamente el caso que el prompt pide rescatar. Sin ninguna de las dos, sólo queda la edad, que
 * es una estimación y por eso nunca da «Cerrada».
 */
export function vigenciaDe(d: DatosVigencia, hoy: string): { vigencia: Vigencia; razon: string } {
  if (d.senal) return { vigencia: 'CERRADA', razon: `Publicada la señal de cierre: ${NOMBRE_SENAL[d.senal]}.` };
  if (d.presentacion) {
    const p = d.presentacion.slice(0, 10);
    return p < hoy.slice(0, 10)
      ? { vigencia: 'CERRADA', razon: `La presentación de ofertas fue el ${p}.` }
      : { vigencia: 'VIGENTE_PROBABLE', razon: `La presentación de ofertas es el ${p}.` };
  }
  if (!d.publicada_en) return { vigencia: 'POR_CONFIRMAR', razon: 'Sin fecha de convocatoria ni señal de cierre.' };
  const n = dias(d.publicada_en, hoy);
  return n > DIAS_POR_CONFIRMAR
    ? { vigencia: 'POR_CONFIRMAR', razon: `Convocada hace ${n} días, sin señal de cierre ni fecha de presentación.` }
    : { vigencia: 'VIGENTE_PROBABLE', razon: `Convocada hace ${n} días, sin señal de cierre.` };
}

// ---------------------------------------------------------------------------------------------
// Todo junto
// ---------------------------------------------------------------------------------------------

export interface Entrada extends DatosVigencia {
  /** Departamento de quien convoca, tal como viene del registro OCDS (`oportunidades.region`). */
  departamento: string | null;
  entidad: string | null;
  objeto: string | null;
  /** Categoría OCDS: works, services, goods. */
  categoria: string | null;
  monto: number | null;
}

export interface Clasificacion {
  tramo: Tramo;
  rol: Rol;
  sector: string | null;
  vigencia: Vigencia;
  lugar: LugarDeLaObra;
  razones: { tramo: string; vigencia: string };
}

const soles = (n: number) => `S/ ${n.toLocaleString('es-PE')}`;

function razonDeTramo(tramo: Tramo, lugar: LugarDeLaObra): string {
  const donde =
    lugar.origen === 'OBJETO' ? ` (obra en ${lugar.departamento}, según el objeto; la sede de la entidad está en Lima)` : '';
  switch (tramo) {
    case 'SIN_MONTO':
      return 'La convocatoria no publica el monto: la cuantía está en las bases.';
    case 'SIN_UBICACION':
      return lugar.nacional
        ? `Entidad nacional con sede en Lima y el objeto no dice dónde es la obra; con monto hasta ${soles(CORTE_PRINCIPAL)}, el tramo depende de si es en Lima.`
        : `No se sabe el departamento; con monto hasta ${soles(CORTE_PRINCIPAL)}, el tramo depende de si es en Lima.`;
    case 'PRINCIPAL':
      return sinPisoDeMonto(lugar.departamento)
        ? 'Lima Metropolitana o región Lima: entra con cualquier monto.'
        : `Por encima de ${soles(CORTE_PRINCIPAL)}${donde}.`;
    case 'COMPLEMENTARIO':
      return `Fuera de Lima, entre ${soles(CORTE_COMPLEMENTARIO)} y ${soles(CORTE_PRINCIPAL)}${donde}.`;
    case 'FUERA_DE_SEGUIMIENTO':
      return `Fuera de Lima y hasta ${soles(CORTE_COMPLEMENTARIO)}${donde}: fuera del seguimiento comercial ordinario.`;
  }
}

/** Una fila de `oportunidades`, con los nombres de sus columnas. */
export interface FilaClasificable {
  region: string | null;
  entidad: string | null;
  objeto: string | null;
  categoria: string | null;
  valor_referencial: number | null;
  publicada_en: string | null;
  presentacion: string | null;
  senal_cierre?: string | null;
}

export function clasificarFila(f: FilaClasificable, hoy: string): Clasificacion {
  return clasificar(
    {
      departamento: f.region,
      entidad: f.entidad,
      objeto: f.objeto,
      categoria: f.categoria,
      monto: f.valor_referencial,
      senal: (f.senal_cierre as SenalDeCierre | null | undefined) ?? null,
      publicada_en: f.publicada_en,
      presentacion: f.presentacion,
    },
    hoy,
  );
}

export function clasificar(e: Entrada, hoy: string): Clasificacion {
  const lugar = lugarDeLaObra(e.departamento, e.entidad, e.objeto);
  const tramo = tramoDe({ departamento: lugar.departamento, monto: e.monto });
  const { vigencia, razon } = vigenciaDe(e, hoy);
  return {
    tramo,
    rol: rolDe(e.objeto, e.categoria),
    sector: sectorDe(e.objeto, e.entidad),
    vigencia,
    lugar,
    razones: { tramo: razonDeTramo(tramo, lugar), vigencia: razon },
  };
}
