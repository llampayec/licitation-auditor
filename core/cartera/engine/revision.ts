import type { DB } from '@/lib/db';
import type { ConfigCartera } from '../db/configuracion';
import { hitosDe, obtenerProceso } from '../db/repo';
import { diasHabiles } from './deadlines';
import { marcarRevision } from './recalculo';

const NOMBRE_HITO: Record<string, string> = {
  CONSULTAS: 'consultas',
  INTEGRACION: 'integración',
  PRESENTACION: 'presentación',
  BUENA_PRO: 'buena pro',
};

/**
 * Motivo por el que un proceso debe revisarse hoy en el SEACE, o null (decisión 24).
 * Reglas, de la más urgente a la menos:
 *  1. Plazo a ≤ 1 día hábil y la ficha no se revisó hoy.
 *  2. Plazo a ≤ `dias_plazo` días hábiles y la ficha no se revisó en los últimos `vigencia_dias` días hábiles.
 *  3. Proceso del SEACE activo sin ningún plazo registrado (alta o migración sin cronograma).
 *  4. Ficha nunca revisada o revisada hace más de `periodica_dias` días hábiles.
 * Las señales de la fuente (documento o entrega nueva) las marca la ejecución diaria aparte.
 */
export function motivoRevision(db: DB, procesoId: string, hoy: string, cfg: ConfigCartera): string | null {
  const p = obtenerProceso(db, procesoId);
  if (!p || p.origen !== 'SEACE' || p.decision === 'DESCARTADO' || p.cerrado_en) return null;
  if (p.semaforo === 'GRIS') return null;

  const revisadaHace =
    p.ultima_revision_ficha === null ? Infinity : Math.max(0, diasHabiles(p.ultima_revision_ficha.slice(0, 10), hoy, cfg.feriadosSet));
  const revisadaHoy = p.ultima_revision_ficha?.slice(0, 10) === hoy;
  const dias = p.dias_habiles;
  const hito = p.proximo_hito ? NOMBRE_HITO[p.proximo_hito] ?? p.proximo_hito.toLowerCase() : null;

  // Decisión 34: el foco es postular. Un proceso cuya presentación ya pasó está en evaluación;
  // su avance (buena pro, nulidad) lo informan los datos abiertos del OECE, sin revisión de la ficha.
  const hitos = hitosDe(db, procesoId);
  const presentacion = hitos.find((h) => h.tipo === 'PRESENTACION')?.fecha ?? null;
  if (presentacion !== null && presentacion < hoy) return null;

  if (dias !== null && dias <= 1 && !revisadaHoy) {
    return dias <= 0 ? `Plazo de ${hito} vence hoy: confirmar en el SEACE` : `Plazo de ${hito} vence mañana: confirmar en el SEACE`;
  }
  if (dias !== null && dias <= cfg.revision.dias_plazo && revisadaHace > cfg.revision.vigencia_dias) {
    return `Plazo de ${hito} en ${dias} días hábiles: confirmar que no cambió`;
  }
  const conFecha = hitos.some((h) => h.tipo !== 'CONVOCATORIA' && h.fecha);
  if (!conFecha) return 'Sin cronograma registrado: tomarlo de la ficha';
  if (revisadaHace > cfg.revision.periodica_dias) {
    return p.ultima_revision_ficha ? `Ficha sin revisar hace ${revisadaHace} días hábiles` : 'Ficha nunca revisada en la plataforma';
  }
  return null;
}

/** Aplica las reglas y deja marcado el proceso (con historial AVISO) si corresponde. */
export function evaluarRevision(db: DB, procesoId: string, hoy: string, cfg: ConfigCartera, ejecucionId?: string | null): string | null {
  const motivo = motivoRevision(db, procesoId, hoy, cfg);
  if (motivo) marcarRevision(db, procesoId, motivo, ejecucionId);
  return motivo;
}
