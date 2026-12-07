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
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { accion, errorDeUso, SESION_VENCIDA, type Resultado } from '@/core/resultado';
import { CANALES, SECTORES, TIPOS_TRABAJO } from '@/core/cartera/clasificacion';

const DECISIONES_REGISTRO = ['POR_REVISAR', 'PARTICIPAR', 'PRESENTADO'] as const;

const fecha = z
  .string()
  .max(10)
  .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Fecha no válida')
  .transform((v) => v || null);

const esquema = z.object({
  origen: z.enum(['SEACE', 'MANUAL']),
  nomenclatura: z.string().max(120).transform((v) => v.trim()),
  familia: z.enum(TIPOS_TRABAJO.map(([k]) => k) as [string, ...string[]], { message: 'Falta elegir el tipo de trabajo' }),
  // '' es «Por confirmar» y 'ninguno' es «Ninguno de estos»: los dos se guardan vacíos, pero sólo el
  // segundo es una respuesta de la persona (ver el historial más abajo).
  sector: z.union([z.literal(''), z.literal('ninguno'), z.enum(SECTORES.map(([k]) => k) as [string, ...string[]])]),
  canal: z.enum(CANALES.map(([k]) => k) as [string, ...string[]]).default('NACIONAL'),
  entidad: z.string().max(300).transform((v) => v.trim() || null),
  objeto: z.string().max(2000).transform((v) => v.trim() || null),
  tipo: z.string().max(120).transform((v) => v.trim() || null),
  valor_referencial: z.string().max(18).transform((v) => (v.trim() ? Number(v.replace(/[^\d.]/g, '')) : null)),
  moneda: z.enum(['PEN', 'USD']),
  cliente: z.string().max(200).transform((v) => v.trim() || null),
  // Sin «Descartar»: lo que GBO no va a tomar no se registra. Presentada sirve para cargar propuestas ya entregadas.
  decision: z.enum(DECISIONES_REGISTRO).default('POR_REVISAR'),
  enlace_bases: z.string().max(500).transform((v) => v.trim() || null),
  observaciones: z.string().max(4000).transform((v) => v.trim() || null),
  convocatoria: fecha,
  consultas: fecha,
  integracion: fecha,
  presentacion: fecha,
  buena_pro: fecha,
});

/**
 * Registra a mano una licitación que el equipo encontró por fuera de la búsqueda diaria (R0.10). Entra
 * directo a la cartera, con el estado que se elija.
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
          linea: null,
          entidad: d.entidad,
          objeto: d.objeto,
          tipo: d.tipo,
          valor_referencial: d.valor_referencial,
          moneda: d.moneda,
          cliente: d.cliente,
          decision: d.decision,
          enlace_bases: d.enlace_bases,
          observaciones: d.observaciones,
        },
        sesion.user.id,
      );
      const sector = d.sector === '' || d.sector === 'ninguno' ? null : d.sector;
      base.prepare('UPDATE procesos SET familia = ?, sector = ?, canal = ? WHERE id = ?').run(d.familia, sector, d.canal, nuevo);
      // Lo que eligió la persona queda en el historial con su nombre: la pasada de 15 minutos no lo vuelve
      // a deducir, ni siquiera un «Ninguno de estos» (completarClasificacion lo lee de ahí). «Por
      // confirmar» no se anota: es justamente lo que se deja para el radar o el Excel.
      const elegidos = { familia: d.familia, canal: d.canal, ...(d.sector ? { sector } : {}) };
      for (const [campo, valor] of Object.entries(elegidos))
        registrarHistorial(base, { autor: sesion.user.id, proceso_id: nuevo, campo, valor_nuevo: valor, tipo: 'EDICION' });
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

    revalidatePath('/', 'layout');
    redirect(`/convocatorias/${id}`);
  });
}
