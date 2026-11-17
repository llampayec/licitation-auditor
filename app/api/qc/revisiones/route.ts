import { NextResponse } from 'next/server';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { crearRevision, eliminarRevision } from '@/core/qc/repo';
import { borrarCarpeta } from '@/core/qc/almacen';
import { iniciarCalidadDesdeRevision } from '@/core/centro/plan';
import { guardarArchivos, objetoValido } from '@/core/qc/subida';
import { iniciarAutomatico } from '@/core/qc/trabajos';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    return await crear(req);
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : String(e);
    console.error('[qc] No se pudo crear la revisión:', e);
    return NextResponse.json({ error: `No se pudo crear la revisión: ${mensaje}` }, { status: 500 });
  }
}

async function crear(req: Request) {
  const sesion = await requerirSesion();
  if (!sesion) return NextResponse.json({ error: 'Sesión vencida' }, { status: 401 });
  const form = await req.formData();
  const texto = (k: string) => String(form.get(k) ?? '').trim() || null;
  const nombre = texto('nombre');
  if (!nombre) return NextResponse.json({ error: 'Escriba el nombre del concurso.' }, { status: 400 });
  const base = db();
  let postulacion: string | null = texto('postulacion');
  let proceso: string | null = null;
  let entidad = texto('entidad');
  if (postulacion) {
    const p = base.prepare('SELECT p.id, p.proceso_id, pr.entidad FROM postulaciones p JOIN procesos pr ON pr.id = p.proceso_id WHERE p.id = ?').get(postulacion) as
      | { id: string; proceso_id: string; entidad: string | null }
      | undefined;
    if (!p) return NextResponse.json({ error: 'La postulación no existe.' }, { status: 400 });
    proceso = p.proceso_id;
    entidad = entidad ?? p.entidad;
  }
  const rev = crearRevision(
    base,
    { nombre, proceso_id: proceso, postulacion_id: postulacion, cliente: texto('cliente'), entidad, objeto: objetoValido(form.get('objeto')), fecha_presentacion: texto('fecha_presentacion') },
    sesion.user.id,
  );
  // Si quedaron archivos de una revisión anterior con este mismo número, no pertenecen a nadie: se limpian.
  borrarCarpeta(rev.id);
  let resultados;
  try {
    resultados = await guardarArchivos(base, rev.id, form, sesion.user.id);
  } catch (e) {
    // No dejar una revisión a medias: se deshace por completo y se informa el motivo.
    eliminarRevision(base, rev.id);
    borrarCarpeta(rev.id);
    throw e;
  }
  // Cargar documentos en el control de calidad de una propuesta pone en curso su paso 6 en el Centro de control.
  if (postulacion && resultados.some((r) => r.ok)) iniciarCalidadDesdeRevision(base, postulacion, sesion.user.id);
  if (resultados.some((r) => r.ok)) {
    iniciarAutomatico(rev.id, sesion.user.id);
  }
  return NextResponse.json({ id: rev.id, archivos: resultados });
}
