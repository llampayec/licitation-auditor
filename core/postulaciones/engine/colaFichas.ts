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
 * urgencia, y a igual urgencia la fecha más cercana y el monto mayor:
 *
 *   URGENTE      la presentación es en 3 días o menos (el prompt dice 72 horas)
 *   PROXIMO      la presentación es en 4 días o más
 *   SIN_FECHA    no se sabe cuándo presenta: primero lo nunca leído, después lo que se leyó y la
 *                ficha no traía la fecha
 *
 * Son tres y no las cinco de antes (Willy, 2026-12-07). El prompt separa PRÓXIMO (4 a 7 días) de
 * PLANIFICAR (más de 7), y la cola separaba «sin leer» de «ficha sin presentación»: en pantalla
 * eso mezclaba cuándo presenta con si alguien leyó la ficha, y «Sin leer» hacía creer que las demás
 * se habían leído. Si se leyó o no lo dice la pantalla aparte. Los 7 días siguen contando para
 * releer: una próxima a 7 días o menos vuelve cada 3, una más lejana cada 7.
 *
 * Una ficha leída no sale de la cola para siempre: las entidades prorrogan. Vuelve a tocar cada día
 * si es urgente, cada 3 días si presenta dentro de una semana y cada 7 en los demás casos. Lo que no toca hoy se cuenta
 * aparte, para que se vea que está al día y no que falta.
 */

export type Urgencia = 'URGENTE' | 'PROXIMO' | 'SIN_FECHA';

export const NOMBRE_URGENCIA: Record<Urgencia, string> = {
  URGENTE: 'Urgente',
  PROXIMO: 'Próximo',
  SIN_FECHA: 'Sin fecha',
};

const ORDEN: Urgencia[] = ['URGENTE', 'PROXIMO', 'SIN_FECHA'];

/** Días que pasan antes de volver a abrir una ficha ya leída. */
const relectura = (urgencia: Urgencia, dias: number | null) => (urgencia === 'URGENTE' ? 1 : urgencia === 'PROXIMO' && dias !== null && dias <= 7 ? 3 : 7);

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
  hoy: FichaPorLeer[];
  /** Leídas hace poco: no tocan hoy. */
  alDia: number;
}

const diasEntre = (desde: string, hasta: string) =>
  Math.round((Date.parse(`${hasta.slice(0, 10)}T00:00:00Z`) - Date.parse(`${desde.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

export function urgenciaDe(presentacion: string | null, hoy: string): { urgencia: Urgencia; dias: number | null } {
  if (!presentacion) return { urgencia: 'SIN_FECHA', dias: null };
  const dias = diasEntre(hoy, presentacion);
  return { urgencia: dias <= 3 ? 'URGENTE' : 'PROXIMO', dias };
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
    const { urgencia, dias } = urgenciaDe(f.presentacion ? f.presentacion.slice(0, 10) : null, hoy);
    // Lo nunca leído toca siempre; lo leído, cuando pasa su plazo de relectura.
    if (f.ficha_leida_en && diasEntre(f.ficha_leida_en, hoy) < relectura(urgencia, dias)) {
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
      // Sin fecha, primero lo nunca leído: la ficha leída ya dijo que no traía la fecha.
      Number(!!a.ficha_leida_en) - Number(!!b.ficha_leida_en) ||
      // A igual urgencia, el monto mayor primero (decisión de Willy, 6/12: ver radar.ts). Entre
      // las sin fecha pesa más que la integración: son cientos y no se leen todas el mismo día.
      (b.valor_referencial ?? 0) - (a.valor_referencial ?? 0) ||
      (b.integracion ?? '').localeCompare(a.integracion ?? '') ||
      (a.publicada_en ?? '').localeCompare(b.publicada_en ?? ''),
  );
  return { hoy: cola, alDia };
}
