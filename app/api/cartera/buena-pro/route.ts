import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/db';
import { auth } from '@/auth';
import { ahoraISO, buscarProceso, registrarHistorial } from '@/core/cartera/db/repo';
import { usuarioDeClave } from '@/core/cartera/db/claves';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { anotarResultadoProceso } from '@/core/cartera/decision';
import { actualizarPostulacion, postulacionDe } from '@/core/postulaciones/db/repo';

const esquema = z.object({
  nomenclatura: z.string().trim().min(5).max(120),
  // La entidad de la fila del buscador: desempata cuando dos entidades usan la misma nomenclatura.
  entidad: z.string().max(300).nullish(),
  decision: z.enum(['GANAMOS', 'NO_GANAMOS', 'DESIERTO', 'NULO', 'AUN_NO']),
  estado_ficha: z.string().max(120).nullish(),
  ganador: z.string().max(300).nullish(),
  monto: z.number().positive().nullish(),
  evidencia: z.string().max(500).nullish(),
});

const RESULTADO = { GANAMOS: 'GANO', NO_GANAMOS: 'NO_GANO', DESIERTO: 'DESIERTO', NULO: 'NULO' } as const;

/**
 * La persona revisó la buena pro en la ficha del SEACE con la extensión y dijo qué encontró.
 * Con resultado, se anota como lo haría desde la ficha y la convocatoria pasa al histórico; si aún no
 * sale, sólo se anota la revisión.
 *
 * El campo se llama `decision` porque es el contrato con la extensión ya instalada: renombrarlo
 * obligaría a publicar otra versión sólo por eso.
 */
export async function POST(req: Request) {
  const base = db();
  const sesion = await auth();
  const clave = req.headers.get('x-api-key') ?? req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const usuario = sesion?.user?.id ?? usuarioDeClave(base, clave);
  if (!usuario) return NextResponse.json({ error: 'Clave no válida. La clave personal se genera en la plataforma y se copia en la extensión.' }, { status: 401 });

  const p = esquema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Los datos enviados no tienen el formato esperado.' }, { status: 400 });
  const d = p.data;
  const busqueda = buscarProceso(base, d.nomenclatura, d.entidad);
  if (busqueda.tipo === 'NINGUNO') return NextResponse.json({ error: `No hay en la cartera ningún proceso con la nomenclatura «${d.nomenclatura}».` }, { status: 404 });
  if (busqueda.tipo === 'VARIOS')
    return NextResponse.json(
      { error: `La nomenclatura «${d.nomenclatura}» la usan varias entidades (${busqueda.entidades.join('; ')}). La ficha tiene que abrirse desde la fila del buscador para que la extensión sepa cuál es.` },
      { status: 409 },
    );
  const proceso = busqueda.proceso;
  // Sólo lo presentado tiene buena pro que anotar. El flujo anterior abrió propuestas también para
  // lo que nadie tomó, así que tener la fila no alcanza.
  if (proceso.decision !== 'PRESENTADO')
    return NextResponse.json(
      {
        error:
          proceso.decision === 'PARTICIPAR'
            ? 'Esta convocatoria está en preparación y todavía no figura como presentada: pasa sola a Presentada el día después de la fecha de presentación (salvo que esté elevada al OECE). Conviene volver a intentarlo entonces.'
            : 'Esta convocatoria no figura como presentada en la plataforma. Si GBO la presentó, se pulsa «Preparar propuesta» en la ficha: la convocatoria pasa sola a Presentada cuando la fecha de presentación ya pasó. Después se vuelve a intentar.',
      },
      { status: 409 },
    );
  const post = postulacionDe(base, proceso.id);
  if (!post) return NextResponse.json({ error: 'Esta convocatoria no tiene una propuesta registrada en la plataforma.' }, { status: 404 });

  const ahora = ahoraISO();
  const hallazgo = JSON.stringify({ decision: d.decision, estado_ficha: d.estado_ficha ?? null, ganador: d.ganador ?? null, monto: d.monto ?? null, evidencia: d.evidencia ?? null, en: ahora });
  base.transaction(() => {
    if (d.decision === 'AUN_NO') {
      actualizarPostulacion(base, post.id, { buena_pro_revisada_en: ahora, buena_pro_hallazgo: hallazgo });
      registrarHistorial(base, { autor: usuario, proceso_id: proceso.id, campo: 'buena_pro', valor_nuevo: 'Revisada en el SEACE: aún no se publica', tipo: 'EDICION' });
    } else {
      const resultado = RESULTADO[d.decision];
      const nota = [d.ganador ? `Ganador según el SEACE: ${d.ganador}` : null, d.estado_ficha ? `Estado en la ficha: ${d.estado_ficha}` : null].filter(Boolean).join('. ') || null;
      anotarResultadoProceso(base, proceso.id, { resultado, nota, monto_adjudicado: d.decision === 'GANAMOS' ? (d.monto ?? null) : null, fuente: 'SEACE' }, usuario, hoyLima());
      actualizarPostulacion(base, post.id, { buena_pro_revisada_en: ahora, buena_pro_hallazgo: hallazgo });
    }
  })();
  revalidatePath('/', 'layout');
  return NextResponse.json({
    ok: true,
    mensaje:
      d.decision === 'AUN_NO'
        ? 'Registrado: la buena pro aún no se publica.'
        : d.decision === 'GANAMOS'
          ? 'Resultado registrado: GBO ganó la buena pro.'
          : 'Resultado registrado en la propuesta.',
  });
}
