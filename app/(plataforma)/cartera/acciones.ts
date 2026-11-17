'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { editarEquipo } from '@/core/cartera/db/repo';
import { DECISIONES } from '@/core/cartera/db/schema';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';

const esquema = z.object({
  id: z.string().regex(/^PRO-\d{4,}$/),
  decision: z.enum(DECISIONES),
  responsable_id: z.string().max(64).transform((v) => v || null),
  cliente: z.string().max(200).transform((v) => v.trim() || null),
  observaciones: z.string().max(4000).transform((v) => v.trim() || null),
});

/** Guarda los campos del equipo de la ficha. Solo campos del equipo; cada cambio queda en el historial con el usuario. */
export async function guardarEquipo(form: FormData) {
  const sesion = await requerirSesion();
  if (!sesion) throw new Error('Sesión vencida. Vuelva a ingresar.');
  const d = esquema.parse(Object.fromEntries(form));
  const { id, ...cambios } = d;
  const base = db();
  editarEquipo(base, id, cambios, sesion.user.id);
  sincronizarPostulacion(base, id, { autor: sesion.user.id });
  revalidatePath('/cartera', 'layout');
  revalidatePath('/postulaciones', 'layout');
}
