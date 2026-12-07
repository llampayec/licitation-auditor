import type { DB } from '@/lib/db';
import { procesosElevados } from '@/core/cartera/acciones_seace';
import { estadoDe } from '@/core/cartera/estado';

/**
 * Qué le falta a una convocatoria, en una frase.
 *
 * Willy lo redujo el 2026-12-06 a dos cosas: decidir una que alguien marcó REVISAR y terminar la
 * lista de tareas de una GO. Antes también pedía responsable, postor, plantel, revisar la ficha,
 * confirmar fechas y confirmar si venció; se lo pedía incluso a las cientos «Por evaluar» que nadie
 * está obligado a mirar, y el botón de varios llevaba a ninguna parte. El postor y el plantel
 * siguen a la vista en la ficha como datos; la revisión de la ficha tiene su cola propia.
 */

export type ClaveFaltante = 'DECIDIR' | 'EXPEDIENTE';

export interface Faltante {
  clave: ClaveFaltante;
  /** En infinitivo y en minúscula: «decir GO o NO GO». */
  frase: string;
  /** El texto del botón. */
  accion: string;
}

export interface Veredicto {
  proceso: string;
  faltantes: Faltante[];
  /** La frase lista para mostrar, o null cuando no le falta nada. */
  texto: string | null;
  /** Lo primero que conviene hacer, que es el botón principal de la pantalla. */
  siguiente: Faltante | null;
  /**
   * Hechos que explican el estado y no son tareas de nadie: una elevación al OECE deja el
   * cronograma en suspenso y no hay nada que hacer hasta el pronunciamiento.
   */
  advertencias: string[];
}

const dia = (f: string | null): string => (f && /^\d{4}-\d{2}-\d{2}/.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '');

/** Cuántas tareas de la lista quedan, sin contar las «si aplica» sin tocar ni las que no aplican. */
function tareasPendientes(db: DB, procesoId: string): number {
  const r = db
    .prepare(
      `SELECT COUNT(*) total, SUM(a.hecha_en IS NOT NULL) hechas, SUM(a.hecha_en IS NULL AND a.opcional = 1) opcionales
       FROM actividades a
         JOIN pasos_postulacion pp ON pp.id = a.paso_id
         JOIN postulaciones po ON po.id = pp.postulacion_id
       WHERE po.proceso_id = ? AND a.no_aplica_en IS NULL
         AND NOT EXISTS (SELECT 1 FROM actividades h WHERE h.padre_id = a.id AND h.no_aplica_en IS NULL)`,
    )
    .get(procesoId) as { total: number; hechas: number | null; opcionales: number | null };
  return Math.max(0, (r.total ?? 0) - (r.hechas ?? 0) - (r.opcionales ?? 0));
}

export function veredictoDe(db: DB, procesoId: string, hoy: string): Veredicto {
  const p = db
    .prepare(
      `SELECT p.id, p.decision, p.cerrado_en,
              (SELECT fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') presentacion
       FROM procesos p WHERE p.id = ?`,
    )
    .get(procesoId) as { id: string; decision: string; cerrado_en: string | null; presentacion: string | null } | undefined;

  const vacio: Veredicto = { proceso: procesoId, faltantes: [], texto: null, siguiente: null, advertencias: [] };
  if (!p) return vacio;
  const estado = estadoDe(p.decision, p.cerrado_en);
  if (estado === 'CERRADA' || estado === 'PRESENTADA') return vacio;

  const elev = procesosElevados(db).get(p.id);
  if (elev !== undefined) {
    const f = dia(elev);
    // Mientras no haya pronunciamiento no corre ninguna fecha: pedir tareas sería pedir trabajo
    // sobre un cronograma que no existe.
    return { ...vacio, advertencias: [`Está elevada al OECE${f ? ` desde el ${f}` : ''}: el cronograma queda en suspenso hasta el pronunciamiento.`] };
  }

  // Lo que nadie tomó no pide nada, y lo que ya venció tampoco: se cierra solo.
  const pasada = !!p.presentacion && p.presentacion.slice(0, 10) < hoy;
  const fs: Faltante[] = [];
  if (estado === 'EVALUANDO' && !pasada) fs.push({ clave: 'DECIDIR', frase: 'decir GO o NO GO', accion: 'Decidir' });
  if (estado === 'PREPARANDO') {
    const n = tareasPendientes(db, p.id);
    if (n > 0) fs.push({ clave: 'EXPEDIENTE', frase: `terminar ${n} ${n === 1 ? 'tarea de la lista' : 'tareas de la lista'}`, accion: 'Ver la lista' });
  }
  if (fs.length === 0) return vacio;
  const frase = fs.map((f) => f.frase).join(' y ');
  return { proceso: p.id, faltantes: fs, texto: `${frase.charAt(0).toUpperCase()}${frase.slice(1)}.`, siguiente: fs[0]!, advertencias: [] };
}
