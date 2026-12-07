import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { obtenerProceso } from '@/core/cartera/db/repo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { diasHabiles, hoyLima } from '@/core/cartera/engine/deadlines';
import { veredictoDe, type ClaveFaltante } from '@/core/cartera/faltantes';
import { estadoRevision, FECHAS_CRONOGRAMA } from '@/core/cartera/cronograma';
import { estadoDe, motivoCierre, NOMBRE_ESTADO, NOMBRE_RESULTADO, RESULTADOS, TONO_ESTADO, type EstadoCartera } from '@/core/cartera/estado';
import { procesosElevados } from '@/core/cartera/acciones_seace';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { postulacionDe } from '@/core/postulaciones/db/repo';
import { vencidaSinGbo, type DecisionPersona } from '@/core/cartera/decision';
import { listarEmpresas, resumenPostor } from '@/core/repositorio/repo';
import { filas as filasDelPlantel, plantelDe } from '@/core/plantel/repo';
import { ListaTareas } from '@/components/postulaciones/ListaTareas';
import { BloquePostor } from '@/components/cartera/BloquePostor';
import { BotonSeace, HITO_CORTO, faltanTexto, fechaCorta, fechaHora, soles } from '@/components/cartera/ui';
import { BotonEnvio } from '@/components/BotonEnvio';
import { FormAccion } from '@/components/FormAccion';
import { CampoMonto } from '@/components/ui/CampoMonto';
import { Chip } from '@/components/ui/Boton';
import { claseBoton } from '@/components/ui/estilos';
import { anotarResultado, corregirCronograma, decidir, fichaConfirmada } from '@/app/(plataforma)/convocatorias/acciones';

/**
 * La convocatoria, con página propia.
 *
 * A la izquierda lo que se hace: el estado con sus botones, el resultado cuando ya se presentó y la
 * lista de tareas de la propuesta. A la derecha lo que hay que saber mientras se hace: el
 * cronograma, con quién se presenta y el plantel.
 *
 * El estado es uno solo (`estado.ts`) y el panel lo dice siempre, también cuando está cerrada: antes
 * los botones se escondían al tomarla y una cerrada no se veía como tal.
 */

const EXPLICACION: Record<Exclude<EstadoCartera, 'CERRADA'>, string> = {
  POR_REVISAR:
    'Nadie tomó todavía esta convocatoria y nadie está obligado a evaluarla. «Preparar propuesta» la pasa a preparación con la lista de tareas; «Descartar» la manda al histórico. Si GBO no la toma, la convocatoria pasa sola al histórico una semana después de la presentación.',
  PREPARANDO: 'GBO prepara la propuesta. El día después de la presentación, la convocatoria pasa sola a Presentada.',
  PRESENTADA: 'La convocatoria se dio por presentada el día después de la fecha de presentación. Si GBO no llegó a presentarla, hay que descartarla con «No se presentó: descartar».',
};

/** Cada botón lleva el nombre de lo que hace, y el de «Volver a evaluar» el del estado al que vuelve. */
const TEXTO_DECISION: Record<DecisionPersona, string> = {
  PARTICIPAR: 'Preparar propuesta',
  POR_REVISAR: 'Volver a evaluar',
  DESCARTADO: 'Descartar',
};

/**
 * Qué botones se ofrecen. El del estado vigente no se muestra: un botón que no hace nada sólo
 * confunde. Una presentada sólo se corrige a descartada (`decidirProceso` rechaza lo demás), y una
 * cerrada que ya terminó no vuelve a Por evaluar porque la pasada de 15 minutos la cerraría otra
 * vez; «Preparar propuesta» sí, porque dice que GBO la presentó.
 */
function accionesDe(estado: EstadoCartera, presentada: boolean, terminada: boolean): DecisionPersona[] {
  if (presentada) return ['DESCARTADO'];
  if (estado === 'POR_REVISAR') return ['PARTICIPAR', 'DESCARTADO'];
  if (estado === 'PREPARANDO') return ['POR_REVISAR', 'DESCARTADO'];
  if (estado === 'CERRADA') return terminada ? ['PARTICIPAR'] : ['PARTICIPAR', 'POR_REVISAR'];
  return [];
}

export default async function ConvocatoriaPagina({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const base = db();
  const p = obtenerProceso(base, id);
  if (!p) notFound();

  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const v = veredictoDe(base, id, hoy);
  const revision = estadoRevision(base, id, hoy, cfg.feriadosSet);
  const revisadaHoy = revision.ultima !== null && revision.ultima.slice(0, 10) >= hoy;
  const hitos = new Map(
    (base.prepare('SELECT tipo, fecha FROM hitos WHERE proceso_id = ?').all(id) as { tipo: string; fecha: string | null }[]).map((h) => [h.tipo, h.fecha]),
  );
  const presentacion = hitos.get('PRESENTACION') ?? null;
  const faltan = presentacion && presentacion >= hoy ? diasHabiles(hoy, presentacion, cfg.feriadosSet) : null;
  const postor = resumenPostor(base, id);
  const empresas = listarEmpresas(base);
  const plantel = plantelDe(base, id);
  const puestos = plantel ? filasDelPlantel(base, plantel.id) : [];
  const porCubrir = puestos.filter((f) => !f.persona).length;
  const post = postulacionDe(base, id);
  const estado = estadoDe(p.decision, p.cerrado_en);
  const elevada = procesosElevados(base).has(id);
  const presentada = p.decision === 'PRESENTADO';
  const terminada = estado === 'CERRADA' && !presentada && vencidaSinGbo(base, id, hoy);
  // Con resultado ya no hay nada que decidir: `decidirProceso` lo rechazaría.
  const acciones = post?.resultado ? [] : accionesDe(estado, presentada, terminada);
  const explicacion =
    estado === 'CERRADA'
      ? presentada
        ? post?.resultado
          ? 'La propuesta se presentó y el proceso terminó.'
          : 'La convocatoria se cerró sin resultado anotado: pasó la buena pro o el registro cerró el proceso. Si se sabe en qué terminó, se anota en el recuadro Resultado; si GBO no llegó a presentar la propuesta, se descarta con «No se presentó: descartar».'
        : terminada
          ? 'El proceso ya terminó en el registro o por fecha. Si GBO presentó la propuesta, «Preparar propuesta» reabre la convocatoria, que después pasa sola a Presentada.'
          : 'La convocatoria está en el histórico. «Preparar propuesta» o «Volver a evaluar» la devuelven a la cartera abierta.'
      : estado === 'PREPARANDO' && elevada
        ? 'GBO prepara la propuesta. La convocatoria está elevada al OECE: no pasa a Presentada hasta que haya pronunciamiento y una fecha nueva.'
        : EXPLICACION[estado];

  // Dónde lleva el botón principal del veredicto.
  const donde: Record<ClaveFaltante, string> = { EXPEDIENTE: '#tareas' };

  return (
    <div className="space-y-6">
      <Link href="/convocatorias" className="text-sm text-[var(--acento)] hover:underline">
        ← Cartera
      </Link>

      <header>
        <h1 className="max-w-[52ch] text-[27px] leading-snug font-bold text-[var(--marino)]">{tituloConvocatoria(p.objeto) ?? p.nomenclatura ?? p.id}</h1>
        <p className="mt-1.5 text-sm text-[var(--suave)]">
          {[p.nomenclatura, p.entidad, p.valor_referencial ? `Valor referencial ${soles(p.valor_referencial, p.moneda)}` : null].filter(Boolean).join(' · ')}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${TONO_ESTADO[estado]}`}>{NOMBRE_ESTADO[estado]}</span>
          {presentacion && (
            <Chip tono={estado !== 'CERRADA' && faltan !== null && faltan <= 3 ? 'rojo' : 'neutro'}>
              Se presenta el {fechaCorta(presentacion)}
              {faltan !== null ? ` · ${faltanTexto(faltan)}` : ''}
            </Chip>
          )}
          {p.cambio_cronograma_en && <Chip tono="ambar">Cronograma cambiado</Chip>}
          {revision.ultima ? <Chip>Ficha leída {fechaHora(revision.ultima)}</Chip> : <Chip tono="ambar">Ficha nunca leída</Chip>}
        </div>
      </header>

      {v.advertencias.map((a) => (
        <p key={a} className="panel border-l-[3px] border-l-[var(--ambar)] px-6 py-4 text-[var(--marino)]">
          {a}
        </p>
      ))}

      {v.texto && v.siguiente && (
        <section className="panel flex flex-wrap items-center gap-x-6 gap-y-3 border-l-[3px] border-l-[var(--ambar)] px-6 py-5">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-[var(--suave)]">Pendiente</p>
            <p className="mt-1 max-w-[60ch] text-[17px] leading-relaxed text-[var(--marino)]">{v.texto}</p>
          </div>
          <Link href={donde[v.siguiente.clave]} className={claseBoton('primario')}>
            {v.siguiente.accion}
          </Link>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start">
        <div className="space-y-5">
          <section id="decidir" className="panel scroll-mt-20 space-y-3 p-6">
            <h2 className="flex flex-wrap items-baseline gap-x-2 font-semibold text-[var(--marino)]">
              {NOMBRE_ESTADO[estado]}
              {estado === 'CERRADA' && <span className="text-sm font-normal text-[var(--suave)]">· {motivoCierre(p.decision, post?.resultado ?? null, p.etapa)}</span>}
            </h2>
            <p className="max-w-[70ch] text-sm text-[var(--suave)]">{explicacion}</p>
            {/* Presentada no se elige: la pone el sistema el día después de la presentación. */}
            {acciones.length > 0 && (
              <FormAccion accion={decidir} className="flex flex-wrap gap-2 pt-1">
                <input type="hidden" name="id" value={id} />
                {acciones.map((valor) => (
                  <BotonEnvio key={valor} name="decision" value={valor} enCurso="Guardando…" className={claseBoton(valor === 'PARTICIPAR' ? 'primario' : 'secundario')}>
                    {presentada ? 'No se presentó: descartar' : TEXTO_DECISION[valor]}
                  </BotonEnvio>
                ))}
              </FormAccion>
            )}
          </section>

          {presentada && (
            <section id="resultado" className="panel scroll-mt-20 space-y-3 p-6">
              <h2 className="font-semibold text-[var(--marino)]">Resultado</h2>
              <p className="text-sm text-[var(--suave)]">
                {post?.resultado
                  ? `${NOMBRE_RESULTADO[post.resultado as keyof typeof NOMBRE_RESULTADO] ?? post.resultado}${post.monto_adjudicado ? ` por ${soles(post.monto_adjudicado, p.moneda)}` : ''}${post.resultado_fuente === 'SEACE' ? ', leído del SEACE' : ''}. Si está mal, se anota el correcto encima: el historial guarda los dos.`
                  : p.cerrado_en
                    ? 'Nadie anotó en qué terminó. El resultado se puede anotar todavía; la convocatoria sigue cerrada.'
                    : elevada
                      ? 'Todavía no hay resultado. La convocatoria está elevada al OECE: no se cierra sola mientras espera el pronunciamiento, y el resultado se anota aquí cuando salga.'
                      : 'Todavía no hay buena pro. Cuando salga, el resultado se anota aquí; si nadie lo anota, la convocatoria se cierra sola el día después de la buena pro y vuelve a abrirse si la buena pro se posterga.'}
              </p>
              <FormAccion accion={anotarResultado} confirmacion="Resultado anotado." className="space-y-3">
                <input type="hidden" name="id" value={id} />
                <div className="flex flex-wrap gap-2">
                  {RESULTADOS.map((r) => (
                    <label key={r} className="cursor-pointer">
                      <input type="radio" name="resultado" value={r} required defaultChecked={post?.resultado === r} className="peer sr-only" />
                      <span className="block rounded-lg border border-[var(--borde)] bg-white px-3.5 py-1.5 text-sm text-[var(--marino)] peer-checked:border-[var(--marino)] peer-checked:bg-[var(--marino)] peer-checked:text-white hover:bg-[var(--fondo)]">
                        {NOMBRE_RESULTADO[r]}
                      </span>
                    </label>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
                  <label className="space-y-1">
                    <span className="text-xs text-[var(--suave)]">Monto adjudicado, si GBO ganó</span>
                    <CampoMonto name="monto_adjudicado" defaultValue={post?.monto_adjudicado} className="w-full rounded-lg border border-[var(--borde)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--acento)]" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs text-[var(--suave)]">Nota</span>
                    <input name="nota" defaultValue={post?.resultado_nota ?? ''} maxLength={500} className="w-full rounded-lg border border-[var(--borde)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--acento)]" />
                  </label>
                </div>
                <BotonEnvio enCurso="Guardando…" className={claseBoton('primario')}>
                  Anotar el resultado
                </BotonEnvio>
              </FormAccion>
            </section>
          )}

          {/* Sólo en preparación o presentada: el flujo anterior abrió propuestas para procesos que hoy están
              «Por evaluar», y esas filas no deben aparecer como una lista vacía. */}
          {(p.decision === 'PARTICIPAR' || presentada) && (
            <div id="tareas" className="scroll-mt-20">
              <ListaTareas procesoId={id} />
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <section id="cronograma" className="panel scroll-mt-20 p-5">
            <h2 className="text-sm font-semibold text-[var(--marino)]">Cronograma</h2>
            <dl className="mt-2">
              {FECHAS_CRONOGRAMA.map((tipo) => (
                <div key={tipo} className="flex items-baseline gap-3 py-1 text-sm">
                  <dt className="w-28 shrink-0 text-[var(--suave)]">{HITO_CORTO[tipo]}</dt>
                  <dd className="font-medium tabular-nums text-[var(--marino)]">{hitos.get(tipo) ? fechaCorta(hitos.get(tipo)!) : 'Por confirmar'}</dd>
                </div>
              ))}
            </dl>
            {/* Estas fechas sólo son ciertas si alguien leyó la ficha del SEACE, así que el botón vive
                junto a ellas, con la razón al lado. */}
            <div className="mt-3 space-y-2.5 border-t border-[var(--borde)] pt-3">
              {!revisadaHoy && (
                <p className="text-xs text-[var(--suave)]">
                  {p.cambio_cronograma_en
                    ? 'El SEACE movió el cronograma y las fechas nuevas todavía no se confirmaron.'
                    : revision.ultima
                      ? `Son las fechas de la última lectura de la ficha, del ${fechaHora(revision.ultima)}. El cronograma vigente sólo está en el SEACE.`
                      : `Nadie leyó todavía la ficha del SEACE. Estas fechas vienen ${p.creado_por === 'sistema' && !p.origen_migracion ? 'de los datos abiertos' : 'del Excel o de quien la registró'} y pueden no ser las vigentes.`}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {p.nomenclatura && <BotonSeace nomenclatura={p.nomenclatura} tono={revisadaHoy ? 'secundario' : 'primario'} texto="Actualizar fechas en el SEACE" compacto />}
                {p.cambio_cronograma_en && (
                  <FormAccion accion={fichaConfirmada} confirmacion="Confirmado." className="contents">
                    <input type="hidden" name="id" value={id} />
                    <BotonEnvio enCurso="…" className={claseBoton('secundario', 'compacto')}>
                      Confirmar las fechas
                    </BotonEnvio>
                  </FormAccion>
                )}
              </div>
              {/* Lo registrado a mano no tiene ficha de donde leer: sus fechas sólo se corrigen aquí. */}
              <details open={!p.nomenclatura || p.origen === 'MANUAL'}>
                <summary className="cursor-pointer text-xs font-medium text-[var(--acento)] hover:underline">Corregir las fechas</summary>
                <FormAccion accion={corregirCronograma} className="mt-2.5 space-y-2">
                  <input type="hidden" name="id" value={id} />
                  {FECHAS_CRONOGRAMA.map((tipo) => (
                    <label key={tipo} className="flex items-center gap-3 text-sm">
                      <span className="w-28 shrink-0 text-[var(--suave)]">{HITO_CORTO[tipo]}</span>
                      <input
                        type="date"
                        name={tipo}
                        defaultValue={hitos.get(tipo)?.slice(0, 10) ?? ''}
                        className="rounded-lg border border-[var(--borde)] bg-white px-2 py-1 text-sm outline-none focus:border-[var(--acento)]"
                      />
                    </label>
                  ))}
                  <BotonEnvio enCurso="Guardando…" className={claseBoton('primario', 'compacto')}>
                    Guardar las fechas
                  </BotonEnvio>
                </FormAccion>
              </details>
            </div>
          </section>

          <section id="postor" className="panel overflow-hidden">
            <BloquePostor proceso={id} p={postor} empresas={empresas} editable />
          </section>

          <section className="panel p-5">
            <h2 className="text-sm font-semibold text-[var(--marino)]">Plantel</h2>
            <p className="mt-1.5 text-sm text-[var(--suave)]">
              {!plantel
                ? 'Sin plantel armado.'
                : porCubrir > 0
                  ? `${porCubrir} de ${puestos.length} ${puestos.length === 1 ? 'puesto' : 'puestos'} sin cubrir.`
                  : `Los ${puestos.length} puestos están cubiertos.`}
            </p>
            <Link href={plantel ? `/plantel/${plantel.id}` : `/plantel?proceso=${id}`} className={claseBoton('secundario', 'compacto', 'mt-3')}>
              {plantel ? 'Abrir el plantel' : 'Armar el plantel'}
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
