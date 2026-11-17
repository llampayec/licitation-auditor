'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import {
  descartarOportunidad,
  evaluarOportunidad,
  postularOportunidad,
} from '@/core/postulaciones/engine/oportunidades';
import { MOTIVOS_DESCARTE } from '@/core/postulaciones/db/schema';
import { accion, errorDeUso, SESION_VENCIDA, type Resultado } from '@/core/resultado';

const id = z.string().regex(/^OPO-\d{4,}$/);

export async function decidirOportunidad(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const sesion = await requerirSesion();
    if (!sesion) errorDeUso(SESION_VENCIDA);
    const datos = z
      .object({
        id,
        accion: z.enum(['POSTULAR', 'DESCARTAR', 'EVALUANDO']),
        motivo: z.string().max(80).optional().default(''),
        linea: z.string().max(60).optional().default(''),
        nota: z.string().max(500).optional().default(''),
        volver: z.string().max(200).optional().default(''),
      })
      .parse(Object.fromEntries(form));
    const base = db();
    // Se vuelve a la bandeja o al Centro de control, según desde dónde se decidió.
    const destino = datos.volver.startsWith('/oportunidades') || datos.volver === '/' || datos.volver.startsWith('/?') ? datos.volver : '';
    if (datos.accion === 'POSTULAR') {
      // Sin línea no se puede postular: se vuelve a la ficha para elegirla.
      const o = base.prepare('SELECT linea_sugerida FROM oportunidades WHERE id = ?').get(datos.id) as { linea_sugerida: string | null } | undefined;
      if (!datos.linea && !o?.linea_sugerida) {
        if (destino) redirect(`${destino}${destino.includes('?') ? '&' : '?'}${destino.startsWith('/oportunidades') ? 'id' : 'op'}=${datos.id}&falta=linea`);
        errorDeUso('Elija la línea antes de postular.');
      }
      postularOportunidad(base, datos.id, sesion.user.id, { linea: datos.linea || null });
      revalidatePath('/cartera', 'layout');
      revalidatePath('/postulaciones', 'layout');
    } else if (datos.accion === 'DESCARTAR') {
      const motivo = MOTIVOS_DESCARTE.includes(datos.motivo as (typeof MOTIVOS_DESCARTE)[number])
        ? datos.motivo
        : 'Otro';
      descartarOportunidad(base, datos.id, motivo, sesion.user.id, datos.nota || undefined);
    } else {
      evaluarOportunidad(base, datos.id, sesion.user.id, datos.nota || undefined);
    }
    revalidatePath('/oportunidades', 'layout');
    revalidatePath('/');
    if (destino) redirect(destino);
  });
}
