'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { configIA } from '@/core/qc/ia/cliente';
import { anadirRequisito, editarRequisito, eliminarRequisito } from '@/core/qc/edicion';
import { analizarFalla, aprobarRequisitos, corregirEvaluacion, revisarTraducciones } from '@/core/qc/etapas';
import { borrarCarpeta } from '@/core/qc/almacen';
import { eliminarRevision } from '@/core/qc/repo';
import { CATEGORIAS, ESTADOS, type Categoria, type Estado } from '@/core/qc/tipos';

async function usuario() {
  const s = await requerirSesion();
  if (!s) throw new Error('Sesión vencida. Vuelva a ingresar.');
  return s.user.id;
}
const t = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const ver = (id: string) => revalidatePath(`/control-calidad/${id}`, 'layout');

export async function aprobar(f: FormData) {
  const u = await usuario();
  const id = t(f, 'revision');
  aprobarRequisitos(db(), id, u);
  ver(id);
}

export async function guardarRequisito(f: FormData) {
  const u = await usuario();
  const id = t(f, 'revision');
  const cat = t(f, 'categoria') as Categoria;
  if (!CATEGORIAS.includes(cat)) throw new Error('Categoría no válida.');
  editarRequisito(
    db(),
    id,
    t(f, 'codigo'),
    { categoria: cat, eliminatorio: f.get('eliminatorio') === 'on', peso: Number(t(f, 'peso') || 1), descripcion: t(f, 'descripcion'), condicion: t(f, 'condicion') },
    u,
  );
  ver(id);
}

export async function quitarRequisito(f: FormData) {
  const u = await usuario();
  const id = t(f, 'revision');
  eliminarRequisito(db(), id, t(f, 'codigo'), u, t(f, 'motivo') || undefined);
  ver(id);
}

export async function nuevoRequisito(f: FormData) {
  const u = await usuario();
  const id = t(f, 'revision');
  anadirRequisito(db(), id, { categoria: t(f, 'categoria') as Categoria, descripcion: t(f, 'descripcion'), condicion: t(f, 'condicion'), eliminatorio: f.get('eliminatorio') === 'on' }, u);
  ver(id);
}

export async function corregir(f: FormData) {
  const u = await usuario();
  const id = t(f, 'revision');
  const estado = t(f, 'estado') as Estado;
  if (!ESTADOS.includes(estado)) throw new Error('Estado no válido.');
  corregirEvaluacion(db(), t(f, 'corrida'), t(f, 'requisito'), estado, t(f, 'motivo'), u);
  ver(id);
}

export async function analizarFallaAccion(f: FormData) {
  await usuario();
  const id = t(f, 'revision');
  await analizarFalla(db(), t(f, 'corrida'), t(f, 'requisito'), configIA());
  ver(id);
}

export async function fijarTraduccion(f: FormData) {
  const u = await usuario();
  const id = t(f, 'revision');
  const doc = Number(t(f, 'documento'));
  const original = t(f, 'original') || null;
  db().prepare('UPDATE qc_documentos SET traduccion_de = ? WHERE id = ? AND revision_id = ?').run(original, doc, id);
  revisarTraducciones(db(), id);
  void u;
  ver(id);
}

export async function eliminarRevisionAccion(f: FormData) {
  await usuario();
  const id = t(f, 'revision');
  eliminarRevision(db(), id);
  borrarCarpeta(id);
  revalidatePath('/control-calidad');
  redirect('/control-calidad');
}
