'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { actividadHecha, confirmarFechasSeace, corregirFechaSeace, deshacerCierre, fijarFechaPaso, resolverVencida, terminarDesdeCentro } from '@/core/centro/plan';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { recalcular } from '@/core/cartera/engine/recalculo';
import { actualizarPostulacion, agregarActividad, asignarResponsable, obtenerPostulacion } from '@/core/postulaciones/db/repo';
import { ahoraISO } from '@/core/cartera/db/repo';
import { marcarVisto } from '@/core/centro/novedades';
import { cerrarAlertas } from '@/core/centro/alertas';
import { postularOportunidad } from '@/core/postulaciones/engine/oportunidades';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { guardarCandidato, quitarCandidato } from '@/core/repositorio/repo';
import { asignarResponsableConvocatoria, cambiarExperienciaExigida, registrarCambioPostor } from '@/core/cartera/ficha';
import { buscarHoy } from '@/core/postulaciones/engine/diaria';
import { accion, errorDeUso, SESION_VENCIDA, type Resultado } from '@/core/resultado';

/** Acciones de un toque del Centro de control. Cada una refresca el inicio y las vistas de convocatorias. */

async function usuario() {
  const s = await requerirSesion();
  if (!s) errorDeUso(SESION_VENCIDA);
  return s.user.id;
}

function refrescar() {
  revalidatePath('/');
  revalidatePath('/postulaciones', 'layout');
  revalidatePath('/oportunidades', 'layout');
  revalidatePath('/cartera', 'layout');
}

const POS = z.string().regex(/^POS-\d{4,}$/);

export async function hecho(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z
      .object({ tipo: z.enum(['ACTIVIDAD', 'TERMINAR', 'ENVIAR']), postulacion: POS, paso: z.coerce.number().int().min(3).max(6), actividad: z.coerce.number().int().optional() })
      .parse(Object.fromEntries(form));
    const base = db();
    if (d.tipo === 'ACTIVIDAD') {
      if (!d.actividad) errorDeUso('No llegó cuál es la tarea. Cierre la ficha, vuelva a abrirla e inténtelo otra vez.');
      actividadHecha(base, d.actividad, true, { usuario: u });
    } else {
      terminarDesdeCentro(base, d.postulacion, d.paso, { usuario: u });
    }
    refrescar();
  });
}

export async function deshacer(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z
      .object({ tipo: z.enum(['ACTIVIDAD', 'PASO', 'ENVIO']), postulacion: POS, paso: z.coerce.number().int().min(3).max(6), actividad: z.coerce.number().int().optional() })
      .parse(Object.fromEntries(form));
    const base = db();
    if (d.tipo === 'ACTIVIDAD') {
      if (!d.actividad) errorDeUso('No llegó cuál es la tarea. Cierre la ficha, vuelva a abrirla e inténtelo otra vez.');
      actividadHecha(base, d.actividad, false, { usuario: u });
    } else {
      deshacerCierre(base, d.postulacion, d.paso, hoyLima(), { usuario: u });
    }
    refrescar();
  });
}

/** Añade una tarea a un paso, con fecha límite (por defecto, la del plan). */
export async function nuevaTarea(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z
      .object({
        postulacion: POS,
        paso: z.coerce.number().int().min(3).max(6),
        nombre: z.string().trim().min(2, 'Escriba la tarea').max(160),
        fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Falta la fecha límite'),
      })
      .parse(Object.fromEntries(form));
    const base = db();
    const post = obtenerPostulacion(base, d.postulacion);
    if (!post) errorDeUso('La propuesta ya no existe: puede que alguien la haya eliminado. Recargue la página.');
    agregarActividad(base, post.id, d.paso, d.nombre, d.fecha, ahoraISO(), { autor: u, procesoId: post.proceso_id });
    refrescar();
  });
}

/** Postular de un toque: solo cuando la búsqueda ya sugirió la línea. */
export async function postularRapido(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const id = z.string().regex(/^OPO-\d{4,}$/).parse(form.get('id'));
    postularOportunidad(db(), id, u, { linea: null });
    refrescar();
  });
}

export async function fichaConfirmada(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const id = z.string().regex(/^PRO-\d{4,}$/).parse(form.get('id'));
    const base = db();
    confirmarFechasSeace(base, id, { usuario: u });
    recalcular(base, id, hoyLima(), leerConfiguracion(base));
    refrescar();
  });
}

const FECHA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Corrige una fecha del cronograma tal como aparece en el SEACE. */
export async function fechaSeace(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z
      .object({ id: z.string().regex(/^PRO-\d{4,}$/), tipo: z.enum(['CONSULTAS', 'INTEGRACION', 'PRESENTACION', 'BUENA_PRO']), fecha: FECHA })
      .parse(Object.fromEntries(form));
    const base = db();
    corregirFechaSeace(base, d.id, d.tipo, d.fecha, { usuario: u });
    recalcular(base, d.id, hoyLima(), leerConfiguracion(base));
    refrescar();
  });
}

/** Fecha objetivo de un paso del plan, desde la tarjeta de la propuesta. */
export async function fechaPaso(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z
      .object({ postulacion: POS, paso: z.coerce.number().int().min(3).max(6), fecha: z.union([FECHA, z.literal('')]) })
      .parse(Object.fromEntries(form));
    fijarFechaPaso(db(), d.postulacion, d.paso, d.fecha || null, { usuario: u });
    refrescar();
  });
}

export async function responsablePaso(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z.object({ postulacion: POS, paso: z.coerce.number().int().min(3).max(6), responsable: z.string().max(64) }).parse(Object.fromEntries(form));
    const base = db();
    const post = obtenerPostulacion(base, d.postulacion);
    if (!post) errorDeUso('La propuesta ya no existe: puede que alguien la haya eliminado. Recargue la página.');
    asignarResponsable(base, post.id, d.paso, d.responsable || null, { autor: u, procesoId: post.proceso_id });
    refrescar();
  });
}

export async function respuestaPresentacion(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z.object({ postulacion: POS, presentada: z.enum(['si', 'no']) }).parse(Object.fromEntries(form));
    resolverVencida(db(), d.postulacion, d.presentada === 'si', { usuario: u });
    refrescar();
  });
}

/**
 * Lo único que la fila de resultados necesita: en qué terminó y, si ganó, por cuánto.
 *
 * Existe aparte de `guardarPostulacion` porque esa pide la ficha entera —cliente postor, modalidad,
 * nota— y en la fila eso sobra: pedir seis campos para anotar uno es la razón por la que nadie
 * anotó ninguno de los doce resultados pendientes.
 */
export async function anotarResultado(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z
      .object({
        postulacion: POS,
        resultado: z.enum(['GANO', 'NO_GANO', 'DESCALIFICADO_ERROR_FORMAL', 'DESIERTO', 'NULO']),
        monto_adjudicado: z
          .string()
          .optional()
          .transform((v) => {
            const limpio = (v ?? '').replace(/[^\d.]/g, '');
            return limpio ? Number(limpio) : null;
          }),
      })
      .parse(Object.fromEntries(form));
    const base = db();
    const post = obtenerPostulacion(base, d.postulacion);
    if (!post) errorDeUso('Esa postulación ya no existe. Recargue la página.');
    actualizarPostulacion(base, post.id, {
      resultado: d.resultado,
      resultado_fuente: 'MANUAL',
      situacion: d.resultado === 'GANO' ? 'GANADA' : 'NO_GANADA',
      ...(d.resultado === 'GANO' && d.monto_adjudicado != null ? { monto_adjudicado: d.monto_adjudicado } : {}),
    });
    sincronizarPostulacion(base, post.proceso_id, { autor: u });
    refrescar();
  });
}

const PRO = z.string().regex(/^PRO-\d{4,}$/);
const monto = z
  .string()
  .optional()
  .transform((v) => {
    const limpio = (v ?? '').replace(/[^\d.]/g, '');
    return limpio ? Number(limpio) : null;
  });

/** Candidato a postor: qué empresa del repositorio entra y con qué porcentaje de participación. */
export async function agregarCandidato(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z
      .object({ proceso: PRO, empresa: z.string().regex(/^EMP-\d{4,}$/, 'Elija una empresa'), pct: monto })
      .parse(Object.fromEntries(form));
    guardarCandidato(db(), d.proceso, d.empresa, d.pct, 'POR_CONFIRMAR', u);
    registrarCambioPostor(db(), d.proceso, d.empresa, `propuesta como postor${d.pct != null ? ` (${d.pct} %)` : ''}`, u);
    refrescar();
  });
}

export async function estadoCandidato(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z
      .object({ proceso: PRO, empresa: z.string().regex(/^EMP-\d{4,}$/), estado: z.enum(['POR_CONFIRMAR', 'CONFIRMADO', 'DESCARTADO', 'QUITAR']), pct: monto })
      .parse(Object.fromEntries(form));
    if (d.estado === 'QUITAR') quitarCandidato(db(), d.proceso, d.empresa);
    else guardarCandidato(db(), d.proceso, d.empresa, d.pct, d.estado, u);
    registrarCambioPostor(db(), d.proceso, d.empresa, { QUITAR: 'quitada', CONFIRMADO: 'confirmada', DESCARTADO: 'descartada', POR_CONFIRMAR: 'por confirmar' }[d.estado], u);
    refrescar();
  });
}

/** Experiencia que exigen las bases. Vacío vuelve al valor por defecto (una vez el valor referencial). */
export async function experienciaExigida(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z.object({ proceso: PRO, monto }).parse(Object.fromEntries(form));
    cambiarExperienciaExigida(db(), d.proceso, d.monto, u);
    refrescar();
  });
}

/** Corre ahora la búsqueda de oportunidades (SEACE y Obras por Impuestos) en lugar de esperar la del día. */
export async function buscarAhora(): Promise<Resultado> {
  return accion(async () => {
    await usuario();
    await buscarHoy(db());
    refrescar();
  });
}

/** «Ya lo vi»: de aquí en adelante, novedad es lo que pase después de este momento. */
export async function marcarNovedadesVistas(): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    marcarVisto(db(), u, ahoraISO());
    refrescar();
    return 'Listo. Lo próximo que cambie aparece acá.';
  });
}

/** «Entendido» de la alerta de cambio de fechas: el acuse es de esta persona y de estos cambios. */
export async function cerrarAlertaCambios(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const ids = z
      .string()
      .parse(form.get('ids'))
      .split(',')
      .map((x) => Number(x.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length === 0) errorDeUso('No llegó cuál es la alerta. Recargue la página.');
    cerrarAlertas(db(), u, ids, ahoraISO());
    // La alerta vive en el layout, así que se refresca la plataforma entera.
    revalidatePath('/', 'layout');
  });
}

/** Quién lleva la convocatoria, cambiado desde la tabla del centro sin abrir nada. */
export async function responsableConvocatoria(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z.object({ id: PRO, responsable: z.string().max(64) }).parse(Object.fromEntries(form));
    asignarResponsableConvocatoria(db(), d.id, d.responsable || null, u);
    refrescar();
  });
}
