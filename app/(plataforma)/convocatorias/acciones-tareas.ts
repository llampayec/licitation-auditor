'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { ahoraISO } from '@/core/cartera/db/repo';
import {
  agregarItemChecklist,
  desangrarActividad,
  marcarNoAplica,
  moverActividad,
  renombrarActividad,
  reordenarChecklist,
  sangrarActividad,
} from '@/core/postulaciones/checklist';
import { alternarActividad, obtenerPostulacion, quitarActividad } from '@/core/postulaciones/db/repo';
import { PASOS_CHECKLIST } from '@/core/postulaciones/db/schema';
import { accion, errorDeUso, SESION_VENCIDA, type Resultado } from '@/core/resultado';

/**
 * La lista de tareas de una propuesta: marcar, descartar, agregar, renombrar y acomodar.
 *
 * Cada tarea cuelga de uno de los tres pasos que la guardan (`PASOS_CHECKLIST`); por eso el
 * formulario manda el número: es dónde vive la tarea, no una etapa que se muestre.
 */

const base = z.object({
  postulacion: z.string().regex(/^POS-\d{4,}$/),
  numero: z.coerce
    .number()
    .int()
    .refine((n) => (PASOS_CHECKLIST as readonly number[]).includes(n), 'Esa parte de la lista ya no existe. Conviene recargar la página.'),
});

async function contexto(postulacionId: string) {
  const sesion = await requerirSesion();
  if (!sesion) errorDeUso(SESION_VENCIDA);
  const conexion = db();
  const post = obtenerPostulacion(conexion, postulacionId);
  if (!post) errorDeUso('La propuesta ya no existe: puede que alguien la haya eliminado. Conviene recargar la página.');
  // La lista se trabaja sólo en preparación o presentada, que es cuando la ficha la muestra.
  const decision = (conexion.prepare('SELECT decision FROM procesos WHERE id = ?').get(post.proceso_id) as { decision: string } | undefined)?.decision;
  if (decision !== 'PARTICIPAR' && decision !== 'PRESENTADO') errorDeUso('La lista de tareas es de las convocatorias en preparación o presentadas. Conviene recargar la página.');
  return { conexion, post, ctx: { autor: sesion.user.id, procesoId: post.proceso_id } };
}

const refrescar = () => revalidatePath('/', 'layout');

export async function cambiarActividad(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const d = base
      .extend({ id: z.coerce.number().int().positive(), accion: z.enum(['HECHA', 'PENDIENTE', 'QUITAR', 'NO_APLICA', 'APLICA']) })
      .parse(Object.fromEntries(form));
    const { conexion, post, ctx } = await contexto(d.postulacion);
    // La tarea debe ser de esta propuesta: el formulario podría venir de otra pestaña.
    const ok = conexion
      .prepare('SELECT 1 FROM actividades a JOIN pasos_postulacion pp ON pp.id = a.paso_id WHERE a.id = ? AND pp.postulacion_id = ?')
      .get(d.id, post.id);
    if (!ok) errorDeUso('Esa tarea es de otra propuesta. Conviene recargar la página.');
    if (d.accion === 'QUITAR') quitarActividad(conexion, d.id);
    else if (d.accion === 'NO_APLICA' || d.accion === 'APLICA') marcarNoAplica(conexion, d.id, d.accion === 'NO_APLICA' ? ahoraISO() : null);
    else alternarActividad(conexion, d.id, d.accion === 'HECHA', ahoraISO(), ctx);
    refrescar();
  });
}

/**
 * Acomodar la lista de tareas de una propuesta: renombrar, mover entre hermanos, sangrar y desangrar.
 *
 * Todo en una sola acción porque son la misma operación desde el punto de vista de quien la usa
 * —acomodar la lista— y separarlas en cinco rutas solo agrega formularios sin agregar claridad.
 */
export async function acomodarActividad(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const d = base
      .extend({ id: z.coerce.number().int().positive(), que: z.enum(['RENOMBRAR', 'ARRIBA', 'ABAJO', 'SANGRAR', 'DESANGRAR']), nombre: z.string().trim().max(200).optional() })
      .parse(Object.fromEntries(form));
    const { conexion: bd, post } = await contexto(d.postulacion);
    const propia = bd
      .prepare('SELECT 1 FROM actividades a JOIN pasos_postulacion pp ON pp.id = a.paso_id WHERE a.id = ? AND pp.postulacion_id = ?')
      .get(d.id, post.id);
    if (!propia) errorDeUso('Esa tarea es de otra propuesta. Conviene recargar la página.');
    if (d.que === 'RENOMBRAR') {
      if (!d.nombre) errorDeUso('Falta el nombre de la tarea.');
      renombrarActividad(bd, d.id, d.nombre);
    } else if (d.que === 'ARRIBA' || d.que === 'ABAJO') {
      moverActividad(bd, d.id, d.que);
    } else if (d.que === 'SANGRAR') {
      if (!sangrarActividad(bd, d.id)) errorDeUso('No se puede: la lista tiene dos niveles y esta tarea ya está en el segundo, o es un título con tareas debajo.');
    } else if (!desangrarActividad(bd, d.id)) {
      errorDeUso('Esta tarea ya está en el primer nivel.');
    }
    refrescar();
  });
}

/** Guarda el orden de una parte de la lista después de arrastrar. */
export async function reordenarPasoChecklist(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const d = base.extend({ orden: z.string().min(2) }).parse(Object.fromEntries(form));
    const lista = z
      .array(z.object({ id: z.number().int().positive(), padre: z.number().int().positive().nullable() }))
      .min(1)
      .parse(JSON.parse(d.orden));
    const { conexion: bd, post } = await contexto(d.postulacion);
    const paso = bd.prepare('SELECT id FROM pasos_postulacion WHERE postulacion_id = ? AND numero = ?').get(d.postulacion, d.numero) as
      | { id: number }
      | undefined;
    if (!paso) errorDeUso('Esa parte de la lista ya no existe. Conviene recargar la página.');
    try {
      reordenarChecklist(bd, paso.id, lista);
    } catch (e) {
      errorDeUso(e instanceof Error ? e.message : 'No se pudo guardar el orden. Conviene recargar la página.');
    }
    refrescar();
  });
}

/** Agrega una tarea a la lista, suelta o colgada de un título. */
export async function nuevaTareaChecklist(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const d = base
      .extend({ nombre: z.string().trim().min(1, 'Falta el nombre de la tarea').max(200), padre: z.coerce.number().int().positive().optional() })
      .parse(Object.fromEntries(form));
    const { conexion: bd, post, ctx } = await contexto(d.postulacion);
    const paso = bd.prepare('SELECT id FROM pasos_postulacion WHERE postulacion_id = ? AND numero = ?').get(d.postulacion, d.numero) as { id: number } | undefined;
    if (!paso) errorDeUso('Esa parte de la lista ya no existe. Conviene recargar la página.');
    agregarItemChecklist(bd, paso.id, d.nombre, ahoraISO(), d.padre ?? null, ctx.autor);
    refrescar();
  });
}
