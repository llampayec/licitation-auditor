'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { cerrarAviso } from '@/core/centro/aviso';
import { ahoraISO } from '@/core/cartera/db/repo';
import { accion, errorDeUso, SESION_VENCIDA, type Resultado } from '@/core/resultado';

/** Cierra el aviso de cambios para esta persona; con «ir», lleva a la lista del Centro de control. */
export async function cerrarAvisoCambios(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    cerrarAviso(db(), s.user.id, ahoraISO());
    // El aviso vive en el layout, así que se refresca la plataforma entera.
    revalidatePath('/', 'layout');
    if (form.get('ir') === 'lista') redirect('/#notificaciones');
  });
}
