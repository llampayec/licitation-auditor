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
  sangrarActividad, reordenarChecklist,
} from '@/core/postulaciones/checklist';
import {
  agregarActividad,
  cambiarFechaLimite,
  alternarActividad,
  quitarActividad,
  asignarResponsable,
  corregirFecha,
  desmarcarPunto,
  iniciarPaso,
  marcarPunto,
  obtenerPostulacion,
  terminarPaso,
  actualizarPostulacion,
} from '@/core/postulaciones/db/repo';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { accion, errorDeUso, SESION_VENCIDA, type Resultado } from '@/core/resultado';

const base = z.object({ postulacion: z.string().regex(/^POS-\d{4,}$/), numero: z.coerce.number().int().min(1).max(12) });

async function contexto(postulacionId: string) {
  const sesion = await requerirSesion();
  if (!sesion) errorDeUso(SESION_VENCIDA);
  const conexion = db();
  const post = obtenerPostulacion(conexion, postulacionId);
  if (!post) errorDeUso('La postulación ya no existe: puede que alguien la haya eliminado. Recargue la página.');
  return { conexion, post, ctx: { autor: sesion.user.id, procesoId: post.proceso_id } };
}

function refrescar(procesoId: string) {
  revalidatePath('/');
  revalidatePath('/postulaciones', 'layout');
  revalidatePath('/cartera', 'layout');
  void procesoId;
}

/** Inicia o termina un paso con un clic. La fecha y la persona las pone el sistema (R2.2). */
export async function moverPaso(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const d = base.extend({ accion: z.enum(['INICIAR', 'TERMINAR']) }).parse(Object.fromEntries(form));
    const { conexion, post, ctx } = await contexto(d.postulacion);
    const ahora = ahoraISO();
    if (d.accion === 'INICIAR') iniciarPaso(conexion, post.id, d.numero, ahora, 'EQUIPO', ctx);
    else terminarPaso(conexion, post.id, d.numero, ahora, 'EQUIPO', ctx);
    sincronizarPostulacion(conexion, post.proceso_id, { autor: ctx.autor, ahora });
    refrescar(post.proceso_id);
  });
}

/** Corrige una fecha registrada tarde o mal. Exige motivo y deja el valor anterior en el historial (R2.4). */
export async function corregirPaso(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const d = base
      .extend({
        parte: z.enum(['inicio', 'fin']),
        fecha: z.string().max(16),
        motivo: z.string().min(3).max(300),
      })
      .parse(Object.fromEntries(form));
    const { conexion, post, ctx } = await contexto(d.postulacion);
    // La pantalla envía fecha y hora locales de Lima (UTC-5).
    const iso = d.fecha ? new Date(`${d.fecha}:00-05:00`).toISOString() : null;
    corregirFecha(conexion, post.id, d.numero, d.parte, iso, d.motivo, ctx);
    sincronizarPostulacion(conexion, post.proceso_id, { autor: ctx.autor });
    refrescar(post.proceso_id);
  });
}

export async function cambiarResponsable(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const d = base.extend({ responsable: z.string().max(64) }).parse(Object.fromEntries(form));
    const { conexion, post, ctx } = await contexto(d.postulacion);
    asignarResponsable(conexion, post.id, d.numero, d.responsable || null, ctx);
    refrescar(post.proceso_id);
  });
}

export async function cambiarPunto(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const d = base
      .extend({ orden: z.coerce.number().int().min(1).max(10), marcar: z.enum(['si', 'no']), nombre: z.string().max(120).optional() })
      .parse(Object.fromEntries(form));
    const { conexion, post, ctx } = await contexto(d.postulacion);
    if (d.marcar === 'si') marcarPunto(conexion, post.id, d.numero, d.orden, ahoraISO(), ctx, d.nombre);
    else desmarcarPunto(conexion, post.id, d.numero, d.orden, ctx);
    refrescar(post.proceso_id);
  });
}

export async function nuevaActividad(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const d = base
      .extend({ nombre: z.string().trim().min(1).max(160), fecha_limite: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Falta la fecha límite') })
      .parse(Object.fromEntries(form));
    const { conexion, post, ctx } = await contexto(d.postulacion);
    agregarActividad(conexion, post.id, d.numero, d.nombre, d.fecha_limite, ahoraISO(), ctx);
    refrescar(post.proceso_id);
  });
}

export async function cambiarLimiteActividad(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const d = base
      .extend({ id: z.coerce.number().int().positive(), fecha_limite: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Falta la fecha límite') })
      .parse(Object.fromEntries(form));
    const { conexion, post, ctx } = await contexto(d.postulacion);
    const ok = conexion
      .prepare('SELECT 1 FROM actividades a JOIN pasos_postulacion pp ON pp.id = a.paso_id WHERE a.id = ? AND pp.postulacion_id = ?')
      .get(d.id, post.id);
    if (!ok) errorDeUso('Esa tarea es de otra postulación. Recargue la página.');
    cambiarFechaLimite(conexion, d.id, d.fecha_limite, ctx);
    refrescar(post.proceso_id);
  });
}

export async function cambiarActividad(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const d = base
      .extend({ id: z.coerce.number().int().positive(), accion: z.enum(['HECHA', 'PENDIENTE', 'QUITAR', 'NO_APLICA', 'APLICA']) })
      .parse(Object.fromEntries(form));
    const { conexion, post, ctx } = await contexto(d.postulacion);
    // La actividad debe pertenecer a esta postulación.
    const ok = conexion
      .prepare('SELECT 1 FROM actividades a JOIN pasos_postulacion pp ON pp.id = a.paso_id WHERE a.id = ? AND pp.postulacion_id = ?')
      .get(d.id, post.id);
    if (!ok) errorDeUso('Esa tarea es de otra postulación. Recargue la página.');
    if (d.accion === 'QUITAR') quitarActividad(conexion, d.id);
    else if (d.accion === 'NO_APLICA' || d.accion === 'APLICA') marcarNoAplica(conexion, d.id, d.accion === 'NO_APLICA' ? ahoraISO() : null);
    else alternarActividad(conexion, d.id, d.accion === 'HECHA', ahoraISO(), ctx);
    refrescar(post.proceso_id);
  });
}

/** Datos de la postulación que no vienen de la cartera: cliente postor, modalidad y resultado. */
export async function guardarPostulacion(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const d = z
      .object({
        postulacion: z.string().regex(/^POS-\d{4,}$/),
        cliente_postor: z.string().max(120).transform((v) => v.trim() || null),
        modalidad: z.enum(['', 'A', 'B']).transform((v) => (v === '' ? null : v)),
        resultado: z
          .enum(['', 'GANO', 'NO_GANO', 'DESCALIFICADO_ERROR_FORMAL', 'DESIERTO', 'NULO'])
          .transform((v) => (v === '' ? null : v)),
        resultado_nota: z.string().max(500).transform((v) => v.trim() || null),
        monto_adjudicado: z.string().max(20).transform((v) => (v.trim() ? Number(v) : null)),
      })
      .parse(Object.fromEntries(form));
    const { conexion, post, ctx } = await contexto(d.postulacion);
    const situacion = d.resultado === 'GANO' ? ('GANADA' as const) : d.resultado ? ('NO_GANADA' as const) : undefined;
    actualizarPostulacion(conexion, post.id, {
      cliente_postor: d.cliente_postor,
      modalidad: d.modalidad,
      resultado: d.resultado,
      resultado_nota: d.resultado_nota,
      monto_adjudicado: Number.isFinite(d.monto_adjudicado) ? d.monto_adjudicado : null,
      resultado_fuente: d.resultado ? 'MANUAL' : null,
      ...(situacion ? { situacion } : {}),
    });
    sincronizarPostulacion(conexion, post.proceso_id, { autor: ctx.autor });
    refrescar(post.proceso_id);
  });
}

/**
 * Editar el checklist de una convocatoria: renombrar, mover entre hermanos, sangrar y desangrar.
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
    if (!propia) errorDeUso('Esa tarea es de otra postulación. Recargue la página.');
    if (d.que === 'RENOMBRAR') {
      if (!d.nombre) errorDeUso('Escriba el nombre de la tarea.');
      renombrarActividad(bd, d.id, d.nombre);
    } else if (d.que === 'ARRIBA' || d.que === 'ABAJO') {
      moverActividad(bd, d.id, d.que);
    } else if (d.que === 'SANGRAR') {
      if (!sangrarActividad(bd, d.id)) errorDeUso('No se puede: el checklist tiene dos niveles y esta tarea ya está en el segundo, o es un título con tareas debajo.');
    } else if (!desangrarActividad(bd, d.id)) {
      errorDeUso('Esta tarea ya está en el primer nivel.');
    }
    refrescar(post.proceso_id);
  });
}

/** Guarda el orden completo del checklist de un paso después de arrastrar. */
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
    if (!paso) errorDeUso('Ese paso ya no existe. Recargue la página.');
    try {
      reordenarChecklist(bd, paso.id, lista);
    } catch (e) {
      errorDeUso(e instanceof Error ? e.message : 'No se pudo guardar el orden. Recargue la página.');
    }
    refrescar(post.proceso_id);
  });
}

/** Agrega una tarea al checklist, suelta o colgada de un título. */
export async function nuevaTareaChecklist(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const d = base
      .extend({ nombre: z.string().trim().min(1, 'Escriba la tarea').max(200), padre: z.coerce.number().int().positive().optional() })
      .parse(Object.fromEntries(form));
    const { conexion: bd, post, ctx } = await contexto(d.postulacion);
    const paso = bd.prepare('SELECT id FROM pasos_postulacion WHERE postulacion_id = ? AND numero = ?').get(d.postulacion, d.numero) as { id: number } | undefined;
    if (!paso) errorDeUso('Ese paso ya no existe. Recargue la página.');
    agregarItemChecklist(bd, paso.id, d.nombre, ahoraISO(), d.padre ?? null, ctx.autor);
    refrescar(post.proceso_id);
  });
}
