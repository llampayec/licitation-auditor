'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { guardarConfiguracion } from '@/core/cartera/db/configuracion';
import { registrarHistorial } from '@/core/cartera/db/repo';
import { ORDEN_RECONOCIMIENTO, PALABRAS_INICIALES, reclasificarAcciones } from '@/core/cartera/acciones_seace';
import { accion, errorDeUso, SESION_VENCIDA, type Resultado } from '@/core/resultado';

async function admin() {
  const sesion = await requerirSesion();
  if (!sesion) errorDeUso(SESION_VENCIDA);
  if (sesion.user.rol !== 'ADMIN') errorDeUso('Solo un administrador cambia la configuración.');
  return sesion.user.id;
}

const palabras = (v: string) =>
  JSON.stringify(
    v
      .split(/[\n,]/)
      .map((x) => x.trim().toUpperCase())
      .filter(Boolean),
  );

export async function guardarPostulacionConfig(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const usuario = await admin();
    const d = z
      .object({ fecha_corte: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), rucs: z.string().max(400) })
      .parse(Object.fromEntries(form));
    const base = db();
    guardarConfiguracion(base, 'postulacion_fecha_corte', d.fecha_corte, usuario);
    guardarConfiguracion(
      base,
      'postulacion_ruc_clientes',
      JSON.stringify(d.rucs.split(/[\s,]+/).filter((x) => /^\d{11}$/.test(x))),
      usuario,
    );
    revalidatePath('/admin/configuracion');
    revalidatePath('/postulaciones', 'layout');
    return 'Guardado.';
  });
}

/** Criterios de la búsqueda diaria. Cada cambio queda en el historial con el usuario (R0.2). */
export async function guardarCriterio(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const usuario = await admin();
    const d = z
      .object({
        id: z.string().optional().default(''),
        nombre: z.string().min(3).max(80),
        linea: z.string().max(40),
        tipos: z.string().max(600),
        incluir: z.string().max(1500),
        excluir: z.string().max(600),
        valor_min: z.string().max(14),
        activo: z.string().optional().default(''),
      })
      .parse(Object.fromEntries(form));
    const base = db();
    const valores = {
      nombre: d.nombre.trim(),
      linea: d.linea.trim() || null,
      tipos: palabras(d.tipos),
      incluir: palabras(d.incluir),
      excluir: palabras(d.excluir),
      valor_min: d.valor_min.trim() ? Number(d.valor_min) : null,
      activo: d.activo === 'si' ? 1 : 0,
    };
    base.transaction(() => {
      if (d.id) {
        base
          .prepare(
            `UPDATE criterios_busqueda SET nombre = @nombre, linea = @linea, tipos = @tipos, incluir = @incluir,
               excluir = @excluir, valor_min = @valor_min, activo = @activo WHERE id = @id`,
          )
          .run({ ...valores, id: Number(d.id) });
      } else {
        base
          .prepare(
            `INSERT INTO criterios_busqueda (nombre, linea, tipos, incluir, excluir, valor_min, activo)
             VALUES (@nombre, @linea, @tipos, @incluir, @excluir, @valor_min, @activo)`,
          )
          .run(valores);
      }
      registrarHistorial(base, {
        autor: usuario,
        proceso_id: null,
        campo: `criterio_busqueda.${d.id || 'nuevo'}`,
        valor_anterior: null,
        valor_nuevo: `${valores.nombre}${valores.activo ? '' : ' (inactivo)'}`,
        tipo: 'CONFIGURACION',
      });
    })();
    revalidatePath('/admin/configuracion');
    revalidatePath('/oportunidades', 'layout');
    return 'Criterio guardado.';
  });
}

/** Los tipos de procedimiento que el OECE publica, para armar los criterios sin escribirlos a mano. */
export async function tiposDisponibles(): Promise<string[]> {
  return [
    'Concurso Público para Consultoría',
    'Concurso Público de Servicios',
    'Concurso Público Abreviado',
    'Licitación Pública',
    'Licitación Pública Abreviada',
    'Adjudicación Simplificada',
    'Comparación de Precios',
    'Contratación Directa',
  ];
}

export async function guardarResponsablePaso(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const usuario = await admin();
    const d = z
      .object({ numero: z.coerce.number().int().min(1).max(12), responsable: z.string().max(80) })
      .parse(Object.fromEntries(form));
    const base = db();
    const anterior = (
      base.prepare('SELECT responsable_propuesto v FROM pasos_catalogo WHERE numero = ?').get(d.numero) as { v: string } | undefined
    )?.v;
    base.prepare('UPDATE pasos_catalogo SET responsable_propuesto = ? WHERE numero = ?').run(d.responsable.trim() || null, d.numero);
    registrarHistorial(base, {
      autor: usuario,
      proceso_id: null,
      campo: `paso_catalogo.${d.numero}.responsable`,
      valor_anterior: anterior,
      valor_nuevo: d.responsable.trim(),
      tipo: 'CONFIGURACION',
    });
    revalidatePath('/admin/configuracion');
    revalidatePath('/postulaciones', 'layout');
    return 'Responsable del paso guardado.';
  });
}

export async function agregarResponsable(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const usuario = await admin();
    const d = z.object({ nombre: z.string().trim().min(1).max(60) }).parse(Object.fromEntries(form));
    const base = db();
    const yaEstaba = base.prepare('SELECT activo FROM responsables WHERE nombre = ?').get(d.nombre) as { activo: number } | undefined;
    base
      .prepare('INSERT INTO responsables (nombre) VALUES (?) ON CONFLICT(nombre) DO UPDATE SET activo = 1')
      .run(d.nombre);
    registrarHistorial(base, { autor: usuario, proceso_id: null, campo: 'responsables', valor_anterior: null, valor_nuevo: d.nombre, tipo: 'EDICION' });
    revalidatePath('/admin/configuracion');
    revalidatePath('/postulaciones', 'layout');
    return yaEstaba?.activo ? `${d.nombre} ya estaba en la lista.` : `${d.nombre} añadido.`;
  });
}

/** Quita el nombre de los menús. Lo ya asignado en las postulaciones se conserva. */
export async function quitarResponsable(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const usuario = await admin();
    const d = z.object({ nombre: z.string().trim().min(1).max(60) }).parse(Object.fromEntries(form));
    const base = db();
    base.prepare('UPDATE responsables SET activo = 0 WHERE nombre = ?').run(d.nombre);
    registrarHistorial(base, { autor: usuario, proceso_id: null, campo: 'responsables', valor_anterior: d.nombre, valor_nuevo: null, tipo: 'EDICION' });
    revalidatePath('/admin/configuracion');
    revalidatePath('/postulaciones', 'layout');
    return `${d.nombre} ya no aparece en los menús.`;
  });
}

/** Palabras que reconocen las acciones del SEACE (elevación, pronunciamiento…). Al guardar se reclasifica lo ya leído. */
export async function guardarPalabrasAcciones(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const usuario = await admin();
    const base = db();
    const valor = Object.fromEntries(
      ORDEN_RECONOCIMIENTO.map((c) => [
        c,
        String(form.get(c) ?? '')
          .split('\n')
          .map((x) => x.trim().toLowerCase())
          .filter(Boolean)
          .slice(0, 60),
      ]),
    );
    for (const c of ORDEN_RECONOCIMIENTO)
      if (!(valor[c] as string[]).some((p) => !p.startsWith('excepto:'))) valor[c] = PALABRAS_INICIALES[c];
    guardarConfiguracion(base, 'acciones_palabras', JSON.stringify(valor), usuario);
    reclasificarAcciones(base);
    revalidatePath('/', 'layout');
    return 'Palabras guardadas.';
  });
}
