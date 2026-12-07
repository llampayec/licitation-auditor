import type { DB } from '@/lib/db';
import { comprobacionesDe, historialDe, type MarcaHistorica } from './comprobaciones';
import { oficialDe, type FuenteOficial } from './oficial';
import { loQueDiceElPapel } from './papel';
import { sello } from './lecturaIA';
import { ACREDITAN } from './verificacion';

/**
 * Cada certificado frente al registro oficial de su obra.
 *
 * Lo que el Tribunal corrobora es que el certificado corresponda a la realidad, y la realidad de
 * una obra pública está en el registro oficial: su nombre, su tramo, su entidad, su contratista y
 * su plazo. Aquí se pone cada certificado al lado de ese registro y se dice en qué estado está.
 *
 * El estado vive en la base y no en una pantalla: el mismo certificado se ve desde el perfil de la
 * persona y desde la propuesta en la que se presentó, y lo que se confirma en un lado se ve en el
 * otro. Tres piezas lo componen:
 *
 * - lo que dice el papel, leído del certificado con su página (`papel.ts`);
 * - el registro que se propone como su obra y la sugerencia de revisión (`rep_contraste`);
 * - la decisión de la persona, con su nombre y el día (la marca del registro oficial y los datos
 *   oficiales pegados a la obra).
 *
 * Que el nombre se parezca no basta. La mayoría de las propuestas automáticas acertaban la
 * carretera y erraban el tramo o el contrato; eso solo se ve con los dos documentos al lado.
 */

export type Resultado = 'CORRESPONDE' | 'OBSERVACION' | 'OTRA_OBRA';
export type Decision = Resultado;
export type Estado = 'CONFIRMADO' | 'POR_CONFIRMAR' | 'SIN_REGISTRO';

export interface Periodo {
  /** Cuando el certificado declara más de un periodo, cómo los llama. */
  etapa?: string;
  desde: string;
  hasta: string;
}

export interface RegistroOficial {
  codigo: string | null;
  cui: string | null;
  nombre: string;
  entidad: string | null;
  estado: string | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  contratista: string | null;
  ubicacion: string | null;
}

/** Cómo cae el periodo del certificado frente al plazo oficial. */
export type Plazo =
  | { tipo: 'DENTRO' }
  | { tipo: 'FUERA'; antes: number; despues: number }
  | { tipo: 'SIN_PLAZO' }
  | { tipo: 'SIN_PERIODO' }
  | { tipo: 'NO_SE_COMPARA' };

/** Lo que una persona decidió sobre este certificado, con su nombre y el día. */
export interface Confirmado {
  decision: Decision;
  autor: string | null;
  fecha: string;
  nota: string | null;
}

export interface Contraste {
  experiencia_id: string;
  profesional_id: string;
  profesional: string;
  /** El certificado y la página donde se lee. Sin documento, no hay papel que contrastar. */
  documento: { id: string; fuente_id: string | null; pagina: number | null } | null;
  certificado: {
    emite: string | null;
    cargo: string | null;
    obra: string | null;
    periodos: Periodo[];
    /** Lo que se anotó al verificar el papel: periodos dobles, suspensiones, participación parcial. */
    nota: string | null;
    leido: boolean;
  };
  /** La obra tal como la declara la oferta, para ubicarla cuando el papel todavía no se leyó. */
  objeto: string | null;
  sugerencia: { candidato_id: string | null; resultado: Resultado; nota: string | null } | null;
  /** El registro confirmado si ya lo hay; si no, el propuesto. */
  oficial: RegistroOficial | null;
  plazo: Plazo;
  confirmado: Confirmado | null;
  /** Cada decisión sobre el registro oficial de esta obra, la más reciente primero. */
  historial: MarcaHistorica[];
  estado: Estado;
}

const dias = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Tolerancia de borde: un día de diferencia es cómo se escriben las fechas de un contrato. */
const BORDE = 1;

export function compararPlazo(periodos: Periodo[], o: RegistroOficial | null, resultado: Resultado | null): Plazo {
  if (resultado === 'OTRA_OBRA') return { tipo: 'NO_SE_COMPARA' };
  if (periodos.length === 0) return { tipo: 'SIN_PERIODO' };
  if (!o?.fecha_inicio || !o.fecha_fin) return { tipo: 'SIN_PLAZO' };
  const desde = periodos.map((p) => p.desde).sort()[0]!;
  const hasta = periodos.map((p) => p.hasta).sort().at(-1)!;
  const antes = Math.max(0, dias(desde, o.fecha_inicio));
  const despues = Math.max(0, dias(o.fecha_fin, hasta));
  return antes <= BORDE && despues <= BORDE ? { tipo: 'DENTRO' } : { tipo: 'FUERA', antes, despues };
}

/**
 * La decisión guardada, leída de lo que quedó en la base.
 *
 * Corresponde es marca conforme con registro; observación es marca observada con registro; otra
 * obra es marca observada sin registro, porque esa obra sigue sin contrastar hasta que aparezca el
 * suyo.
 */
export function decisionDe(db: DB, experienciaId: string): Confirmado | null {
  const marca = comprobacionesDe(db, experienciaId).find((c) => c.clave === 'REGISTRO_OFICIAL');
  if (!marca) return null;
  const conRegistro = oficialDe(db, experienciaId) !== null;
  const decision: Decision = !conRegistro ? 'OTRA_OBRA' : marca.estado === 'CONFORME' ? 'CORRESPONDE' : 'OBSERVACION';
  return { decision, autor: marca.autor, fecha: marca.fecha, nota: marca.nota };
}

type Candidato = RegistroOficial & { snip: string | null; fuente: FuenteOficial };

/** La propuesta del registro por su identificador, sea de la obra que sea: dos certificados pueden acreditar la misma obra. */
export function candidatoPorId(db: DB, id: string): Candidato | null {
  return (
    (db
      .prepare(
        `SELECT codigo, cui, snip, nombre, entidad, estado, fecha_inicio, fecha_fin, contratista, ubicacion, fuente
           FROM rep_oficial_candidatos WHERE id = ?`,
      )
      .get(id) as Candidato | undefined) ?? null
  );
}

export interface Filtro {
  profesional?: string;
  /** La oferta presentada: los certificados que van en ese expediente. */
  fuente?: string;
}

interface FilaExperiencia {
  id: string;
  objeto: string | null;
  profesional_id: string;
  nombres: string;
}

interface FilaDocumento {
  id: string;
  tipo: string;
  experiencia_id: string;
  fuente_id: string | null;
  pagina_desde: number | null;
  pagina_hasta: number | null;
  periodo_desde: string | null;
  periodo_hasta: string | null;
  periodo_origen: string | null;
  notas: string | null;
}

/** La última nota de verificación del periodo, que es la que explica lo que un solo periodo no dice. */
function notaDePeriodo(notas: string | null): string | null {
  const linea = (notas ?? '')
    .split('\n')
    .reverse()
    .find((l) => /verificado contra la p/i.test(l));
  if (!linea) return null;
  // Lo que importa es lo que agrega a las fechas: dos periodos, una suspensión, un 50 %.
  const extra = linea.replace(/^.*?\d{2}\/\d{2}\/\d{4}[.:]?\s*/, '').replace(/^\(.*\)\.?$/, '').trim();
  return extra || null;
}

export function contrastes(db: DB, filtro: Filtro): Contraste[] {
  const exp = db
    .prepare(
      `SELECT DISTINCT e.id, e.objeto, p.id AS profesional_id, p.nombres
         FROM rep_experiencias e
         JOIN rep_profesionales p ON p.id = e.profesional_id
         LEFT JOIN rep_documentos d ON d.experiencia_id = e.id
        WHERE (? IS NULL OR p.id = ?)
          AND (? IS NULL OR d.fuente_id = ?)
        ORDER BY p.nombres, e.fecha_inicio`,
    )
    .all(filtro.profesional ?? null, filtro.profesional ?? null, filtro.fuente ?? null, filtro.fuente ?? null) as FilaExperiencia[];

  const docs = db.prepare(
    `SELECT id, tipo, experiencia_id, fuente_id, pagina_desde, pagina_hasta, periodo_desde, periodo_hasta, periodo_origen, notas
       FROM rep_documentos WHERE experiencia_id = ? ORDER BY pagina_desde`,
  );
  const sugerida = db.prepare('SELECT candidato_id, sugerido, nota FROM rep_contraste WHERE experiencia_id = ?');
  const instruccion = sello();

  return exp.map((e) => {
    const suyos = (docs.all(e.id) as FilaDocumento[]).filter((d) => ACREDITAN.test(d.tipo));
    const d = suyos.find((x) => !filtro.fuente || x.fuente_id === filtro.fuente) ?? suyos[0] ?? null;
    const papel = d ? loQueDiceElPapel(db, d, instruccion, e.nombres) : null;

    const s = sugerida.get(e.id) as { candidato_id: string | null; sugerido: Resultado; nota: string | null } | undefined;
    const sugerencia = s ? { candidato_id: s.candidato_id, resultado: s.sugerido, nota: s.nota } : null;

    const confirmado = decisionDe(db, e.id);
    const guardado = oficialDe(db, e.id);
    const propuesto = sugerencia?.candidato_id ? candidatoPorId(db, sugerencia.candidato_id) : null;
    const oficial: RegistroOficial | null = guardado
      ? {
          codigo: guardado.codigo, cui: guardado.cui, nombre: guardado.nombre ?? '', entidad: guardado.entidad ?? null,
          estado: guardado.estado, fecha_inicio: guardado.fecha_inicio ?? null, fecha_fin: guardado.fecha_fin ?? null,
          contratista: guardado.contratista ?? null, ubicacion: null,
        }
      : propuesto;

    const periodos: Periodo[] = papel?.desde && papel.hasta ? [{ desde: papel.desde, hasta: papel.hasta }] : [];
    const resultado = confirmado?.decision ?? sugerencia?.resultado ?? null;
    const estado: Estado = confirmado ? 'CONFIRMADO' : oficial ? 'POR_CONFIRMAR' : 'SIN_REGISTRO';

    return {
      experiencia_id: e.id,
      profesional_id: e.profesional_id,
      profesional: e.nombres,
      documento: d ? { id: d.id, fuente_id: d.fuente_id, pagina: d.pagina_desde } : null,
      certificado: {
        emite: papel?.empleador ?? null,
        cargo: papel?.cargo ?? null,
        obra: papel?.obra ?? null,
        periodos,
        nota: d ? notaDePeriodo(d.notas) : null,
        leido: Boolean(papel?.pagina) || Boolean(papel?.desde),
      },
      objeto: e.objeto,
      sugerencia,
      oficial,
      plazo: compararPlazo(periodos, oficial, resultado),
      confirmado,
      historial: historialDe(db, e.id).filter((h) => h.clave === 'REGISTRO_OFICIAL'),
      estado,
    };
  });
}

/** Cuántos certificados están confirmados por una persona, de cuántos hay. */
export function avance(lista: Contraste[]): { confirmados: number; total: number } {
  return { confirmados: lista.filter((c) => c.estado === 'CONFIRMADO').length, total: lista.length };
}

/**
 * La tipología de una obra según su nombre, con la misma clasificación de la cartera.
 *
 * Sirve para ordenar, no para decidir: en una propuesta de carreteras, los certificados de
 * carreteras van primero y los demás quedan a mano pero plegados. Un nombre que no dice nada queda
 * sin tipología y se muestra con los demás.
 */
const TIPOLOGIAS: [string, RegExp][] = [
  ['HOSPITALES', /hospital|centro de salud|puesto de salud|establecimiento de salud|servicios de salud|capacidad resolutiva|cl[ií]nic/i],
  ['COLEGIOS', /colegio|educativ|I\.\s?E\.|instituci[oó]n educativa|pedag[oó]gic|escuela|universi|instituto|emblem[aá]tic|bicentenario/i],
  ['SANEAMIENTO', /saneamiento|agua potable|alcantarillado|desag[uü]e|PTAR/i],
  ['CARRETERA', /carretera|\bv[ií]as?\b|vial|puente|tramo|camino|pavimenta|trocha|corredor/i],
];

export function tipologiaDeObra(nombre: string | null | undefined): string | null {
  const t = nombre ?? '';
  return TIPOLOGIAS.find(([, r]) => r.test(t))?.[0] ?? null;
}

/**
 * El sector de la cartera, si los certificados se pueden ordenar por él. «Energía y otras
 * infraestructuras» no tiene un nombre de obra que lo distinga, así que se trata como sin sector:
 * todo el equipo primero, en vez de plegarlo entero en «otras tipologías».
 */
export function tipologiaComparable(sector: string | null | undefined): string | null {
  return sector && TIPOLOGIAS.some(([t]) => t === sector) ? sector : null;
}

/** Separa los certificados de una tipología de los demás, en ese orden. */
export function porTipologia(lista: Contraste[], sector: string | null | undefined): { propios: Contraste[]; otros: Contraste[] } {
  if (!tipologiaComparable(sector)) return { propios: lista, otros: [] };
  const propios: Contraste[] = [];
  const otros: Contraste[] = [];
  for (const c of lista) (tipologiaDeObra(c.certificado.obra ?? c.objeto) === sector ? propios : otros).push(c);
  return { propios, otros };
}
