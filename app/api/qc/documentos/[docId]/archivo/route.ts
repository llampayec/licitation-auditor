import { readFileSync } from 'node:fs';
import { NextResponse } from 'next/server';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { FORMATOS, extensionDe, resolverRuta } from '@/core/qc/almacen';
import { documentoPorId } from '@/core/qc/repo';

export const dynamic = 'force-dynamic';

export async function GET(_: Request, { params }: { params: Promise<{ docId: string }> }) {
  if (!(await requerirSesion())) return NextResponse.json({ error: 'Sesión vencida' }, { status: 401 });
  const d = documentoPorId(db(), Number((await params).docId));
  if (!d) return NextResponse.json({ error: 'No existe' }, { status: 404 });
  const ruta = resolverRuta(d.revision_id, d.ruta);
  const tipo = FORMATOS[extensionDe(d.nombre_original) as keyof typeof FORMATOS] ?? 'application/octet-stream';
  return new NextResponse(new Uint8Array(readFileSync(ruta)), {
    headers: { 'Content-Type': tipo, 'Content-Disposition': `inline; filename="${encodeURIComponent(d.nombre_original)}"` },
  });
}
