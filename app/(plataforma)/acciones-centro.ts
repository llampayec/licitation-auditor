'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cerrarAviso } from '@/core/centro/aviso';
import { z } from 'zod';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { confirmarFechasSeace } from '@/core/centro/plan';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { recalcular } from '@/core/cartera/engine/recalculo';
import { actualizarPostulacion, obtenerPostulacion } from '@/core/postulaciones/db/repo';
import { ahoraISO } from '@/core/cartera/db/repo';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { guardarCandidato, quitarCandidato } from '@/core/repositorio/repo';
import { cambiarExperienciaExigida, registrarCambioPostor } from '@/core/cartera/ficha';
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

/** Cierra el aviso de cambios para esta persona; con «ir», lleva a la lista del Centro de control. */
export async function cerrarAvisoCambios(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    cerrarAviso(db(), u, ahoraISO());
    // El aviso vive en el layout, así que se refresca la plataforma entera.
    revalidatePath('/', 'layout');
    if (form.get('ir') === 'lista') redirect('/#notificaciones');
  });
}
