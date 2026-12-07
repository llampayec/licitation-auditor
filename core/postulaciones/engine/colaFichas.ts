import type { DB } from '@/lib/db';

/**
 * Las fichas del SEACE que una persona tiene que abrir hoy (paso 4 de docs/estado.md, decidido por
 * Willy el 2026-12-05).
 *
 * La presentación de ofertas sólo está en la ficha, y la ficha sólo la puede abrir una persona: el
 * reCAPTCHA del SEACE no se automatiza. Así que la pregunta no es cómo leer todas, sino cuáles leer
 * hoy. Desde que el radar principal entra solo a la cartera (2026-12-06), la cola sale de la
 * cartera: las convocatorias del SEACE abiertas que GBO no descartó ni presentó todavía. La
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
 *
 * «Procesos sin actualizar» son sólo las fichas leídas a las que les toca volver (Willy,
 * 2026-12-07): actualizar es volver a leer algo que ya se leyó. Las nunca leídas no son atraso de
 * nadie —al 7/12 eran 305 de 306, porque el radar trae decenas por día— y van aparte.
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
  /** El proceso de la cartera (PRO-xxxx). */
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
  /** La última vez que alguien abrió su ficha con la extensión. */
  ficha_leida_en: string | null;
  urgencia: Urgencia;
  /** Días calendario hasta la presentación, si se conoce y no pasó. */
  dias: number | null;
}

export interface Cola {
  /** Todo lo que toca abrir hoy, en orden: la suma de las dos de abajo. */
  hoy: FichaPorLeer[];
  /** Procesos sin actualizar: la ficha ya se leyó y toca volver a leerla. */
  porActualizar: FichaPorLeer[];
  /** La ficha nunca se leyó. */
  nuncaLeidas: FichaPorLeer[];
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
  // La presentación pasada queda fuera: lo que importa de ésas lo dicen el cierre y el resultado.
  const filas = db
    .prepare(
      `SELECT p.id, p.nomenclatura, p.entidad, p.objeto,
              CASE p.familia WHEN 'CONSULTORIA' THEN 'CONSULTORIA' WHEN 'OBRA' THEN 'EJECUCION' ELSE NULL END AS rol,
              p.sector, p.valor_referencial, p.moneda,
              (SELECT MIN(o.publicada_en) FROM oportunidades o WHERE o.proceso_id = p.id) AS publicada_en,
              (SELECT fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'INTEGRACION') AS integracion,
              pr.fecha AS presentacion, pr.hora AS presentacion_hora,
              p.ultima_revision_ficha AS ficha_leida_en
       FROM procesos p
       LEFT JOIN hitos pr ON pr.proceso_id = p.id AND pr.tipo = 'PRESENTACION'
       WHERE p.cerrado_en IS NULL AND p.origen = 'SEACE' AND p.nomenclatura IS NOT NULL
         -- EVALUANDO es el REVISAR retirado: la migración 050 lo pasó a Por evaluar, pero una fila que
         -- quedara así se muestra como Por evaluar (estadoDe) y su ficha también hay que leerla.
         AND p.decision IN ('POR_REVISAR', 'EVALUANDO', 'PARTICIPAR')
         AND (pr.fecha IS NULL OR substr(pr.fecha, 1, 10) >= ?)`,
    )
    .all(hoy) as Omit<FichaPorLeer, 'urgencia' | 'dias'>[];

  const cola: FichaPorLeer[] = [];
  let alDia = 0;
  for (const f of filas) {
    const { urgencia, dias } = urgenciaDe(f.presentacion ? f.presentacion.slice(0, 10) : null, !!f.ficha_leida_en, hoy);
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
  return { hoy: cola, porActualizar: cola.filter((f) => f.ficha_leida_en), nuncaLeidas: cola.filter((f) => !f.ficha_leida_en), alDia };
}
