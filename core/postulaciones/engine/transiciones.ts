import type { DB } from '@/lib/db';
import { obtenerProceso } from '@/core/cartera/db/repo';
import { aplicarChecklist } from '@/core/postulaciones/checklist';
import { crearPostulacion, paso, postulacionDe } from '../db/repo';
import { PASOS_CHECKLIST, type Postulacion } from '../db/schema';

/**
 * La propuesta de una convocatoria: existe sólo si GBO la prepara o ya la presentó.
 *
 * Hasta el 2026-12-06 esto movía doce pasos (búsqueda, decisión, técnica, económica, calidad,
 * seguimiento, contrato…) y una «situación» paralela a la decisión. Ninguna marca de paso de la base
 * la había puesto una persona, y la corrida diaria abría una postulación con sus doce pasos para
 * cada convocatoria «Por evaluar». Willy dejó sólo la lista de tareas de la propuesta.
 *
 * Los pasos siguen en la base como el lugar donde cuelga cada tarea (`actividades.paso_id`), pero
 * ya no tienen estado que mostrar: con «Preparar propuesta» entra la lista completa de una vez.
 */

export interface OpcionesSync {
  autor?: string;
  ejecucionId?: string | null;
  ahora?: string;
}

const CON_PROPUESTA = new Set(['PARTICIPAR', 'PRESENTADO']);

export function sincronizarPostulacion(db: DB, procesoId: string, opciones: OpcionesSync = {}): Postulacion | undefined {
  const proceso = obtenerProceso(db, procesoId);
  if (!proceso) return undefined;
  const existente = postulacionDe(db, procesoId);
  // Por evaluar o descartada, no hay propuesta que preparar. Una que ya existe no se borra: si la
  // convocatoria vuelve a prepararse, su lista sigue donde quedó.
  if (!CON_PROPUESTA.has(proceso.decision)) return existente;
  const post = existente ?? crearPostulacion(db, procesoId);
  cargarLista(db, post.id, opciones.ahora ?? new Date().toISOString());
  return post;
}

/**
 * La lista de tareas estándar. Cada grupo se carga una sola vez: cuando nace, o cuando a una
 * propuesta vieja le falta (nadie «abrió el paso 6» y quedó sin la parte del envío). Un grupo que
 * ya tiene tareas no se toca: si el estándar cambia después, no aparecen tareas nuevas en propuestas
 * ya presentadas.
 */
export function cargarLista(db: DB, postulacionId: string, cuando: string): void {
  for (const n of PASOS_CHECKLIST) {
    let p = paso(db, postulacionId, n);
    if (!p) {
      db.prepare('INSERT INTO pasos_postulacion (postulacion_id, numero) VALUES (?, ?)').run(postulacionId, n);
      p = paso(db, postulacionId, n)!;
    }
    const tiene = db.prepare('SELECT 1 FROM actividades WHERE paso_id = ? AND catalogo_id IS NOT NULL LIMIT 1').get(p.id);
    if (!tiene) aplicarChecklist(db, p.id, n, cuando, null);
  }
}
