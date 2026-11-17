import estadosConfig from '@/config/estados.json';
import type { Semaforo } from './deadlines';

export type Etapa =
  | 'CONVOCADO'
  | 'CONSULTAS_OBSERVACIONES'
  | 'INTEGRACION'
  | 'PRESENTACION'
  | 'EVALUACION'
  | 'BUENA_PRO_OTORGADA'
  | 'BUENA_PRO_CONSENTIDA'
  | 'SUSPENDIDO'
  | 'DESIERTO'
  | 'NULO'
  | 'CANCELADO';

export const ETAPAS_CERRADAS: ReadonlySet<Etapa> = new Set(['BUENA_PRO_CONSENTIDA', 'DESIERTO', 'CANCELADO']);

/** Lo que el ciclo de vida necesita saber de la fuente OCDS. */
export interface SenalesFuente {
  estados: string[]; // tender.items[].statusDetails
  documentos: { tipo: string; titulo: string; fecha: string | null }[];
  consultas_fin: string | null;
}

export interface ResultadoCicloVida {
  etapa: Etapa;
  activo: boolean;
  semaforo_forzado: Semaforo | null; // GRIS o SUSPENDIDO; null = según plazo
  requiere_revision: boolean; // NULO, retrotraído o estados mixtos
  reactivacion: boolean; // RETROTRAIDO_POR_RESOLUCION
  buscar_reconvocatoria: boolean; // DESIERTO
  estado_fuente: string | null;
}

interface ConfigEstado {
  etapa: string;
  activo: boolean;
  semaforo?: string;
  requiere_confirmacion_manual?: boolean;
  historial?: string;
  buscar_reconvocatoria_dias?: number;
}

const ESTADOS = estadosConfig.estados as Record<string, ConfigEstado>;

/** Prioridad para elegir el estado más avanzado cuando los ítems difieren. */
const PRIORIDAD = ['CONVOCADO', 'RETROTRAIDO_POR_RESOLUCION', 'SUSPENDIDO', 'NULO', 'DESIERTO', 'CANCELADO', 'CONSENTIDO', 'CONTRATADO'];

function estadoPrincipal(estados: string[]): string | null {
  const conocidos = [...new Set(estados.filter(Boolean))];
  if (conocidos.length === 0) return null;
  return conocidos.sort((a, b) => PRIORIDAD.indexOf(b) - PRIORIDAD.indexOf(a))[0] ?? null;
}

/** Etapa de un proceso activo según los documentos que la fuente ya publicó. */
export function etapaSegunDocumentos(s: SenalesFuente, hoy: string): Etapa {
  const hay = (pred: (d: SenalesFuente['documentos'][number]) => boolean) => s.documentos.some(pred);
  if (hay((d) => d.tipo === 'awardNotice')) return 'BUENA_PRO_OTORGADA';
  if (hay((d) => d.tipo === 'evaluationReports' && !/desierto/i.test(d.titulo))) return 'EVALUACION';
  if (hay((d) => /bases integradas/i.test(d.titulo))) return 'PRESENTACION';
  if (hay((d) => d.tipo === 'clarifications')) return 'INTEGRACION';
  if (s.consultas_fin && s.consultas_fin >= hoy) return 'CONSULTAS_OBSERVACIONES';
  return 'CONVOCADO';
}

export function cicloDeVida(s: SenalesFuente, hoy: string): ResultadoCicloVida {
  const estado = estadoPrincipal(s.estados);
  const mixto = new Set(s.estados).size > 1;
  const conf = estado ? ESTADOS[estado] : undefined;
  const base: ResultadoCicloVida = {
    etapa: 'CONVOCADO',
    activo: true,
    semaforo_forzado: null,
    requiere_revision: mixto,
    reactivacion: false,
    buscar_reconvocatoria: false,
    estado_fuente: estado,
  };
  if (!conf) {
    // Estado desconocido: se trata como activo y se pide revisión, nunca se cierra por omisión.
    return { ...base, etapa: etapaSegunDocumentos(s, hoy), requiere_revision: estado !== null };
  }
  const etapa = (conf.etapa === 'SEGUN_DOCUMENTOS' ? etapaSegunDocumentos(s, hoy) : conf.etapa) as Etapa;
  return {
    ...base,
    etapa,
    activo: conf.activo,
    semaforo_forzado: (conf.semaforo as Semaforo | undefined) ?? null,
    requiere_revision: mixto || Boolean(conf.requiere_confirmacion_manual),
    reactivacion: conf.historial === 'REACTIVACION',
    buscar_reconvocatoria: Boolean(conf.buscar_reconvocatoria_dias),
  };
}

/**
 * Nomenclatura de la reconvocatoria tras un desierto: el sufijo final -n pasa a -n+1.
 * 'CP CON-SM-5-2026-CS-GRP-1' → 'CP CON-SM-5-2026-CS-GRP-2'.
 */
export function nomenclaturaSiguiente(nom: string): string | null {
  const m = nom.match(/^(.*-)(\d+)\s*$/);
  return m ? `${m[1]}${Number(m[2]) + 1}` : null;
}
