import type { DB } from '@/lib/db';
import { condicionVista } from './radar';

/**
 * Las fichas del SEACE que una persona tiene que abrir hoy (paso 4 de docs/estado.md, decidido por
 * Willy el 2026-12-05).
 *
 * La presentación de ofertas sólo está en la ficha, y la ficha sólo la puede abrir una persona: el
 * reCAPTCHA del SEACE no se automatiza. Así que la pregunta no es cómo leer todas, sino cuáles leer
 * hoy. Entran las del radar principal sin decidir y sin señal publicada de cierre (radar.ts); la
 * consultoría va antes que la obra, porque es de lo que vive GBO; dentro de cada una manda la
 * urgencia del prompt, y a igual urgencia el monto mayor:
 *
 *   URGENTE      la presentación es en 3 días o menos (el prompt dice 72 horas)
 *   PROXIMO      de 4 a 7 días
 *   SIN_LEER     nunca se abrió la ficha: no se sabe cuándo presenta
 *   PLANIFICAR   más de 7 días
 *   SIN_FECHA    se leyó la ficha y no traía presentación
 *
 * Lo que nunca se leyó va antes que lo que sólo hay que planificar: puede presentar mañana.
 *
 * Una ficha leída no sale de la cola para siempre: las entidades prorrogan. Vuelve a tocar cada día
 * si es urgente, cada 3 días si es próxima y cada 7 en los demás casos. Lo que no toca hoy se cuenta
 * aparte, para que se vea que está al día y no que falta.
 */

export type Urgencia = 'URGENTE' | 'PROXIMO' | 'SIN_LEER' | 'PLANIFICAR' | 'SIN_FECHA';

export const NOMBRE_URGENCIA: Record<Urgencia, string> = {
  URGENTE: 'Urgente',
  PROXIMO: 'Próximo',
  SIN_LEER: 'Sin leer',
  PLANIFICAR: 'Planificar',
  SIN_FECHA: 'Ficha sin presentación',
};

const ORDEN: Urgencia[] = ['URGENTE', 'PROXIMO', 'SIN_LEER', 'PLANIFICAR', 'SIN_FECHA'];

/** Días que pasan antes de volver a abrir una ficha ya leída. */
const RELECTURA: Record<Exclude<Urgencia, 'SIN_LEER'>, number> = { URGENTE: 1, PROXIMO: 3, PLANIFICAR: 7, SIN_FECHA: 7 };

export interface FichaPorLeer {
  id: string;
  nomenclatura: string | null;
  entidad: string | null;
  objeto: string | null;
  rol: string | null;
  sector: string | null;
  valor_referencial: number | null;
  moneda: string | null;
  publicada_en: string | null;
  integracion: string | null;
  presentacion: string | null;
  presentacion_hora: string | null;
  ficha_leida_en: string | null;
  urgencia: Urgencia;
  /** Días calendario hasta la presentación, si se conoce y no pasó. */
  dias: number | null;
}

export interface Cola {
  hoy: FichaPorLeer[];
  /** Leídas hace poco: no tocan hoy. */
  alDia: number;
}

const diasEntre = (desde: string, hasta: string) =>
  Math.round((Date.parse(`${hasta.slice(0, 10)}T00:00:00Z`) - Date.parse(`${desde.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

export function urgenciaDe(presentacion: string | null, fichaLeida: boolean, hoy: string): { urgencia: Urgencia; dias: number | null } {
  if (!presentacion) return { urgencia: fichaLeida ? 'SIN_FECHA' : 'SIN_LEER', dias: null };
  const dias = diasEntre(hoy, presentacion);
  if (dias <= 3) return { urgencia: 'URGENTE', dias };
  if (dias <= 7) return { urgencia: 'PROXIMO', dias };
  return { urgencia: 'PLANIFICAR', dias };
}

export function colaDeFichas(db: DB, hoy: string): Cola {
  // La vigencia ya descarta lo que tiene señal de cierre o presentación pasada; acá sólo se repite
  // la señal por si la fila no se reclasificó todavía.
  const filas = db
    .prepare(
      `SELECT id, nomenclatura, entidad, objeto, rol, sector, valor_referencial, moneda, publicada_en,
              integracion, presentacion, presentacion_hora, ficha_leida_en
       FROM oportunidades
       WHERE ${condicionVista('radar', '', { soloSeace: true })}`,
    )
    .all() as Omit<FichaPorLeer, 'urgencia' | 'dias'>[];

  const cola: FichaPorLeer[] = [];
  let alDia = 0;
  for (const f of filas) {
    const { urgencia, dias } = urgenciaDe(f.presentacion, !!f.ficha_leida_en, hoy);
    if (f.ficha_leida_en && urgencia !== 'SIN_LEER' && diasEntre(f.ficha_leida_en, hoy) < RELECTURA[urgencia]) {
      alDia++;
      continue;
    }
    cola.push({ ...f, urgencia, dias });
  }

  const rolPrimero = (r: string | null) => (r === 'CONSULTORIA' ? 0 : 1);
  cola.sort(
    (a, b) =>
      rolPrimero(a.rol) - rolPrimero(b.rol) ||
      ORDEN.indexOf(a.urgencia) - ORDEN.indexOf(b.urgencia) ||
      (a.dias ?? 999) - (b.dias ?? 999) ||
      // A igual urgencia, el monto mayor primero (decisión de Willy, 6/12: ver radar.ts). Entre
      // las sin leer pesa más que la integración: hay 218 y no se leen todas el mismo día.
      (b.valor_referencial ?? 0) - (a.valor_referencial ?? 0) ||
      (b.integracion ?? '').localeCompare(a.integracion ?? '') ||
      (a.publicada_en ?? '').localeCompare(b.publicada_en ?? ''),
  );
  return { hoy: cola, alDia };
}
