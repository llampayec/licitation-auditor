import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { fuente, rutaFuente } from '@/core/repositorio/repo';

export const dynamic = 'force-dynamic';

const TIPOS: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/** Sirve el archivo de una fuente del repositorio. Los enlaces añaden #page=N para abrir en la página del documento. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requerirSesion())) return NextResponse.json({ error: 'Sesión vencida' }, { status: 401 });
  const f = fuente(db(), (await params).id);
  if (!f) return NextResponse.json({ error: 'No existe' }, { status: 404 });
  const ruta = rutaFuente(f);
  if (!existsSync(ruta)) return NextResponse.json({ error: 'El archivo ya no está en el repositorio' }, { status: 410 });
  const ext = path.extname(ruta).toLowerCase();
  return new NextResponse(new Uint8Array(readFileSync(ruta)), {
    headers: { 'Content-Type': TIPOS[ext] ?? 'application/octet-stream', 'Content-Disposition': `inline; filename="${encodeURIComponent(f.nombre)}"` },
  });
}
