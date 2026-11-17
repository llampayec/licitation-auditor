import { diasHabiles } from '@/core/cartera/engine/deadlines';
import type { PasoPostulacion, Postulacion } from '../db/schema';

/** Tiempo en cancha y clasificación antes/después del rediseño (R5, R6). */

const dia = (iso: string | null | undefined): string | null => (iso ? iso.slice(0, 10) : null);

/**
 * Días hábiles que un paso lleva o llevó abierto: del inicio al fin, o del inicio a hoy si sigue
 * en curso. Un paso sin inicio no tiene tiempo en cancha.
 */
export function diasEnCancha(paso: PasoPostulacion, hoy: string, feriados: ReadonlySet<string>): number | null {
  const inicio = dia(paso.inicio);
  if (!inicio) return null;
  const hasta = dia(paso.fin) ?? hoy;
  if (hasta < inicio) return 0;
  return diasHabiles(inicio, hasta, feriados);
}

/** Días hábiles entre la decisión de postular y el envío de la propuesta (fin del paso 6). */
export function tiempoTotal(
  post: Postulacion,
  pasos: PasoPostulacion[],
  hoy: string,
  feriados: ReadonlySet<string>,
): number | null {
  const desde = dia(post.decidida_en);
  if (!desde) return null;
  const envio = dia(pasos.find((p) => p.numero === 6)?.fin);
  const hasta = envio ?? hoy;
  if (hasta < desde) return 0;
  return diasHabiles(desde, hasta, feriados);
}

export interface PasoConTiempo extends PasoPostulacion {
  dias: number | null;
}

/** El paso en curso que más tiempo lleva abierto. */
export function pasoMasLento(pasos: PasoPostulacion[], hoy: string, feriados: ReadonlySet<string>): PasoConTiempo | null {
  const abiertos = pasos
    .filter((p) => p.estado === 'EN_CURSO')
    .map((p) => ({ ...p, dias: diasEnCancha(p, hoy, feriados) }))
    .sort((a, b) => (b.dias ?? -1) - (a.dias ?? -1) || a.numero - b.numero);
  return abiertos[0] ?? null;
}

/**
 * Color de un paso en curso según el margen que queda hasta la presentación de propuestas:
 * verde mientras el paso consumió menos de la mitad del margen, ámbar hasta consumirlo,
 * rojo cuando el paso ya lleva más días de los que faltan.
 */
export function tonoPaso(dias: number | null, faltan: number | null): 'VERDE' | 'AMBAR' | 'ROJO' | 'NEUTRO' {
  if (dias === null || faltan === null) return 'NEUTRO';
  if (faltan <= 0) return 'ROJO';
  if (dias >= faltan) return 'ROJO';
  if (dias >= faltan / 2) return 'AMBAR';
  return 'VERDE';
}

/** Antes o después del rediseño, según la fecha en que se decidió postular (R6.1). */
export function periodo(post: Postulacion, fechaCorte: string): 'ANTES' | 'DESPUES' | 'SIN_DECIDIR' {
  const d = dia(post.decidida_en);
  if (!d) return 'SIN_DECIDIR';
  return d < fechaCorte ? 'ANTES' : 'DESPUES';
}
