import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/db';
import { auth } from '@/auth';
import { usuarioDeClave } from '@/core/cartera/db/claves';
import { FUENTES_OFICIALES, NOMBRE_FUENTE, guardarOficial } from '@/core/repositorio/oficial';

const esquema = z.object({
  experiencia: z.string().trim().min(3).max(40),
  fuente: z.enum(FUENTES_OFICIALES),
  codigo: z.string().trim().max(40).nullish(),
  cui: z.string().trim().max(40).nullish(),
  snip: z.string().trim().max(40).nullish(),
  nombre: z.string().trim().max(400).nullish(),
  estado: z.string().trim().max(120).nullish(),
  fecha_inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  fecha_fin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  contratista: z.string().trim().max(300).nullish(),
  entidad: z.string().trim().max(300).nullish(),
});

/**
 * La extensión consultó el registro oficial de una obra y manda lo que encontró.
 *
 * Responde en una frase lo que quedó guardado, para que la extensión lo muestre en la propia página
 * del portal: enviar un dato y no ver nada de vuelta es lo que hace dudar de si se guardó.
 */
export async function POST(req: Request) {
  const base = db();
  const sesion = await auth();
  const clave = req.headers.get('x-api-key') ?? req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const usuario = sesion?.user?.id ?? usuarioDeClave(base, clave);
  if (!usuario) {
    return NextResponse.json(
      { error: 'Clave no válida. Genere su clave personal en la plataforma y cópiela en la extensión.' },
      { status: 401 },
    );
  }

  const p = esquema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Los datos enviados no tienen el formato esperado.' }, { status: 400 });

  const { experiencia, fuente, ...datos } = p.data;
  const guardado = guardarOficial(
    base,
    experiencia,
    {
      codigo: datos.codigo ?? null,
      cui: datos.cui ?? null,
      snip: datos.snip ?? null,
      nombre: datos.nombre ?? null,
      estado: datos.estado ?? null,
      fecha_inicio: datos.fecha_inicio ?? null,
      fecha_fin: datos.fecha_fin ?? null,
      contratista: datos.contratista ?? null,
      entidad: datos.entidad ?? null,
      fuente,
    },
    usuario,
  );
  if (!guardado) return NextResponse.json({ error: 'Esa obra ya no está en el repositorio.' }, { status: 404 });

  const partes = [
    datos.cui ? `CUI ${datos.cui}` : null,
    datos.snip ? `SNIP ${datos.snip}` : null,
    datos.estado ? `estado: ${datos.estado}` : null,
    datos.fecha_inicio && datos.fecha_fin ? `obra del ${datos.fecha_inicio} al ${datos.fecha_fin}` : null,
  ].filter(Boolean);

  revalidatePath('/repositorio', 'layout');
  return NextResponse.json({
    ok: true,
    mensaje: `Guardado desde ${NOMBRE_FUENTE[fuente]}${partes.length ? ` · ${partes.join(' · ')}` : ''}`,
  });
}
