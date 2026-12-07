import type { DB } from '@/lib/db';
import { obtenerPostulacion } from '@/core/postulaciones/db/repo';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';

/**
 * Lo que queda del plan contrarreloj del Centro de control anterior.
 *
 * El plan repartía hitos internos por paso y preguntaba «¿se presentó?». Se retiró el 2026-12-06
 * con los pasos: la propuesta es una lista de tareas y, con la fecha pasada, pasa sola a Presentada. Esta función
 * se queda porque la llama la ruta del control de calidad (`app/api/qc/revisiones`), que es de otro
 * módulo y no se toca.
 */

/**
 * Cargar documentos en el control de calidad de una propuesta: antes abría su paso 6; ahora sólo
 * asegura que la propuesta tenga su lista de tareas completa, que es lo que el paso 6 traía.
 */
export function iniciarCalidadDesdeRevision(db: DB, postulacionId: string, usuario: string): void {
  const post = obtenerPostulacion(db, postulacionId);
  if (!post) return;
  sincronizarPostulacion(db, post.proceso_id, { autor: usuario });
}
