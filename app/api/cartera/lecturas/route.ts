import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { auth } from '@/auth';
import { ahoraISO } from '@/core/cartera/db/repo';
import { lecturasDesde } from '@/core/cartera/lecturas';

export const dynamic = 'force-dynamic';

/**
 * Las fichas que esta persona mandó con la extensión después de `desde`. La pregunta la hace la
 * plataforma abierta cada pocos segundos (`components/AvisoLecturas.tsx`).
 *
 * `ahora` es la hora del servidor tomada antes de consultar: la página la usa como el próximo
 * `desde`, así el reloj de la computadora no cuenta. Una lectura se escribe de un tirón, sin pausas
 * entre su hora y su guardado, y la consulta incluye el mismo milisegundo del cursor: no puede
 * quedar entre dos preguntas.
 */
export async function GET(req: Request) {
  const sesion = await auth();
  const usuario = sesion?.user?.id;
  if (!usuario) return NextResponse.json({ error: 'Sin sesión.' }, { status: 401 });

  const ahora = ahoraISO();
  const desde = new URL(req.url).searchParams.get('desde');
  // Sin un `desde` válido se empieza ahora: lo de antes ya estaba en la página cuando se abrió.
  if (!desde || Number.isNaN(Date.parse(desde))) return NextResponse.json({ ahora, lecturas: [] });

  return NextResponse.json({ ahora, lecturas: lecturasDesde(db(), usuario, desde) }, { headers: { 'Cache-Control': 'no-store' } });
}
