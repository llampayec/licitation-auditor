import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { auth } from '@/auth';
import { buscarProceso, ahoraISO, escribirSistema, registrarHistorial } from '@/core/cartera/db/repo';
import { usuarioDeClave } from '@/core/cartera/db/claves';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { analizarCronogramaFicha, ErrorCronogramaFicha } from '@/core/cartera/engine/ficha_parser';
import { aplicarFuente, type DatosFuente } from '@/core/cartera/engine/diff';
import { recalcular } from '@/core/cartera/engine/recalculo';
import { describirReinicio } from '@/core/cartera/engine/reinicio';
import { aplicarFichaAOportunidad, oportunidadParaFicha } from '@/core/postulaciones/engine/fichaOportunidad';

const esquemaCaptura = z.object({
  nomenclatura: z.string().trim().min(5).max(120),
  cronograma: z
    .array(
      z.object({
        etapa: z.string().min(1).max(300),
        inicio: z.string().max(40).nullish(),
        fin: z.string().max(40).nullish(),
        horas: z.string().max(20).nullish(),
      }),
    )
    .min(1)
    .max(40),
  html_hash: z.string().max(128).nullish(),
  // Datos de la fila del buscador de la que se abrió la ficha (la ficha misma no los muestra).
  contexto: z
    .object({
      reiniciado_desde: z.string().max(120).nullish(),
      publicado: z.string().max(40).nullish(),
      entidad: z.string().max(300).nullish(),
    })
    .nullish(),
});

/**
 * Recibe el cronograma leído por la extensión en la ficha del SEACE.
 * Autenticación: sesión de la plataforma o clave personal de la extensión (cabecera X-API-Key),
 * que identifica a un usuario real. El autor del historial es siempre ese usuario.
 */
export async function POST(req: Request) {
  const base = db();
  const sesion = await auth();
  const clave = req.headers.get('x-api-key') ?? req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const usuarioId = sesion?.user?.id ?? usuarioDeClave(base, clave);
  if (!usuarioId) {
    return NextResponse.json(
      { error: 'Clave no válida. La clave personal se genera en la plataforma y se copia en la extensión.' },
      { status: 401 },
    );
  }

  const parsed = esquemaCaptura.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'La captura no tiene el formato esperado.', detalles: z.treeifyError(parsed.error) }, { status: 400 });
  }
  const { nomenclatura, cronograma, html_hash, contexto } = parsed.data;
  const reinicio = describirReinicio(contexto?.reiniciado_desde, contexto?.publicado);

  let analisis;
  try {
    analisis = analizarCronogramaFicha(cronograma);
  } catch (e) {
    if (e instanceof ErrorCronogramaFicha) return NextResponse.json({ error: e.message }, { status: 422 });
    throw e;
  }
  if (analisis.hitos.length === 0) {
    return NextResponse.json({ error: 'No se reconoció ninguna etapa con fecha en el cronograma enviado.', etapas_no_reconocidas: analisis.desconocidas }, { status: 422 });
  }

  const enCartera = buscarProceso(base, nomenclatura, contexto?.entidad ?? null);
  if (enCartera.tipo === 'VARIOS') {
    return NextResponse.json(
      {
        error: `La nomenclatura «${nomenclatura}» la usan varias entidades (${enCartera.entidades.join('; ')}). La ficha tiene que abrirse desde la fila del buscador para que la extensión sepa cuál es.`,
      },
      { status: 409 },
    );
  }
  const proceso = enCartera.tipo === 'UNO' ? enCartera.proceso : undefined;
  if (!proceso) {
    // No es de la cartera: puede ser una oportunidad detectada de la cola de fichas (paso 4).
    const busqueda = oportunidadParaFicha(base, nomenclatura, contexto?.entidad ?? null);
    if (busqueda.tipo === 'NINGUNA') {
      return NextResponse.json(
        { error: `«${nomenclatura}» no está ni en la cartera ni entre las oportunidades detectadas.` },
        { status: 404 },
      );
    }
    if (busqueda.tipo === 'VARIAS') {
      return NextResponse.json(
        {
          error: `La nomenclatura «${nomenclatura}» la usan varias entidades (${busqueda.entidades.join('; ')}). La ficha tiene que abrirse desde la fila del buscador para que la extensión sepa cuál es.`,
        },
        { status: 409 },
      );
    }
    const detalle = aplicarFichaAOportunidad(base, busqueda.oportunidad, analisis.hitos, {
      usuario: usuarioId, nomenclatura, cronograma, html_hash: html_hash ?? null, ahora: ahoraISO(), hoy: hoyLima(),
    });
    const presentacion = detalle.find((d) => d.tipo === 'PRESENTACION')?.despues ?? null;
    return NextResponse.json({
      ok: true,
      destino: 'OPORTUNIDAD',
      oportunidad_id: busqueda.oportunidad.id,
      nomenclatura: busqueda.oportunidad.nomenclatura,
      presentacion,
      detalle,
      fechas_actualizadas: detalle.filter((d) => d.clase === 'CAMBIO').length,
      fechas_nuevas: detalle.filter((d) => d.clase === 'NUEVA').length,
      fechas_iguales: detalle.filter((d) => d.clase === 'IGUAL').length,
      etapas_no_reconocidas: analisis.desconocidas,
    });
  }

  const hoy = hoyLima();
  const ahora = ahoraISO();
  const cfg = leerConfiguracion(base);
  const datosFuente: DatosFuente = { fuente: 'FICHA_SEACE', campos: {}, hitos: analisis.hitos };

  const resultado = base.transaction(() => {
    const captura = base
      .prepare(
        `INSERT INTO capturas_ficha (proceso_id, capturado_en, usuario, nomenclatura, cronograma, html_hash, cambios)
         VALUES (?, ?, ?, ?, ?, ?, 0)`,
      )
      .run(proceso.id, ahora, usuarioId, nomenclatura, JSON.stringify(cronograma), html_hash ?? null);

    const rDiff = aplicarFuente(base, proceso.id, datosFuente, { autor: usuarioId, hoy });
    // Cambio real = una fecha que la plataforma ya tenía y que la ficha modificó. Las fechas que la plataforma
    // todavía no tenía y las que coinciden se informan aparte, pero no cuentan como cambio.
    const actualizadas = rDiff.detalle.filter((d) => d.clase === 'CAMBIO' || d.clase === 'DIFERENCIA').length;
    recalcular(base, proceso.id, hoy, cfg);
    // La ficha leída por una persona es el cronograma vigente: el aviso de «cronograma cambiado» queda
    // apagado, aunque la misma lectura haya movido fechas. Lo que movió lo dice el aviso de la lectura
    // en la plataforma (core/cartera/lecturas.ts) y, para el resto, las notificaciones.
    escribirSistema(base, proceso.id, { revision_pendiente: 0, motivo_revision: null, ultima_revision_ficha: ahora, cambio_cronograma_en: null });

    // La ficha es una fuente: la lectura se registra como CAMBIO con la persona que la abrió como autora.
    registrarHistorial(base, {
      autor: usuarioId,
      proceso_id: proceso.id,
      campo: 'captura_ficha',
      valor_nuevo: `Ficha del SEACE revisada: ${analisis.hitos.length} fechas leídas, ${actualizadas} ${actualizadas === 1 ? 'cambiada' : 'cambiadas'}`,
      tipo: 'CAMBIO',
    });
    base.prepare('UPDATE capturas_ficha SET cambios = ? WHERE id = ?').run(actualizadas, captura.lastInsertRowid);
    // El reinicio se anota una sola vez: si la última anotación es idéntica, la lectura repetida no la duplica.
    if (reinicio) {
      const ultima = base
        .prepare(`SELECT valor_nuevo FROM historial WHERE proceso_id = ? AND campo = 'reinicio' ORDER BY id DESC LIMIT 1`)
        .get(proceso.id) as { valor_nuevo: string } | undefined;
      if (ultima?.valor_nuevo !== reinicio.texto) {
        registrarHistorial(base, { autor: usuarioId, proceso_id: proceso.id, campo: 'reinicio', valor_nuevo: reinicio.texto, tipo: 'CAMBIO' });
      }
    }
    return rDiff;
  })();

  return NextResponse.json({
    ok: true,
    proceso_id: proceso.id,
    nomenclatura: proceso.nomenclatura,
    cambios: resultado.cambios,
    fechas_actualizadas: resultado.detalle.filter((d) => d.clase === 'CAMBIO' || d.clase === 'DIFERENCIA').length,
    fechas_nuevas: resultado.detalle.filter((d) => d.clase === 'NUEVA').length,
    fechas_iguales: resultado.detalle.filter((d) => d.clase === 'IGUAL').length,
    detalle: resultado.detalle,
    diferencias: resultado.diferencias,
    cronograma_cambio: resultado.cronograma_cambio,
    etapas_no_reconocidas: analisis.desconocidas,
    reinicio: reinicio?.texto ?? null,
    bases_integradas: reinicio?.basesIntegradas ?? false,
    advertencia: proceso.decision === 'DESCARTADO' ? 'Esta convocatoria está descartada en la cartera; la lectura se guardó igual.' : undefined,
  });
}
