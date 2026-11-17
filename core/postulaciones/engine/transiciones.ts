import type { DB } from '@/lib/db';
import { obtenerProceso } from '@/core/cartera/db/repo';
import {
  actualizarPostulacion,
  catalogoPasos,
  crearPostulacion,
  iniciarPaso,
  noAplicaPaso,
  pasosDe,
  postulacionDe,
  reabrirPaso,
  terminarPaso,
  type ContextoPaso,
} from '../db/repo';
import {
  PASOS_PREPARACION,
  PASO_BUSQUEDA,
  PASO_CALIDAD,
  PASO_CONTRATO,
  PASO_DECISION,
  PASO_SEGUIMIENTO,
  type CondicionPaso,
  type Postulacion,
  type SituacionPostulacion,
} from '../db/schema';

/**
 * Mantiene la postulación de un proceso al día con lo que dice la cartera (decisión 35).
 *
 * Reglas que no se rompen:
 *  - Una transición automática nunca pisa una marca ya hecha: `iniciarPaso` y `terminarPaso`
 *    no tocan un paso que ya tiene esa fecha.
 *  - Deshacer una decisión no borra nada: los pasos vuelven a PENDIENTE y el historial queda.
 *  - El paso 6 (control de calidad y envío) se abre cuando terminan la técnica y la económica.
 */

export interface OpcionesSync {
  autor?: string;
  ejecucionId?: string | null;
  ahora?: string;
}

/** Pasos que aplican según la situación de la postulación. */
function aplica(condicion: CondicionPaso, p: Postulacion): boolean | null {
  switch (condicion) {
    case 'SIEMPRE':
      return true;
    case 'POSTULA':
      return p.situacion === 'NO_POSTULADA' ? false : p.situacion !== 'EVALUANDO' ? true : null;
    case 'PRESENTADA':
      return ['PRESENTADA', 'GANADA', 'NO_GANADA', 'CERRADA'].includes(p.situacion) ? true : p.situacion === 'NO_POSTULADA' ? false : null;
    case 'GANADA':
      return p.situacion === 'GANADA' ? true : ['NO_GANADA', 'NO_POSTULADA'].includes(p.situacion) ? false : null;
    case 'GANADA_A':
      return p.situacion === 'GANADA' ? (p.modalidad === 'A' ? true : p.modalidad === 'B' ? false : null) : ['NO_GANADA', 'NO_POSTULADA'].includes(p.situacion) ? false : null;
    case 'GANADA_B':
      return p.situacion === 'GANADA' ? (p.modalidad === 'B' ? true : p.modalidad === 'A' ? false : null) : ['NO_GANADA', 'NO_POSTULADA'].includes(p.situacion) ? false : null;
  }
}

function situacionPorDecision(decision: string, actual: SituacionPostulacion): SituacionPostulacion {
  if (decision === 'DESCARTADO') return 'NO_POSTULADA';
  if (decision === 'PRESENTADO') return ['GANADA', 'NO_GANADA', 'CERRADA'].includes(actual) ? actual : 'PRESENTADA';
  if (decision === 'PARTICIPAR') return ['EVALUANDO', 'NO_POSTULADA'].includes(actual) ? 'EN_PREPARACION' : actual;
  // POR_REVISAR o EVALUANDO
  return ['EVALUANDO', 'NO_POSTULADA'].includes(actual) ? 'EVALUANDO' : actual;
}

export function sincronizarPostulacion(db: DB, procesoId: string, opciones: OpcionesSync = {}): Postulacion | undefined {
  const proceso = obtenerProceso(db, procesoId);
  if (!proceso) return undefined;
  const ahora = opciones.ahora ?? new Date().toISOString();
  const ctx: ContextoPaso = { autor: opciones.autor ?? 'sistema', procesoId, ejecucionId: opciones.ejecucionId ?? null };

  let post = postulacionDe(db, procesoId);
  if (!post) {
    post = crearPostulacion(db, procesoId);
    // Paso 1: la búsqueda. Para un proceso registrado a mano empieza y termina en su alta.
    terminarPaso(db, post.id, PASO_BUSQUEDA, proceso.creado_en, 'SISTEMA', ctx);
    iniciarPaso(db, post.id, PASO_DECISION, proceso.creado_en, 'SISTEMA', ctx);
  }

  const situacion = situacionPorDecision(proceso.decision, post.situacion);
  if (situacion !== post.situacion) actualizarPostulacion(db, post.id, { situacion });
  post = { ...post, situacion };

  // Paso 2: la decisión se cierra cuando deja de estar en evaluación.
  if (situacion !== 'EVALUANDO') {
    const cerro = terminarPaso(db, post.id, PASO_DECISION, ahora, 'SISTEMA', ctx);
    if (cerro && !post.decidida_en) {
      const fin = pasosDe(db, post.id).find((p) => p.numero === PASO_DECISION)?.fin ?? ahora;
      actualizarPostulacion(db, post.id, { decidida_en: fin });
      post = { ...post, decidida_en: fin };
    }
  }

  // Pasos 3, 4 y 5: se abren al decidir postular.
  if (['EN_PREPARACION', 'PRESENTADA', 'GANADA', 'NO_GANADA', 'CERRADA'].includes(situacion)) {
    const desde = post.decidida_en ?? ahora;
    for (const n of PASOS_PREPARACION) iniciarPaso(db, post.id, n, desde, 'SISTEMA', ctx);
  }

  // Paso 6: lo abre el fin de la técnica y la económica; lo cierra el envío (decisión «Presentado»).
  const pasos = pasosDe(db, post.id);
  const tecnica = pasos.find((p) => p.numero === 4);
  const economica = pasos.find((p) => p.numero === 5);
  if (tecnica?.fin && economica?.fin) {
    const desde = tecnica.fin > economica.fin ? tecnica.fin : economica.fin;
    iniciarPaso(db, post.id, PASO_CALIDAD, desde, 'SISTEMA', ctx);
  }
  if (['PRESENTADA', 'GANADA', 'NO_GANADA', 'CERRADA'].includes(situacion)) {
    for (const n of PASOS_PREPARACION) terminarPaso(db, post.id, n, ahora, 'SISTEMA', ctx);
    terminarPaso(db, post.id, PASO_CALIDAD, ahora, 'SISTEMA', ctx);
    iniciarPaso(db, post.id, PASO_SEGUIMIENTO, ahora, 'SISTEMA', ctx);
  }

  // Resultado de la buena pro: cierra el seguimiento y abre (o descarta) lo que viene después.
  if (situacion === 'GANADA') {
    terminarPaso(db, post.id, PASO_SEGUIMIENTO, post.resultado ? ahora : ahora, 'SISTEMA', ctx);
    iniciarPaso(db, post.id, PASO_CONTRATO, ahora, 'SISTEMA', ctx);
  }
  if (situacion === 'NO_GANADA') {
    terminarPaso(db, post.id, PASO_SEGUIMIENTO, ahora, 'SISTEMA', ctx);
  }

  // Pasos que no aplican según la situación, y los que vuelven a aplicar si se deshace una decisión.
  const final = postulacionDe(db, procesoId)!;
  for (const c of catalogoPasos(db)) {
    const estado = aplica(c.condicion, final);
    if (estado === false) noAplicaPaso(db, final.id, c.numero, ctx);
    else if (estado === true || estado === null) reabrirPaso(db, final.id, c.numero, ctx);
  }
  return postulacionDe(db, procesoId);
}
