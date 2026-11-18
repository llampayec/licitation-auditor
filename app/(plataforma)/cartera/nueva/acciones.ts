'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { crearProceso, procesoPorNomenclatura, registrarHistorial } from '@/core/cartera/db/repo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { recalcular, marcarRevision } from '@/core/cartera/engine/recalculo';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { DECISIONES } from '@/core/cartera/db/schema';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { crearOportunidad } from '@/core/postulaciones/db/repo';
import { accion, errorDeUso, SESION_VENCIDA, type Resultado } from '@/core/resultado';

const fecha = z
  .string()
  .max(10)
  .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Fecha no válida')
  .transform((v) => v || null);

const esquema = z.object({
  origen: z.enum(['SEACE', 'MANUAL']),
  nomenclatura: z.string().max(120).transform((v) => v.trim()),
  linea: z.string().min(1, 'Elija una línea').max(60),
  entidad: z.string().max(300).transform((v) => v.trim() || null),
  objeto: z.string().max(2000).transform((v) => v.trim() || null),
  tipo: z.string().max(120).transform((v) => v.trim() || null),
  valor_referencial: z.string().max(18).transform((v) => (v.trim() ? Number(v.replace(/[^\d.]/g, '')) : null)),
  moneda: z.enum(['PEN', 'USD']),
  cliente: z.string().max(200).transform((v) => v.trim() || null),
  responsable_id: z.string().max(64).transform((v) => v || null),
  // «OPORTUNIDADES» (por defecto): entra a la bandeja de Oportunidades y allí se decide si se postula.
  decision: z.enum(['OPORTUNIDADES', ...DECISIONES]).default('OPORTUNIDADES'),
  enlace_bases: z.string().max(500).transform((v) => v.trim() || null),
  observaciones: z.string().max(4000).transform((v) => v.trim() || null),
  convocatoria: fecha,
  consultas: fecha,
  integracion: fecha,
  presentacion: fecha,
  buena_pro: fecha,
});

/**
 * Registra a mano una licitación que el equipo encontró por fuera de la búsqueda diaria (R0.10).
 * El cronograma que se escriba aquí entra como MANUAL: la ficha del SEACE lo reemplaza en cuanto
 * alguien la revise, porque esa fuente manda sobre lo cargado a mano.
 */
export async function registrarProceso(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const sesion = await requerirSesion();
    if (!sesion) errorDeUso(SESION_VENCIDA);
    const d = esquema.parse(Object.fromEntries(form));
    if (d.origen === 'SEACE' && !d.nomenclatura) {
      errorDeUso('Un proceso del SEACE necesita su nomenclatura.');
    }
    const base = db();
    if (d.nomenclatura && procesoPorNomenclatura(base, d.nomenclatura)) {
      errorDeUso(`${d.nomenclatura} ya está en la cartera.`);
    }

    const hoy = hoyLima();
    const cfg = leerConfiguracion(base);

    if (d.decision === 'OPORTUNIDADES') {
      if (!d.nomenclatura && !d.objeto) errorDeUso('Escriba la nomenclatura o el objeto de la licitación.');
      if (d.nomenclatura && base.prepare('SELECT 1 FROM oportunidades WHERE nomenclatura = ?').get(d.nomenclatura)) {
        errorDeUso(`${d.nomenclatura} ya está en Oportunidades.`);
      }
      const opo = base.transaction(() => {
        const nueva = crearOportunidad(
          base,
          {
            ocid: `MANUAL-${Date.now()}`,
            nomenclatura: d.nomenclatura || null,
            entidad: d.entidad,
            objeto: d.objeto,
            tipo: d.tipo,
            valor_referencial: d.valor_referencial,
            moneda: d.moneda,
            publicada_en: d.convocatoria,
            presentacion: d.presentacion,
            linea_sugerida: d.linea,
          },
          new Date().toISOString(),
        )!;
        base
          .prepare('UPDATE oportunidades SET manual = ? WHERE id = ?')
          .run(
            JSON.stringify({
              origen: d.origen,
              cronograma: { CONVOCATORIA: d.convocatoria, CONSULTAS: d.consultas, INTEGRACION: d.integracion, PRESENTACION: d.presentacion, BUENA_PRO: d.buena_pro },
              cliente: d.cliente,
              responsable_id: d.responsable_id,
              enlace_bases: d.enlace_bases,
              observaciones: d.observaciones,
            }),
            nueva.id,
          );
        return nueva.id;
      })();
      revalidatePath('/oportunidades', 'layout');
      redirect(`/oportunidades?id=${opo}`);
    }
    const decisionDirecta = d.decision;

    const hitos = (
      [
        ['CONVOCATORIA', d.convocatoria],
        ['CONSULTAS', d.consultas],
        ['INTEGRACION', d.integracion],
        ['PRESENTACION', d.presentacion],
        ['BUENA_PRO', d.buena_pro],
      ] as const
    ).filter(([, f]) => f);

    const id = base.transaction(() => {
      const nuevo = crearProceso(
        base,
        {
          nomenclatura: d.nomenclatura || null,
          origen: d.origen,
          linea: d.linea,
          entidad: d.entidad,
          objeto: d.objeto,
          tipo: d.tipo,
          valor_referencial: d.valor_referencial,
          moneda: d.moneda,
          cliente: d.cliente,
          responsable_id: d.responsable_id,
          decision: decisionDirecta,
          enlace_bases: d.enlace_bases,
          observaciones: d.observaciones,
        },
        sesion.user.id,
      );
      const inserta = base.prepare(
        `INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, ?, ?, 'MANUAL', 'MANUAL', ?)`,
      );
      for (const [tipo, f] of hitos) {
        inserta.run(nuevo, tipo, f, sesion.user.id);
        registrarHistorial(base, {
          autor: sesion.user.id,
          proceso_id: nuevo,
          campo: `hito.${tipo}`,
          valor_nuevo: f,
          tipo: 'EDICION',
        });
      }
      recalcular(base, nuevo, hoy, cfg);
      // Un proceso del SEACE cargado a mano siempre se confirma en la ficha antes de confiar en sus fechas.
      if (d.origen === 'SEACE') {
        marcarRevision(
          base,
          nuevo,
          hitos.length ? 'Registrado manualmente: confirmar el cronograma en el SEACE' : 'Registrado manualmente sin cronograma: tomarlo de la ficha',
        );
      }
      sincronizarPostulacion(base, nuevo, { autor: sesion.user.id });
      return nuevo;
    })();

    revalidatePath('/cartera', 'layout');
    revalidatePath('/postulaciones', 'layout');
    redirect(`/cartera/procesos?id=${id}`);
  });
}
