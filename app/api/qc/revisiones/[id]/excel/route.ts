import { NextResponse } from 'next/server';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { generarExcel } from '@/core/qc/excel';
import { corridasDe, obtenerCorrida } from '@/core/qc/repo';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requerirSesion())) return NextResponse.json({ error: 'Sesión vencida' }, { status: 401 });
  const { id } = await params;
  const base = db();
  const pedida = new URL(req.url).searchParams.get('corrida');
  const c = pedida ? obtenerCorrida(base, pedida) : corridasDe(base, id).find((x) => x.estado === 'terminada');
  if (!c || c.revision_id !== id) return NextResponse.json({ error: 'No hay análisis terminado.' }, { status: 404 });
  const buf = await generarExcel(base, c.id);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="control-calidad-${id}-${c.id}.xlsx"`,
    },
  });
}
