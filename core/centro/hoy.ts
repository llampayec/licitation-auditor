import type { DB } from '@/lib/db';
import { diasHabiles } from '@/core/cartera/engine/deadlines';
import { procesosElevados } from '@/core/cartera/acciones_seace';
import { veredictoDe, type Veredicto } from '@/core/cartera/faltantes';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';

/**
 * Qué hacer hoy: las convocatorias que piden algo de alguien, con lo que les falta y el botón.
 *
 * El centro de control mostraba datos —monto postulado, tareas pendientes, oportunidades
 * detectadas— y dejaba que cada persona dedujera el paso. Esto hace el camino inverso: parte de lo
 * que falta en cada convocatoria y arma la lista de lo que hay para hacer, ordenada por cuándo se
 * presenta, que es lo único que no se puede mover.
 *
 * La lista se corta a propósito. Un día con dieciocho urgencias en pantalla no es un día informado,
 * es un día ilegible: se muestran las primeras y se dice cuántas quedaron.
 */

export interface TareaDeHoy {
  proceso: string;
  nomenclatura: string | null;
  titulo: string;
  entidad: string | null;
  valorReferencial: number | null;
  moneda: string | null;
  presentacion: string | null;
  /** Días hábiles hasta la presentación; negativo nunca: si ya pasó, es null. */
  faltan: number | null;
  /** Nombre de quien la lleva, o null. En la tabla se barre esta columna entera de un vistazo. */
  responsable: string | null;
  responsableId: string | null;
  vencida: boolean;
  veredicto: Veredicto;
}

interface Fila {
  id: string;
  nomenclatura: string | null;
  objeto: string | null;
  entidad: string | null;
  valor_referencial: number | null;
  moneda: string | null;
  presentacion: string | null;
  responsable_id: string | null;
  responsable: string | null;
}

/** Lo que miden los instrumentos de la cabina, siempre en el mismo lugar. */
export interface Instrumentos {
  presentanHoy: number;
  enSieteDias: number;
  sinRevisar: number;
  sinResponsable: number;
  activas: number;
}

export function queHacerHoy(
  db: DB,
  hoy: string,
  feriados: ReadonlySet<string>,
  opciones: { limite?: number } = {},
): { tareas: TareaDeHoy[]; mas: number } {
  const { limite = 12 } = opciones;
  const filas = db
    .prepare(
      `SELECT p.id, p.nomenclatura, p.objeto, p.entidad, p.valor_referencial, p.moneda, p.responsable_id,
              u.nombre responsable,
              (SELECT fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') presentacion
       FROM procesos p
         LEFT JOIN postulaciones po ON po.proceso_id = p.id
         LEFT JOIN users u ON u.id = p.responsable_id
       WHERE p.cerrado_en IS NULL
         AND COALESCE(p.decision, '') <> 'DESCARTADO'
         AND COALESCE(po.situacion, '') NOT IN ('GANADA', 'NO_GANADA', 'PRESENTADA', 'NO_POSTULADA', 'CERRADA')`,
    )
    .all() as Fila[];

  const elevados = procesosElevados(db);
  const candidatas: TareaDeHoy[] = [];
  for (const f of filas) {
    // Sin fecha de presentación no hay nada que apure: esas se trabajan desde la cartera.
    if (!f.presentacion) continue;
    const v = veredictoDe(db, f.id, hoy, elevados);
    if (v.faltantes.length === 0) continue;
    const dia = f.presentacion.slice(0, 10);
    candidatas.push({
      proceso: f.id,
      nomenclatura: f.nomenclatura,
      titulo: tituloConvocatoria(f.objeto, 110) ?? f.objeto ?? f.nomenclatura ?? f.id,
      entidad: f.entidad,
      valorReferencial: f.valor_referencial,
      moneda: f.moneda,
      presentacion: dia,
      faltan: dia >= hoy ? diasHabiles(hoy, dia, feriados) : null,
      responsable: f.responsable,
      responsableId: f.responsable_id,
      vencida: dia < hoy,
      veredicto: v,
    });
  }

  /*
   * El orden tiene dos tramos, no uno.
   *
   * Arriba lo que ya venció, que a esta altura solo puede ser una propuesta que se decidió postular
   * y nadie confirmó si se envió; entre esas, la más reciente primero, porque la de ayer todavía se
   * puede reconstruir y la de hace tres meses ya es arqueología. Abajo lo que viene, de la más
   * próxima a la más lejana. Ordenar todo por fecha ascendente, como estaba, ponía primero lo más
   * viejo del archivo: exactamente al revés de la urgencia.
   */
  candidatas.sort((a, b) => {
    if (a.vencida !== b.vencida) return a.vencida ? -1 : 1;
    const cmp = a.presentacion! < b.presentacion! ? -1 : a.presentacion! > b.presentacion! ? 1 : 0;
    return a.vencida ? -cmp : cmp;
  });
  return { tareas: candidatas.slice(0, limite), mas: Math.max(0, candidatas.length - limite) };
}

/** Las que nadie revisó hoy en el SEACE, de las que tienen presentación por delante. */
export function sinRevisarHoy(db: DB, hoy: string): { total: number; proximas: number; primera: string | null } {
  const filas = db
    .prepare(
      `SELECT p.id, p.ultima_revision_ficha r,
              (SELECT fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') presentacion
       FROM procesos p LEFT JOIN postulaciones po ON po.proceso_id = p.id
       WHERE p.cerrado_en IS NULL
         AND COALESCE(p.decision, '') <> 'DESCARTADO'
         AND COALESCE(po.situacion, '') NOT IN ('GANADA', 'NO_GANADA', 'PRESENTADA', 'NO_POSTULADA', 'CERRADA')`,
    )
    .all() as { id: string; r: string | null; presentacion: string | null }[];

  const abiertas = filas.filter((f) => f.presentacion && f.presentacion.slice(0, 10) >= hoy);
  const sinRevisar = abiertas.filter((f) => !f.r || f.r.slice(0, 10) < hoy);
  const ordenadas = [...sinRevisar].sort((a, b) => (a.presentacion! < b.presentacion! ? -1 : 1));
  return {
    total: sinRevisar.length,
    proximas: sinRevisar.filter((f) => f.presentacion!.slice(0, 10) <= sumar(hoy, 7)).length,
    primera: ordenadas[0]?.id ?? null,
  };
}

/**
 * Las primeras convocatorias que esperan que alguien abra su ficha, la más próxima arriba.
 *
 * El tablero muestra cinco y no la lista entera: revisar fichas es una rutina de a una —se abre,
 * la extensión lee, se vuelve— y lo que importa es que haya siempre una siguiente a la vista.
 */
export function porRevisar(
  db: DB,
  hoy: string,
  limite = 5,
): { proceso: string; titulo: string; nomenclatura: string | null; fecha: string; valor: number | null }[] {
  const filas = db
    .prepare(
      `SELECT p.id, p.objeto, p.nomenclatura, p.valor_referencial, p.ultima_revision_ficha r,
              (SELECT fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') presentacion
       FROM procesos p LEFT JOIN postulaciones po ON po.proceso_id = p.id
       WHERE p.cerrado_en IS NULL
         AND COALESCE(p.decision, '') <> 'DESCARTADO'
         AND COALESCE(po.situacion, '') NOT IN ('GANADA', 'NO_GANADA', 'PRESENTADA', 'NO_POSTULADA', 'CERRADA')`,
    )
    .all() as { id: string; objeto: string | null; nomenclatura: string | null; valor_referencial: number | null; r: string | null; presentacion: string | null }[];

  return filas
    .filter((f) => f.presentacion && f.presentacion.slice(0, 10) >= hoy && (!f.r || f.r.slice(0, 10) < hoy))
    .sort((a, b) => (a.presentacion! < b.presentacion! ? -1 : 1))
    .slice(0, limite)
    .map((f) => ({
      proceso: f.id,
      titulo: tituloConvocatoria(f.objeto, 90) ?? f.objeto ?? f.nomenclatura ?? f.id,
      nomenclatura: f.nomenclatura,
      fecha: f.presentacion!.slice(0, 10),
      valor: f.valor_referencial,
    }));
}

/**
 * Las presentadas cuya buena pro ya pasó y nadie anotó cómo terminaron, la más vieja arriba.
 *
 * Van con el mismo gesto que las fichas por revisar: se abre la del SEACE y la extensión lee el
 * resultado y lo registra. No hace falta que nadie lo escriba a mano.
 */
export function porAnotar(
  db: DB,
  hoy: string,
  limite = 5,
): { proceso: string; titulo: string; nomenclatura: string | null; fecha: string; valor: number | null }[] {
  const filas = db
    .prepare(
      `SELECT p.id, p.objeto, p.nomenclatura, p.valor_referencial,
              (SELECT fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'BUENA_PRO') buena_pro
       FROM postulaciones po JOIN procesos p ON p.id = po.proceso_id
       WHERE po.situacion = 'PRESENTADA' AND po.resultado IS NULL`,
    )
    .all() as { id: string; objeto: string | null; nomenclatura: string | null; valor_referencial: number | null; buena_pro: string | null }[];

  return filas
    .filter((f) => f.buena_pro && f.buena_pro.slice(0, 10) < hoy)
    .sort((a, b) => (a.buena_pro! < b.buena_pro! ? -1 : 1))
    .slice(0, limite)
    .map((f) => ({
      proceso: f.id,
      titulo: tituloConvocatoria(f.objeto, 90) ?? f.objeto ?? f.nomenclatura ?? f.id,
      nomenclatura: f.nomenclatura,
      fecha: f.buena_pro!.slice(0, 10),
      valor: f.valor_referencial,
    }));
}

const sumar = (f: string, dias: number): string => {
  const d = new Date(`${f}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

/** Los seis números de arriba, que no cambian de lugar aunque cambie todo lo de abajo. */
export function instrumentos(db: DB, hoy: string): Instrumentos {
  const filas = db
    .prepare(
      `SELECT p.id, p.responsable_id, p.ultima_revision_ficha r,
              (SELECT fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') presentacion
       FROM procesos p LEFT JOIN postulaciones po ON po.proceso_id = p.id
       WHERE p.cerrado_en IS NULL
         AND COALESCE(p.decision, '') <> 'DESCARTADO'
         AND COALESCE(po.situacion, '') NOT IN ('GANADA', 'NO_GANADA', 'PRESENTADA', 'NO_POSTULADA', 'CERRADA')`,
    )
    .all() as { id: string; responsable_id: string | null; r: string | null; presentacion: string | null }[];

  const abiertas = filas.filter((f) => f.presentacion && f.presentacion.slice(0, 10) >= hoy);
  const enSemana = sumar(hoy, 7);
  return {
    presentanHoy: abiertas.filter((f) => f.presentacion!.slice(0, 10) === hoy).length,
    enSieteDias: abiertas.filter((f) => f.presentacion!.slice(0, 10) <= enSemana).length,
    sinRevisar: abiertas.filter((f) => !f.r || f.r.slice(0, 10) < hoy).length,
    sinResponsable: abiertas.filter((f) => !f.responsable_id).length,
    activas: abiertas.length,
  };
}
