'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { obtenerOportunidad } from '@/core/postulaciones/db/repo';
import { incorporarOportunidad } from '@/core/postulaciones/engine/incorporacion';
import { accion, errorDeUso, SESION_VENCIDA, type Resultado } from '@/core/resultado';

/**
 * Lo único que se hace desde el registro del barrido: traer a la cartera algo que quedó fuera del
 * radar principal (complementario, sin monto, menor). Entra «Por evaluar», como lo que entra solo;
 * preparar la propuesta o descartarla se decide en la cartera, no acá.
 */
export async function llevarACartera(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const sesion = await requerirSesion();
    if (!sesion) errorDeUso(SESION_VENCIDA);
    const datos = z.object({ id: z.string().regex(/^OPO-\d{4,}$/) }).parse(Object.fromEntries(form));
    const base = db();
    const o = obtenerOportunidad(base, datos.id);
    if (!o) errorDeUso('La convocatoria no existe.');
    const { procesoId } = incorporarOportunidad(base, o!, sesion.user.id, hoyLima());
    revalidatePath('/', 'layout');
    redirect(`/convocatorias/${procesoId}`);
  });
}
