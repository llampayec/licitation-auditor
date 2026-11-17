import { NextResponse } from 'next/server';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { corridasDe, documentosDe } from '@/core/qc/repo';
import { trabajoDe } from '@/core/qc/trabajos';

export const dynamic = 'force-dynamic';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requerirSesion())) return NextResponse.json({ error: 'Sesión vencida' }, { status: 401 });
  const { id } = await params;
  const base = db();
  const t = trabajoDe(id);
  const docs = documentosDe(base, id);
  const c = corridasDe(base, id)[0];
  return NextResponse.json({
    trabajo: t ?? null,
    documentos: { total: docs.length, procesando: docs.filter((d) => d.estado === 'registrado' || d.estado === 'procesando').length },
    corrida: c ? { id: c.id, estado: c.estado, etapa: c.etapa, progreso: c.progreso } : null,
  });
}
