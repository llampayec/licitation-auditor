'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { importarExcelCartera } from '@/core/cartera/importar_excel';
import { z } from 'zod';
import { DECISIONES } from '@/core/cartera/db/schema';
import { editarDatosProceso } from '@/core/cartera/ficha';
import { recalcular } from '@/core/cartera/engine/recalculo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { accion, errorDeUso, SESION_VENCIDA, type Resultado } from '@/core/resultado';

/** Sube una versión nueva del Excel de cartera: agrega lo nuevo y completa lo que falta, sin pisar lo editado. */
export async function subirExcelCartera(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const archivo = form.get('excel');
    if (!(archivo instanceof File) || archivo.size === 0) errorDeUso('Elija el archivo Excel de la cartera.', 'excel');
    if (!/\.xlsx$/i.test(archivo.name)) errorDeUso('El archivo debe tener extensión .xlsx.', 'excel');
    const base = db();
    const r = await importarExcelCartera(base, await archivo.arrayBuffer(), s.user.id);
    // El resumen de la última importación queda guardado para mostrarlo en la cartera.
    base
      .prepare(`INSERT OR REPLACE INTO configuracion (clave, valor) VALUES ('excel_ultima_importacion', ?)`)
      .run(JSON.stringify({ archivo: archivo.name, en: new Date().toISOString(), creadas: r.creadas, fechas: r.fechasCambiadas, estados: r.estadosCambiados, avisos: r.avisos }));
    revalidatePath('/', 'layout');
    redirect('/convocatorias?v=todas&importado=1');
  });
}

const vacio = (v: string) => v.trim() || null;
const FECHA = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal('')]).optional();

/** Guarda los datos de la ficha de una convocatoria. Cada valor que cambia queda en el historial con el usuario. */
export async function guardarDatos(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const d = z
      .object({
      id: z.string().regex(/^PRO-\d{4,}$/),
      previo: z.string().max(8000).optional(),
      nomenclatura: z.string().max(120).transform(vacio),
      entidad: z.string().max(300).transform(vacio),
      objeto: z.string().max(2000).transform(vacio),
      linea: z.string().max(80).transform(vacio),
      valor_referencial: z.string().max(40).transform((v) => {
        const limpio = v.replace(/[^\d.]/g, '');
        return limpio ? Number(limpio) : null;
      }),
      comite: z.string().max(300).transform(vacio),
      cliente: z.string().max(200).transform(vacio),
      decision: z.enum(DECISIONES),
      responsable_id: z.string().max(64).transform(vacio),
      observaciones: z.string().max(4000).transform(vacio),
      CONSULTAS: FECHA,
      INTEGRACION: FECHA,
      PRESENTACION: FECHA,
      BUENA_PRO: FECHA,
    })
    .parse(Object.fromEntries(form));
    const { id, previo: previoJson, CONSULTAS, INTEGRACION, PRESENTACION, BUENA_PRO, ...campos } = d;
    let previo: Record<string, unknown> | undefined;
    if (previoJson) {
      try {
        previo = JSON.parse(previoJson) as Record<string, unknown>;
      } catch {
        previo = undefined;
      }
    }
    const base = db();
    const r = editarDatosProceso(base, id, { campos, fechas: { CONSULTAS, INTEGRACION, PRESENTACION, BUENA_PRO }, previo }, s.user.id);
    const n = r.guardados;
    if (n > 0) {
      recalcular(base, id, hoyLima(), leerConfiguracion(base));
      sincronizarPostulacion(base, id, { autor: s.user.id });
    }
    revalidatePath('/', 'layout');
    const aviso =
      r.desactualizados > 0
        ? ` ${r.desactualizados} ${r.desactualizados === 1 ? 'dato había cambiado' : 'datos habían cambiado'} desde que abrió la ficha: se mantuvo lo último leído del SEACE. Recargue para verlo.`
        : '';
    return n === 0 ? `Sin cambios que guardar.${aviso}` : `${n === 1 ? '1 dato guardado' : `${n} datos guardados`}.${aviso}`;
  });
}

/** Decisión de un toque desde la ficha: postular o descartar. */
export async function decidir(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const s = await requerirSesion();
    if (!s) errorDeUso(SESION_VENCIDA);
    const d = z.object({ id: z.string().regex(/^PRO-\d{4,}$/), decision: z.enum(DECISIONES) }).parse(Object.fromEntries(form));
    const base = db();
    if (editarDatosProceso(base, d.id, { campos: { decision: d.decision }, fechas: {} }, s.user.id).guardados > 0) sincronizarPostulacion(base, d.id, { autor: s.user.id });
    revalidatePath('/', 'layout');
  });
}
