'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { importarExcelCartera } from '@/core/cartera/importar_excel';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { obtenerProceso } from '@/core/cartera/db/repo';
import { recalcular } from '@/core/cartera/engine/recalculo';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { confirmarFechasSeace, corregirFechas } from '@/core/cartera/cronograma';
import { anotarResultadoProceso, decidirProceso, DECISIONES_PERSONA } from '@/core/cartera/decision';
import { RESULTADOS } from '@/core/cartera/estado';
import { cambiarExperienciaExigida, registrarCambioPostor } from '@/core/cartera/ficha';
import { guardarCandidato, quitarCandidato } from '@/core/repositorio/repo';
import { accion, errorDeUso, SESION_VENCIDA, type Resultado } from '@/core/resultado';

/**
 * Lo que se hace desde la ficha de una convocatoria y desde la cartera: decidir, anotar el
 * resultado, corregir o confirmar fechas, elegir el postor y subir el Excel.
 */

async function usuario() {
  const s = await requerirSesion();
  if (!s) errorDeUso(SESION_VENCIDA);
  return s.user.id;
}

/** Todas cambian lo que muestran el Centro, la cartera y la ficha: se refresca la plataforma entera. */
const refrescar = () => revalidatePath('/', 'layout');

const PRO = z.string().regex(/^PRO-\d{4,}$/);
const monto = z
  .string()
  .optional()
  .transform((v) => {
    const limpio = (v ?? '').replace(/[^\d.]/g, '');
    return limpio ? Number(limpio) : null;
  });

/** Sube una versión nueva del Excel de cartera: agrega lo nuevo y completa lo que falta, sin pisar lo editado. */
export async function subirExcelCartera(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const archivo = form.get('excel');
    if (!(archivo instanceof File) || archivo.size === 0) errorDeUso('Falta elegir el archivo Excel de la cartera.', 'excel');
    if (!/\.xlsx$/i.test(archivo.name)) errorDeUso('El archivo debe tener extensión .xlsx.', 'excel');
    const base = db();
    const r = await importarExcelCartera(base, await archivo.arrayBuffer(), u);
    // El resumen de la última importación queda guardado para mostrarlo en la cartera.
    base
      .prepare(`INSERT OR REPLACE INTO configuracion (clave, valor) VALUES ('excel_ultima_importacion', ?)`)
      .run(JSON.stringify({ archivo: archivo.name, en: new Date().toISOString(), creadas: r.creadas, fechas: r.fechasCambiadas, estados: r.estadosCambiados, avisos: r.avisos }));
    refrescar();
    redirect('/convocatorias?e=todas&importado=1');
  });
}

/** Preparar propuesta, Volver a evaluar o Descartar. Presentada no se elige: la pone el sistema el día después de la presentación. */
export async function decidir(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z.object({ id: PRO, decision: z.enum(DECISIONES_PERSONA) }).parse(Object.fromEntries(form));
    const base = db();
    if (!obtenerProceso(base, d.id)) errorDeUso('Esa convocatoria ya no existe. Conviene recargar la página.');
    decidirProceso(base, d.id, d.decision, u, hoyLima());
    refrescar();
  });
}

/** En qué terminó una propuesta presentada y, si ganó, por cuánto. Cierra la convocatoria. */
export async function anotarResultado(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z
      .object({
        id: PRO,
        resultado: z.enum(RESULTADOS, { message: 'Falta elegir el resultado' }),
        monto_adjudicado: monto,
        nota: z
          .string()
          .max(500)
          .optional()
          .transform((v) => (v === undefined ? undefined : v.trim() || null)),
      })
      .parse(Object.fromEntries(form));
    const base = db();
    const p = obtenerProceso(base, d.id);
    if (!p) errorDeUso('Esa convocatoria ya no existe. Conviene recargar la página.');
    if (p.decision !== 'PRESENTADO') errorDeUso('Sólo una propuesta presentada tiene resultado.');
    anotarResultadoProceso(base, d.id, { resultado: d.resultado, monto_adjudicado: d.monto_adjudicado, nota: d.nota, fuente: 'MANUAL' }, u, hoyLima());
    refrescar();
  });
}

/** «Las fechas coinciden con el SEACE»: apaga el aviso de cronograma cambiado. */
export async function fichaConfirmada(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const id = PRO.parse(form.get('id'));
    const base = db();
    confirmarFechasSeace(base, id, u);
    recalcular(base, id, hoyLima(), leerConfiguracion(base));
    refrescar();
  });
}

const FECHA = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha no válida'), z.literal('')]).optional();

/**
 * Corrige las fechas del cronograma a mano. Hace falta sobre todo para lo registrado a mano, que no
 * tiene ficha del SEACE de donde leerlas, y para cuando la ficha muestra algo que los datos
 * abiertos todavía no reflejan.
 */
export async function corregirCronograma(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z
      .object({ id: PRO, CONSULTAS: FECHA, INTEGRACION: FECHA, PRESENTACION: FECHA, BUENA_PRO: FECHA })
      .parse(Object.fromEntries(form));
    const base = db();
    const { id, ...fechas } = d;
    const n = corregirFechas(base, id, fechas, u);
    if (n > 0) recalcular(base, id, hoyLima(), leerConfiguracion(base));
    refrescar();
    return n === 0 ? 'Sin cambios: las fechas ya eran esas.' : n === 1 ? 'Fecha corregida.' : `${n} fechas corregidas.`;
  });
}

/** Candidato a postor: qué empresa del repositorio entra y con qué porcentaje de participación. */
export async function agregarCandidato(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z.object({ proceso: PRO, empresa: z.string().regex(/^EMP-\d{4,}$/, 'Falta elegir una empresa'), pct: monto }).parse(Object.fromEntries(form));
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
