import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { obtenerRevision } from '@/core/qc/repo';
import { iniciarTrabajo } from '@/core/qc/trabajos';

export const dynamic = 'force-dynamic';
const cuerpo = z.object({ accion: z.enum(['leer', 'requisitos', 'analisis', 'completo']), reanudar: z.string().optional() });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sesion = await requerirSesion();
  if (!sesion) return NextResponse.json({ error: 'Sesión vencida' }, { status: 401 });
  const { id } = await params;
  const p = cuerpo.safeParse(await req.json().catch(() => ({})));
  if (!p.success) return NextResponse.json({ error: 'Acción no válida.' }, { status: 400 });
  const rev = obtenerRevision(db(), id);
  if (!rev) return NextResponse.json({ error: 'La revisión no existe.' }, { status: 404 });
  if (p.data.accion === 'analisis' && !rev.requisitos_aprobados_en)
    return NextResponse.json({ error: 'Falta aprobar los requisitos.' }, { status: 409 });
  try {
    iniciarTrabajo(id, p.data.accion, sesion.user.id, { reanudar: p.data.reanudar });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo iniciar' }, { status: 409 });
  }
  return NextResponse.json({ ok: true }, { status: 202 });
}
