import { NextResponse } from 'next/server';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { obtenerRevision } from '@/core/qc/repo';
import { guardarArchivos } from '@/core/qc/subida';
import { iniciarAutomatico } from '@/core/qc/trabajos';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sesion = await requerirSesion();
  if (!sesion) return NextResponse.json({ error: 'Sesión vencida' }, { status: 401 });
  const { id } = await params;
  const base = db();
  if (!obtenerRevision(base, id)) return NextResponse.json({ error: 'La revisión no existe.' }, { status: 404 });
  const resultados = await guardarArchivos(base, id, await req.formData(), sesion.user.id);
  if (resultados.some((r) => r.ok)) {
    iniciarAutomatico(id, sesion.user.id);
  }
  return NextResponse.json({ archivos: resultados });
}
