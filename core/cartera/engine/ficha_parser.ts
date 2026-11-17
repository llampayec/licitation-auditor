import type { TipoHito } from './deadlines';
import type { HitoFuente } from './diff';

export interface FilaCronogramaFicha {
  etapa: string;
  inicio?: string | null;
  fin?: string | null;
  horas?: string | null;
}

/** Error de una captura que no se puede aplicar sin riesgo (la ruta lo traduce a 422). */
export class ErrorCronogramaFicha extends Error {}

/**
 * Etapas del cronograma de la ficha del SEACE (Ley 32069 y anteriores), comprobadas sobre la ficha
 * real de CP CON-SM-5-2026-CS-GRP-1 el 05/11/2026. Se evalúan en este orden: la frase más
 * específica primero, para que «Absolución de consultas» no caiga en CONSULTAS ni
 * «Calificación y Evaluación de propuestas» en PRESENTACION.
 *   tipo = null → etapa conocida que no es un plazo del módulo (se ignora a propósito).
 */
const ETAPAS: { patron: RegExp; tipo: TipoHito | null }[] = [
  { patron: /^absolucion de (las )?consultas/, tipo: null },
  { patron: /^(calificacion|evaluacion|admision)/, tipo: null },
  { patron: /^registro de participantes/, tipo: null },
  { patron: /^(suscripcion|perfeccionamiento) del contrato/, tipo: null },
  { patron: /^consentimiento de la buena pro/, tipo: 'CONSENTIMIENTO' },
  { patron: /^(otorgamiento de la buena pro|buena pro)/, tipo: 'BUENA_PRO' },
  { patron: /^convocatoria/, tipo: 'CONVOCATORIA' },
  { patron: /^(formulacion de (las )?consultas|consultas y observaciones|recepcion de expresiones de interes)/, tipo: 'CONSULTAS' },
  { patron: /^integracion de (las )?bases/, tipo: 'INTEGRACION' },
  { patron: /^presentacion de (propuestas|ofertas|expresiones de interes)/, tipo: 'PRESENTACION' },
];

/** Minúsculas, sin tildes, sin «(Electrónica)» y sin el lugar que la ficha agrega en otra línea. */
export function limpiarEtapa(texto: string): string {
  return texto
    .split(/\n|\|/)[0]!
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\(\s*electronica\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Tipo de hito de una etapa; null si la etapa se ignora a propósito o no se reconoce. */
export function normalizarEtapaFicha(nombreEtapa: string): TipoHito | null {
  const t = limpiarEtapa(nombreEtapa);
  return ETAPAS.find((e) => e.patron.test(t))?.tipo ?? null;
}

function etapaConocida(nombreEtapa: string): boolean {
  const t = limpiarEtapa(nombreEtapa);
  return ETAPAS.some((e) => e.patron.test(t));
}

/**
 * Convierte una fecha en formato peruano dd/mm/aaaa (con hora hh:mm opcional) a ISO.
 * Ejemplo: "15/11/2026 23:59" -> { fecha: "2026-11-15", hora: "23:59" }
 */
export function parsearFechaPeru(texto?: string | null): { fecha: string | null; hora: string | null } {
  if (!texto) return { fecha: null, hora: null };
  const m = texto.trim().match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}:\d{2}))?/);
  if (!m || !m[1] || !m[2] || !m[3]) return { fecha: null, hora: null };
  return { fecha: `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, hora: m[4] ?? null };
}

export interface AnalisisCronograma {
  hitos: HitoFuente[];
  /** Etapas que no figuran en la tabla: se informan para ampliar la tabla, nunca se adivinan. */
  desconocidas: string[];
}

/**
 * Analiza las filas del cronograma de la ficha. La fecha del plazo es la fecha fin (si falta, la
 * de inicio). La hora es la de la fecha fin; si no tiene y el inicio es el mismo día, la del inicio
 * (p. ej. «Otorgamiento de la Buena Pro 16/06/2026 08:30 – 16/06/2026»).
 * Lanza ErrorCronogramaFicha si dos filas dan el mismo tipo de hito con fechas distintas.
 */
export function analizarCronogramaFicha(filas: FilaCronogramaFicha[]): AnalisisCronograma {
  const porTipo = new Map<TipoHito, HitoFuente>();
  const desconocidas: string[] = [];

  for (const fila of filas) {
    const tipo = normalizarEtapaFicha(fila.etapa);
    if (!tipo) {
      if (!etapaConocida(fila.etapa)) desconocidas.push(fila.etapa.split(/\n|\|/)[0]!.trim());
      continue;
    }
    const fin = parsearFechaPeru(fila.fin);
    const ini = parsearFechaPeru(fila.inicio);
    const fecha = fin.fecha ?? ini.fecha;
    if (!fecha) continue;
    const hora = fin.hora ?? (ini.fecha === fecha ? ini.hora : null) ?? fila.horas ?? null;

    const previo = porTipo.get(tipo);
    if (previo && (previo.fecha !== fecha || previo.hora !== hora)) {
      throw new ErrorCronogramaFicha(
        `La ficha tiene dos etapas que corresponden a ${tipo} con fechas distintas (${previo.fecha} y ${fecha}). No se guardó nada.`,
      );
    }
    porTipo.set(tipo, { tipo, fecha, hora });
  }
  return { hitos: [...porTipo.values()], desconocidas };
}

/** Compatibilidad: solo los hitos. */
export function procesarCronogramaFicha(filas: FilaCronogramaFicha[]): HitoFuente[] {
  return analizarCronogramaFicha(filas).hitos;
}
