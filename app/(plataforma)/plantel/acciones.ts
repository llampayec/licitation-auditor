'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { accion, errorDeUso, SESION_VENCIDA, type Resultado } from '@/core/resultado';
import { crearProfesional, editarProfesional } from '@/core/repositorio/repo';
import {
  agregarFila,
  asignar,
  cambiarEstado,
  crearPlantel,
  editarFila,
  plantillaDeSector,
  guardarComoPlantilla,
  quitarFila,
  ESTADOS_FILA,
} from '@/core/plantel/repo';
import { leerRequisitosDePersonal } from '@/core/plantel/requisitos';
import { ejecutarVerificacion } from '@/core/repositorio/verificaciones';

/** El plantel de un concurso: armarlo, llenarlo y sacarlo. */

const PROCESO = z.string().regex(/^PRO-\d{4,}$/);
const refresca = (proceso?: string | null) => {
  revalidatePath('/plantel', 'layout');
  revalidatePath('/repositorio', 'layout');
  if (proceso) revalidatePath('/convocatorias', 'layout');
};

export async function nuevoPlantel(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const d = z
      .object({
        proceso: z.union([PROCESO, z.literal('')]).optional(),
        nombre: z.string().trim().min(2, 'Escriba un nombre para el plantel').max(120),
        plantilla: z.string().max(40).optional(),
      })
      .parse(Object.fromEntries(form));
    const base = db();
    if (d.proceso) {
      const ya = base.prepare('SELECT id FROM planteles WHERE proceso_id = ?').get(d.proceso) as { id: string } | undefined;
      if (ya) errorDeUso('Esta convocatoria ya tiene un plantel.');
    }
    // Sin plantilla elegida, el plantel nace con el plantel tipo de la tipología del proceso: un
    // proceso de carreteras trae los cargos de carreteras. Elegir otra plantilla sigue mandando.
    let plantilla = d.plantilla || null;
    if (!plantilla && d.proceso) {
      const pr = base.prepare('SELECT sector FROM procesos WHERE id = ?').get(d.proceso) as { sector: string | null } | undefined;
      plantilla = plantillaDeSector(base, pr?.sector);
    }
    crearPlantel(base, { proceso_id: d.proceso || null, nombre: d.nombre, plantilla_id: plantilla }, s.user.id);
    refresca(d.proceso);
    return plantilla ? 'Plantel creado con los cargos de su plantel tipo.' : 'Plantel creado.';
  });
}

export async function pegarRequisitos(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const d = z
      .object({ plantel: z.string().max(40), texto: z.string().trim().min(20, 'Pegue el apartado de personal de las bases.').max(20_000) })
      .parse(Object.fromEntries(form));
    const r = await leerRequisitosDePersonal(db(), d.plantel, d.texto);
    refresca();
    if (r.agregados === 0) return 'No se reconoció ningún puesto en ese texto. Revise que sea el apartado de personal clave, o agregue los cargos manualmente.';
    return `${r.agregados} ${r.agregados === 1 ? 'puesto agregado' : 'puestos agregados'}${r.proveedor === 'simulado' ? ' (modo simulado, sin IA: revíselos)' : ''}.`;
  });
}

export async function agregarCargo(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const d = z
      .object({
        plantel: z.string().max(40),
        cargo: z.string().trim().min(2, 'Elija o escriba el cargo').max(120),
        perfil: z.string().max(400).optional(),
        anios_min: z.string().max(10).optional(),
      })
      .parse(Object.fromEntries(form));
    const anios = d.anios_min ? Number(d.anios_min.replace(',', '.')) : null;
    if (anios !== null && !Number.isFinite(anios)) errorDeUso('Los años deben ser un número.', 'anios_min');
    agregarFila(db(), d.plantel, { cargo: d.cargo, perfil: d.perfil ?? null, anios_min: anios });
    refresca();
    return `${d.cargo} agregado.`;
  });
}

export async function asignarPersona(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const d = z.object({ fila: z.string().max(40), profesional: z.string().max(40) }).parse(Object.fromEntries(form));
    asignar(db(), d.fila, d.profesional || null);
    refresca();
  });
}

/** Agrega a alguien que no estaba en el repositorio y lo pone en la fila, sin salir de la pantalla. */
export async function nuevaPersonaEnFila(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const d = z
      .object({
        fila: z.string().max(40).optional(),
        nombres: z.string().trim().min(3, 'Escriba el nombre completo').max(120),
        profesion: z.string().max(120).optional(),
        colegiatura: z.string().max(60).optional(),
        dni: z.string().max(20).optional(),
        correo: z.string().max(120).optional(),
        telefono: z.string().max(40).optional(),
        cargo_habitual: z.string().max(120).optional(),
      })
      .parse(Object.fromEntries(form));
    if (d.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo.trim())) errorDeUso('El correo no tiene un formato válido.', 'correo');
    const base = db();
    const id = crearProfesional(base, d as never, s.user.id);
    if (d.fila) asignar(base, d.fila, id);
    refresca();
    return d.fila ? `${d.nombres} queda en el repositorio y en este puesto.` : `${d.nombres} queda en el repositorio.`;
  });
}

/** Corrige los datos de contacto de alguien desde donde se esté mirando. */
export async function editarContacto(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const d = z
      .object({
        profesional: z.string().max(40),
        correo: z.string().max(120).optional(),
        telefono: z.string().max(40).optional(),
        dni: z.string().max(20).optional(),
        cargo_habitual: z.string().max(120).optional(),
      })
      .parse(Object.fromEntries(form));
    if (d.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo.trim())) errorDeUso('El correo no tiene un formato válido.', 'correo');
    editarProfesional(db(), d.profesional, d as never);
    refresca();
    return 'Contacto guardado.';
  });
}

export async function estadoFila(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const d = z.object({ fila: z.string().max(40), estado: z.enum(ESTADOS_FILA) }).parse(Object.fromEntries(form));
    cambiarEstado(db(), d.fila, d.estado);
    refresca();
  });
}

export async function editarPuesto(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const d = z
      .object({ fila: z.string().max(40), cargo: z.string().trim().max(120).optional(), perfil: z.string().max(400).optional(), anios_min: z.string().max(10).optional() })
      .parse(Object.fromEntries(form));
    const anios = d.anios_min ? Number(d.anios_min.replace(',', '.')) : null;
    if (anios !== null && !Number.isFinite(anios)) errorDeUso('Los años deben ser un número.', 'anios_min');
    editarFila(db(), d.fila, { cargo: d.cargo || undefined, perfil: d.perfil ?? null, anios_min: anios });
    refresca();
    return 'Puesto guardado.';
  });
}

export async function quitarPuesto(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const d = z.object({ fila: z.string().max(40) }).parse(Object.fromEntries(form));
    quitarFila(db(), d.fila);
    refresca();
    return 'Puesto quitado.';
  });
}

export async function guardarPlantilla(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const d = z.object({ plantel: z.string().max(40), nombre: z.string().trim().min(3, 'Escriba un nombre para la plantilla').max(120) }).parse(Object.fromEntries(form));
    const base = db();
    const n = (base.prepare(`SELECT COUNT(*) c FROM plantel_filas WHERE plantel_id = ? AND estado <> 'descartado'`).get(d.plantel) as { c: number }).c;
    if (n === 0) errorDeUso('El plantel no tiene puestos: no hay nada que guardar como plantilla.');
    guardarComoPlantilla(base, d.plantel, d.nombre, s.user.id);
    refresca();
    return `Plantilla «${d.nombre}» guardada con ${n} ${n === 1 ? 'cargo' : 'cargos'}.`;
  });
}

/**
 * Archiva con fecha la verificación de cada persona del equipo, de una sola vez.
 *
 * Es el mismo reporte que se archiva desde el perfil de cada uno —con sus certificados, el registro
 * oficial y quién confirmó qué—, guardado en el perfil de cada persona. Hacerlo desde el plantel
 * deja a todo el equipo con la misma fecha, que es lo que se muestra antes de presentar.
 */
export async function archivarVerificacionEquipo(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const d = z.object({ plantel: z.string().max(40) }).parse(Object.fromEntries(form));
    const base = db();
    const equipo = (
      base
        .prepare('SELECT DISTINCT profesional_id FROM plantel_filas WHERE plantel_id = ? AND profesional_id IS NOT NULL')
        .all(d.plantel) as { profesional_id: string }[]
    ).map((x) => x.profesional_id);
    if (equipo.length === 0) errorDeUso('Todavía no hay personas asignadas en este plantel.');
    let n = 0;
    for (const pid of equipo) if (ejecutarVerificacion(base, pid, s!.user.id)) n++;
    refresca();
    return `Verificación archivada para ${n} ${n === 1 ? 'persona' : 'personas'}, con fecha de hoy.`;
  });
}
