import Link from 'next/link';
import { db } from '@/lib/db';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { diasHabiles, hoyLima } from '@/core/cartera/engine/deadlines';
import { tonoPaso } from '@/core/postulaciones/engine/tiempos';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { Avatar } from './Avatar';
import { SelectAuto } from './SelectAuto';
import { Checklist } from './Checklist';
import { detallePostulacion } from '@/core/postulaciones/db/consultas';
import { responsablesActivos } from '@/core/postulaciones/db/repo';
import { historialProceso } from '@/core/cartera/db/consultas';
import { fechasDelPlan } from '@/core/cartera/ficha';
import { describirCambio } from '@/components/cartera/FichaLateral';
import { BotonSeace, NOMBRE_DECISION, fechaCorta, faltanTexto, fechaHora, fechaPeru, soles } from '@/components/cartera/ui';
import { cambiarResponsable, corregirPaso, guardarPostulacion, moverPaso } from '@/app/(plataforma)/postulaciones/acciones';
import { CampoMonto } from '@/components/ui/CampoMonto';
import { FormAccion } from '@/components/FormAccion';

const RESULTADOS: [string, string][] = [
  ['', 'Sin resultado todavía'],
  ['GANO', 'Ganó el cliente'],
  ['NO_GANO', 'No ganó'],
  ['DESCALIFICADO_ERROR_FORMAL', 'Descalificada por error formal'],
  ['DESIERTO', 'Desierto'],
  ['NULO', 'Nulo'],
];

const ESTADO: Record<string, { texto: string; clase: string }> = {
  PENDIENTE: { texto: 'Pendiente', clase: 'bg-stone-100 text-stone-500' },
  EN_CURSO: { texto: 'En curso', clase: 'bg-[var(--acento-suave)] text-[var(--acento)]' },
  TERMINADO: { texto: 'Terminado', clase: 'bg-[var(--verde-suave)] text-[var(--verde)]' },
  NO_APLICA: { texto: 'No aplica', clase: 'bg-stone-50 text-stone-400' },
};

const TONO_DIAS: Record<string, string> = {
  VERDE: 'bg-[var(--verde-suave)] text-[var(--verde)]',
  AMBAR: 'bg-[var(--ambar-suave)] text-[var(--ambar)]',
  ROJO: 'bg-[var(--rojo-suave)] text-[var(--rojo)]',
  NEUTRO: 'bg-stone-100 text-stone-600',
};

const paraInput = (iso: string | null) =>
  iso ? new Date(new Date(iso).getTime() - 5 * 3600_000).toISOString().slice(0, 16) : '';

export async function FichaPostulacion({ procesoId, cerrarHref }: { procesoId: string; cerrarHref: string }) {
  const base = db();
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const d = detallePostulacion(base, procesoId, hoy, cfg.feriadosSet);
  if (!d) return null;
  const proceso = base.prepare('SELECT nomenclatura, entidad, objeto, decision FROM procesos WHERE id = ?').get(procesoId) as {
    nomenclatura: string | null;
    entidad: string | null;
    objeto: string | null;
    decision: string;
  };
  const presentacion = (
    base.prepare(`SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = 'PRESENTACION'`).get(procesoId) as { fecha: string } | undefined
  )?.fecha;
  const faltan = presentacion && presentacion >= hoy ? diasHabiles(hoy, presentacion, cfg.feriadosSet) : null;
  // Los pasos 1 y 2 ya están hechos al preparar la propuesta; los que no aplican, o que dependen de ganar, no se muestran.
  // Los pasos 8 a 12 (firma, expediente, supervisión, ejecución y cierre) solo cuentan si el cliente ganó
  // o si el paso ya se empezó; mientras se prepara la propuesta no corresponde mostrarlos.
  d.pasos = d.pasos.filter(
    (p) =>
      p.paso.numero >= 3 &&
      p.paso.estado !== 'NO_APLICA' &&
      (p.paso.numero <= 7 || p.paso.estado !== 'PENDIENTE' || d.postulacion.situacion === 'GANADA'),
  );
  const terminados = d.pasos.filter((p) => p.paso.estado === 'TERMINADO').length;
  const aplicables = d.pasos.filter((p) => p.paso.estado !== 'NO_APLICA').length;

  return (
    <>
      <Link href={cerrarHref} scroll={false} aria-label="Cerrar" className="fixed inset-0 z-30 bg-[var(--marino)]/25 backdrop-blur-[2px]" />
      <aside aria-label="Ficha de la postulación" className="fixed inset-y-0 right-0 z-40 w-full max-w-3xl overflow-y-auto bg-[var(--fondo)] shadow-2xl">
        <header className="sticky top-0 z-10 border-b border-[var(--borde)] bg-white/90 px-6 py-5 backdrop-blur">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="line-clamp-2 text-xl font-bold leading-snug text-[var(--marino)]">{tituloConvocatoria(proceso?.objeto) ?? proceso?.nomenclatura ?? procesoId}</h2>
              <p className="mt-0.5 truncate text-sm text-[var(--suave)]">
                {proceso?.nomenclatura} · {proceso?.entidad}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <BotonSeace nomenclatura={proceso?.nomenclatura ?? null} compacto />
              <Link href={cerrarHref} scroll={false} className="rounded-lg px-3 py-1.5 text-sm text-[var(--suave)] hover:bg-stone-100">
                Cerrar ✕
              </Link>
            </div>
          </div>
          <div className="mt-4 flex gap-1" role="img" aria-label={`${terminados} de ${aplicables} pasos terminados`}>
            {d.pasos.map((p) => (
              <span
                key={p.paso.numero}
                title={`${p.paso.numero}. ${p.catalogo.nombre}`}
                className={`h-1.5 flex-1 rounded-full ${
                  p.paso.estado === 'TERMINADO' ? 'bg-[var(--marino)]' : p.paso.estado === 'EN_CURSO' ? 'bg-[var(--marino)]/45' : p.paso.estado === 'NO_APLICA' ? 'bg-stone-100' : 'bg-stone-200'
                }`}
              />
            ))}
          </div>
          <p className="mt-2 text-xs text-[var(--suave)]">
            {terminados} de {aplicables} pasos terminados
            {presentacion ? ` · presentación ${fechaCorta(presentacion)}${faltan !== null ? ` (${faltanTexto(faltan)})` : ''}` : ''}
            {d.total !== null ? ` · ${d.total} ${d.total === 1 ? 'día hábil' : 'días hábiles'} desde la decisión` : ' · sin decisión de postular todavía'}
          </p>
        </header>

        <div className="px-6 py-5">
          <PasosPostulacion procesoId={procesoId} />
        </div>
      </aside>
    </>
  );
}

/** Los pasos de una propuesta, del primero hasta el cierre del contrato, con sus tareas y fechas. */
/**
 * El cuerpo de la etapa: acordeón en la lista, abierto de par en par cuando se mira una sola.
 *
 * En la lista el acordeón evita una pared de checklists; en la página de la convocatoria el riel ya
 * eligió qué etapa se mira, así que esconderla detrás de un «Detalle del paso» sería pedir un clic
 * para ver lo único que la pantalla vino a mostrar.
 */
function Cuerpo({ abierto, enCurso, children }: { abierto: boolean; enCurso: boolean; children: React.ReactNode }) {
  if (abierto) return <div className="mt-4 space-y-3 border-t border-[var(--borde)] pt-4 text-sm">{children}</div>;
  return (
    <details open={enCurso} className="group/det mt-3 border-t border-[var(--borde)] pt-3">
      <summary className="cursor-pointer select-none text-sm text-[var(--acento)] hover:underline">Detalle del paso</summary>
      <div className="mt-3 space-y-3 text-sm">{children}</div>
    </details>
  );
}

export async function PasosPostulacion({
  procesoId,
  mostrarSiSeGana = false,
  soloPaso,
}: {
  procesoId: string;
  mostrarSiSeGana?: boolean;
  /** Dibuja una sola etapa, abierta y sin acordeón: es la vista de la convocatoria con su riel arriba. */
  soloPaso?: number;
}) {
  const base = db();
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const d = detallePostulacion(base, procesoId, hoy, cfg.feriadosSet);
  if (!d) return null;
  const conGanados = mostrarSiSeGana;
  const proceso = base.prepare('SELECT nomenclatura, entidad, objeto, decision FROM procesos WHERE id = ?').get(procesoId) as {
    nomenclatura: string | null;
    entidad: string | null;
    objeto: string | null;
    decision: string;
  };
  const responsables = responsablesActivos(base);
  const revisionQc = (base.prepare('SELECT id FROM qc_revisiones WHERE postulacion_id = ? ORDER BY creado_en DESC LIMIT 1').get(d.postulacion.id) as { id: string } | undefined)?.id;
  const historial = historialProceso(base, procesoId, 60).filter((h) => h.campo?.startsWith('paso.'));
  const presentacion = (
    base.prepare(`SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = 'PRESENTACION'`).get(procesoId) as { fecha: string } | undefined
  )?.fecha;
  const faltan = presentacion && presentacion >= hoy ? diasHabiles(hoy, presentacion, cfg.feriadosSet) : null;
  // Los pasos 1 y 2 ya están hechos al preparar la propuesta; los que no aplican, o que dependen de ganar, no se muestran.
  // Los pasos 8 a 12 (firma, expediente, supervisión, ejecución y cierre) solo cuentan si el cliente ganó
  // o si el paso ya se empezó; mientras se prepara la propuesta no corresponde mostrarlos.
  d.pasos = d.pasos.filter(
    (p) =>
      p.paso.numero >= 3 &&
      p.paso.estado !== 'NO_APLICA' &&
      (p.paso.numero <= 7 || p.paso.estado !== 'PENDIENTE' || d.postulacion.situacion === 'GANADA' || conGanados),
  );
  if (soloPaso !== undefined) d.pasos = d.pasos.filter((p) => p.paso.numero === soloPaso);
  const sola = soloPaso !== undefined;
  const sel = 'rounded-full border border-[var(--borde)] bg-white px-3 py-1.5 text-sm outline-none focus:border-[var(--acento)]';
  const campo = 'rounded-xl border border-[var(--borde)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--acento)]';

  const nombresPasos = new Map(d.pasos.map((x) => [x.paso.numero, x.catalogo.nombre]));
  const plan = fechasDelPlan(base, d.postulacion.id, presentacion ?? null, cfg.feriadosSet);
  const buenaPro = (base.prepare(`SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = 'BUENA_PRO'`).get(procesoId) as { fecha: string } | undefined)?.fecha;
  const fechaMeta = (n: number): string | null => (n === 6 ? (presentacion ?? plan.get(6) ?? null) : n === 7 ? (buenaPro ?? null) : (plan.get(n) ?? null));
  const ganada = d.postulacion.situacion === 'GANADA';
  return (
        <div className="space-y-5">
          <ol className={sola ? '' : 'space-y-3'}>
            {d.pasos.map((p) => {
              const e = ESTADO[p.paso.estado]!;
              const definido = p.responsable !== 'Por definir';
              const tono = TONO_DIAS[tonoPaso(p.dias, faltan)]!;
              return (
                <li key={p.paso.numero} className={`panel ${sola ? 'p-6' : 'p-4'} ${p.paso.estado === 'NO_APLICA' || (p.paso.numero >= 8 && !ganada) ? 'opacity-60' : ''}`}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                        p.paso.estado === 'TERMINADO' ? 'bg-[var(--marino)] text-white' : 'bg-[var(--acento-suave)] text-[var(--acento)]'
                      }`}
                    >
                      {p.paso.estado === 'TERMINADO' ? '✓' : p.paso.numero}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[var(--marino)]">{p.catalogo.nombre}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                        <span className={`rounded-md px-2 py-0.5 ${e.clase}`}>{e.texto}</span>
                        {p.paso.numero >= 8 && !ganada && <span className="text-[var(--suave)]">si se gana</span>}
                        {p.paso.estado !== 'TERMINADO' && fechaMeta(p.paso.numero) && (
                          <span className={fechaMeta(p.paso.numero)! < hoy ? 'font-medium text-[var(--rojo)]' : 'text-[var(--suave)]'}>
                            {p.paso.numero === 6 ? 'enviar hasta el' : p.paso.numero === 7 ? 'buena pro el' : 'para el'} {fechaCorta(fechaMeta(p.paso.numero)!)}
                          </span>
                        )}
                        {p.paso.estado === 'EN_CURSO' && p.dias !== null && (
                          <span className={`rounded-md px-2 py-0.5 font-medium ${tono}`}>
                            {p.dias === 1 ? '1 día hábil abierto' : `${p.dias} días hábiles abierto`}
                          </span>
                        )}
                        {p.paso.estado === 'TERMINADO' && p.dias !== null && (
                          <span className="text-[var(--suave)]">{p.dias === 1 ? '1 día hábil' : `${p.dias} días hábiles`}</span>
                        )}
                      </div>
                    </div>
                    <FormAccion accion={cambiarResponsable} className="flex items-center gap-2">
                      <input type="hidden" name="postulacion" value={d.postulacion.id} />
                      <input type="hidden" name="numero" value={p.paso.numero} />
                      <Avatar nombre={p.responsable} definido={definido} />
                      <SelectAuto name="responsable" defaultValue={p.paso.responsable_nombre ?? (p.responsable === 'Por definir' ? '' : p.responsable)} label={`Responsable del paso ${p.paso.numero}`} className={sel}>
                        <option value="">Por definir</option>
                        {[...new Set([...responsables, ...(p.responsable === 'Por definir' ? [] : [p.responsable])])].map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </SelectAuto>
                    </FormAccion>
                  </div>

                  {sola &&
                    (() => {
                      const vivas = p.actividades.filter((a) => !a.no_aplica_en && !a.esTitulo);
                      const hechas = vivas.filter((a) => a.hecha_en).length;
                      if (vivas.length === 0) return null;
                      return (
                        <div className="mt-4 flex items-center gap-3">
                          <span className="h-[5px] flex-1 overflow-hidden rounded-full bg-[var(--borde)]">
                            <span
                              className={`block h-full rounded-full ${hechas === vivas.length ? 'bg-[var(--verde)]' : 'bg-[var(--acento)]'}`}
                              style={{ width: `${Math.round((hechas / vivas.length) * 100)}%` }}
                            />
                          </span>
                          <span className="text-xs tabular-nums text-[var(--suave)]">
                            {hechas} de {vivas.length}
                          </span>
                        </div>
                      );
                    })()}

                  {p.paso.estado !== 'NO_APLICA' && !(p.paso.numero >= 8 && !ganada) && (
                    <Cuerpo abierto={sola} enCurso={p.paso.estado === 'EN_CURSO'}>
                        {p.paso.numero === 6 && (
                          <div className="rounded-lg bg-[var(--acento-suave)] px-3 py-2 text-xs">
                            {revisionQc ? (
                              <a href={`/control-calidad/${revisionQc}`} className="font-medium text-[var(--acento)] hover:underline">
                                Abrir el control de calidad documental de esta propuesta ({revisionQc})
                              </a>
                            ) : (
                              <a href={`/control-calidad/nueva?postulacion=${d.postulacion.id}`} className="font-medium text-[var(--acento)] hover:underline">
                                Iniciar el control de calidad documental de esta propuesta
                              </a>
                            )}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--suave)]">
                          <span>{p.paso.inicio ? `Inicio ${fechaHora(p.paso.inicio)}` : 'Sin iniciar'}</span>
                          {p.paso.fin && <span>Fin {fechaHora(p.paso.fin)}</span>}
                          {p.paso.estado === 'PENDIENTE' && (
                            <FormAccion accion={moverPaso}>
                              <input type="hidden" name="postulacion" value={d.postulacion.id} />
                              <input type="hidden" name="numero" value={p.paso.numero} />
                              <input type="hidden" name="accion" value="INICIAR" />
                              <button className="rounded-lg bg-[var(--marino)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--marino-2)]">Iniciar paso</button>
                            </FormAccion>
                          )}
                          {p.paso.estado === 'EN_CURSO' && (
                            <FormAccion accion={moverPaso}>
                              <input type="hidden" name="postulacion" value={d.postulacion.id} />
                              <input type="hidden" name="numero" value={p.paso.numero} />
                              <input type="hidden" name="accion" value="TERMINAR" />
                              <button className="rounded-lg bg-[var(--marino)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--marino-2)]">Terminar paso</button>
                            </FormAccion>
                          )}
                        </div>

                        <div>
                          {(() => {
                            const vivas = p.actividades.filter((a) => !a.no_aplica_en && !a.esTitulo);
                            const hechas = vivas.filter((a) => a.hecha_en).length;
                            return (
                              <p className="mb-1.5 flex flex-wrap items-baseline gap-x-2 text-sm">
                                <span className="font-semibold text-[var(--marino)]">Checklist del paso</span>
                                {vivas.length > 0 && (
                                  <span className="text-xs text-[var(--suave)]">
                                    {hechas} de {vivas.length} {hechas === vivas.length ? '· completo' : 'hechas'}
                                  </span>
                                )}
                              </p>
                            );
                          })()}
                          <Checklist
                            items={p.actividades}
                            postulacion={d.postulacion.id}
                            numero={p.paso.numero}
                            hoy={hoy}
                          />
                        </div>

                        {(
                          [
                            ['inicio', 'Cambiar fecha de inicio', p.paso.inicio],
                            ['fin', 'Cambiar fecha de término', p.paso.fin],
                          ] as [string, string, string | null][]
                        ).map(
                          ([parte, texto, valor]) =>
                            valor && (
                              <details key={parte}>
                                <summary className="cursor-pointer text-xs text-[var(--suave)] hover:underline">{texto}</summary>
                                <FormAccion accion={corregirPaso} className="mt-2 flex flex-wrap items-end gap-2 text-xs">
                                  <input type="hidden" name="postulacion" value={d.postulacion.id} />
                                  <input type="hidden" name="numero" value={p.paso.numero} />
                                  <input type="hidden" name="parte" value={parte} />
                                  <input type="datetime-local" name="fecha" defaultValue={paraInput(valor)} className={`${campo} py-1.5 text-xs`} />
                                  <input name="motivo" placeholder="Motivo del cambio" required minLength={3} className={`${campo} flex-1 py-1.5 text-xs`} />
                                  <button className="rounded-lg border border-[var(--borde)] px-4 py-1.5 hover:bg-[var(--acento-suave)]">Guardar</button>
                                </FormAccion>
                              </details>
                            ),
                        )}
                    </Cuerpo>
                  )}
                </li>
              );
            })}
          </ol>

          <details className="panel p-4">
            <summary className="cursor-pointer text-sm font-semibold text-[var(--marino)]">Cliente, modalidad y resultado</summary>
            <FormAccion accion={guardarPostulacion} className="mt-3 space-y-3 text-sm">
              <input type="hidden" name="postulacion" value={d.postulacion.id} />
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-xs text-[var(--suave)]">Cliente postor</span>
                  <input name="cliente_postor" defaultValue={d.postulacion.cliente_postor ?? ''} className={`${campo} w-full`} />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-[var(--suave)]">Modalidad</span>
                  <select name="modalidad" defaultValue={d.postulacion.modalidad ?? ''} className={`${campo} w-full`}>
                    <option value="">Sin definir</option>
                    <option value="A">A · expediente y supervisión</option>
                    <option value="B">B · ejecución de obra</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-[var(--suave)]">Resultado</span>
                  <select name="resultado" defaultValue={d.postulacion.resultado ?? ''} className={`${campo} w-full`}>
                    {RESULTADOS.map(([v, t]) => (
                      <option key={v} value={v}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-[var(--suave)]">Monto adjudicado</span>
                  <CampoMonto name="monto_adjudicado" defaultValue={d.postulacion.monto_adjudicado} className={campo} />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs text-[var(--suave)]">Nota del resultado</span>
                <input name="resultado_nota" defaultValue={d.postulacion.resultado_nota ?? ''} className={`${campo} w-full`} />
              </label>
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--suave)]">
                  Decisión en la cartera: {NOMBRE_DECISION[proceso?.decision ?? ''] ?? proceso?.decision}
                  {d.postulacion.monto_adjudicado ? ` · ${soles(d.postulacion.monto_adjudicado, 'PEN')}` : ''}
                </span>
                <button className="rounded-lg bg-[var(--marino)] px-5 py-2 text-sm font-medium text-white hover:bg-[var(--marino-2)]">Guardar</button>
              </div>
            </FormAccion>
          </details>

          <section>
            <h3 className="mb-2 text-sm font-semibold text-[var(--marino)]">Historial de los pasos</h3>
            <ul className="space-y-1 text-xs text-[var(--suave)]">
              {historial.length === 0 && <li>Sin movimientos todavía.</li>}
              {historial.map((h) => (
                <li key={h.id}>
                  {describirCambio(h, nombresPasos)} · {h.autor === 'sistema' ? 'Sistema' : (h.autor_nombre ?? h.autor)}, {fechaHora(h.fecha)}
                </li>
              ))}
            </ul>
          </section>
        </div>
  );
}
