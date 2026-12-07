import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/db';
import { auth } from '@/auth';
import { buscarProceso } from '@/core/cartera/db/repo';
import { usuarioDeClave } from '@/core/cartera/db/claves';
import { NOMBRE_CATEGORIA, estadoSeace, registrarAcciones } from '@/core/cartera/acciones_seace';

const esquema = z.object({
  nomenclatura: z.string().trim().min(5).max(120),
  // La entidad de la fila del buscador: desempata cuando dos entidades usan la misma nomenclatura.
  entidad: z.string().max(300).nullish(),
  acciones: z
    .array(
      z.object({
        nro: z.number().int().nullish(),
        accion: z.string().max(300),
        fecha: z.string().max(40).nullish(),
        motivo: z.string().max(2000).nullish(),
      }),
    )
    .max(200),
});

const dia = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : 'sin fecha');

/** La extensión leyó «Ver acciones generales al procedimiento» en el SEACE: se guardan las acciones y se devuelve qué significan. */
export async function POST(req: Request) {
  const base = db();
  const sesion = await auth();
  const clave = req.headers.get('x-api-key') ?? req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const usuario = sesion?.user?.id ?? usuarioDeClave(base, clave);
  if (!usuario) return NextResponse.json({ error: 'Clave no válida. La clave personal se genera en la plataforma y se copia en la extensión.' }, { status: 401 });

  const p = esquema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Los datos enviados no tienen el formato esperado.' }, { status: 400 });
  const busqueda = buscarProceso(base, p.data.nomenclatura, p.data.entidad);
  if (busqueda.tipo === 'NINGUNO') return NextResponse.json({ error: `No hay en la cartera ningún proceso con la nomenclatura «${p.data.nomenclatura}».` }, { status: 404 });
  if (busqueda.tipo === 'VARIOS')
    return NextResponse.json(
      { error: `La nomenclatura «${p.data.nomenclatura}» la usan varias entidades (${busqueda.entidades.join('; ')}). La ficha tiene que abrirse desde la fila del buscador para que la extensión sepa cuál es.` },
      { status: 409 },
    );
  const proceso = busqueda.proceso;

  const r = registrarAcciones(base, proceso.id, p.data.acciones, usuario);
  const e = estadoSeace(base, proceso.id);
  const lineas: string[] = [];
  if (e.alerta) lineas.push(`${NOMBRE_CATEGORIA[e.alerta.categoria]} el ${dia(e.alerta.fecha)}${e.alerta.motivo ? `: ${e.alerta.motivo}` : ''}`);
  if (e.elevado) lineas.push(`Elevado al OECE el ${dia(e.elevado.fecha)}: espera pronunciamiento`);
  else if (e.pronunciamiento) lineas.push(`Pronunciamiento publicado el ${dia(e.pronunciamiento)}`);
  if (e.integradas) lineas.push(`Bases integradas publicadas el ${dia(e.integradas)}`);
  if (e.postergacion) lineas.push(`Última postergación el ${dia(e.postergacion.fecha)}${e.postergacion.motivo ? `: ${e.postergacion.motivo}` : ''}`);
  revalidatePath('/');
  revalidatePath('/convocatorias');
  return NextResponse.json({
    ok: true,
    mensaje: r.nuevas.length ? `${r.nuevas.length} ${r.nuevas.length === 1 ? 'acción nueva' : 'acciones nuevas'} de ${r.total}` : `Sin acciones nuevas (${r.total} ya registradas)`,
    lineas: lineas.map((l) => (l.length > 160 ? `${l.slice(0, 157)}…` : l)),
  });
}
