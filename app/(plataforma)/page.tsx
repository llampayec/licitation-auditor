import Link from 'next/link';
import { db } from '@/lib/db';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { esHabil, hoyLima, sumarDias } from '@/core/cartera/engine/deadlines';
import { cuando as cuandoDe, diaLargo, diaSinMes as diaCorto, mesLargo, mismoMes, numeroDia } from '@/core/formato/fecha';
import { CORTO, centroDeControl, type AccionHoy, type EventoCalendario, type PlanPropuesta, type ProximoSinPropuesta } from '@/core/centro/plan';
import { Avatar } from '@/components/postulaciones/Avatar';
import { BotonEnvio } from '@/components/BotonEnvio';
import { FichaProceso } from '@/components/cartera/FichaProceso';
import { FichaOportunidad } from '@/components/oportunidades/FichaOportunidad';
import { enlaceSeace } from '@/components/cartera/ui';
import { listarEmpresas, resumenPostor, type ResumenPostor } from '@/core/repositorio/repo';
import { BloquePostor } from '@/components/cartera/BloquePostor';
import { postulacionDe, responsablesActivos } from '@/core/postulaciones/db/repo';
import { decidir } from './convocatorias/acciones';
import { decidirOportunidad } from './oportunidades/acciones';
import { MOTIVOS_DESCARTE } from '@/core/postulaciones/db/schema';
import { ultimaBusqueda } from '@/core/postulaciones/engine/diaria';
import { FechaDiscreta } from '@/components/centro/FechaDiscreta';
import { DineroPostulado } from '@/components/centro/DineroPostulado';
import { dineroPostulado } from '@/core/centro/dinero';
import { NOMBRE_CATEGORIA, estadoSeace } from '@/core/cartera/acciones_seace';
import { estadoRevision, fechasSeaceDe, lunesDe, type EstadoRevision } from '@/core/centro/plan';
import { buscarAhora, deshacer, fechaPaso, hecho, nuevaTarea, respuestaPresentacion } from './acciones-centro';
import { FormAccion } from '@/components/FormAccion';

export const dynamic = 'force-dynamic';


/** «Semana del 16 al 20 de noviembre» (o «del 30 de noviembre al 4 de diciembre»). */
const semanaTexto = (hoy: string) => {
  const l = lunesDe(hoy);
  const v = sumarDias(l, 4);
  return mismoMes(l, v)
    ? `Semana del ${numeroDia(l)} al ${numeroDia(v)} de ${mesLargo(v)}`
    : `Semana del ${numeroDia(l)} de ${mesLargo(l)} al ${numeroDia(v)} de ${mesLargo(v)}`;
};

/** Cómo se dice cuándo vence una acción, desde el punto de vista de hoy. */
const cuando = (vence: string, hoy: string) => (vence < hoy ? `venció el ${diaCorto(vence)}` : cuandoDe(vence, hoy, diaCorto));


export default async function CentroDeControl({ searchParams }: { searchParams: Promise<{ ficha?: string; op?: string; tarea?: string; falta?: string; s?: string; t?: string }> }) {
  const sp = await searchParams;
  const base = db();
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const c = centroDeControl(base, hoy, cfg);
  const dinero = dineroPostulado(base);

  // Las fechas por revisar de una propuesta en curso se actualizan en su propia tarjeta, no en «Por decidir».
  const enCurso = new Set([...c.planes.filter((p) => !p.vencida).map((p) => p.proceso), ...c.proximos.map((x) => x.proceso)]);
  const revisarHoy = new Set(c.revisarHoy);
  const todasDecisiones = c.decisiones.filter((d) => !(d.tipo === 'SEACE' && enCurso.has(d.id)));
  const oportunidades = todasDecisiones.filter((d) => d.tipo === 'OPORTUNIDAD');
  const ultima = ultimaBusqueda(base);
  const LIMITE_DECIDIR = 6;
  c.decisiones = todasDecisiones.slice(0, LIMITE_DECIDIR);
  c.decisionesOcultas = Math.max(0, todasDecisiones.length - LIMITE_DECIDIR);
  // Todo lo que vence en las próximas dos semanas, en una sola lista por fecha: propuestas en curso y convocatorias sin decidir.
  const lista = [
    ...c.planes.filter((pl) => !pl.vencida).map((pl) => ({ clave: pl.postulacion, fecha: pl.presentacion ?? '9999', plan: pl, proximo: null })),
    ...c.proximos.map((x) => ({ clave: x.proceso, fecha: x.primera, plan: null, proximo: x })),
  ].sort((a, b) => a.fecha.localeCompare(b.fecha));
  const urgentes = c.acciones.filter((a) => a.urgencia !== 'LUEGO');
  const seguimiento = c.acciones.filter((a) => a.tipo === 'BUENA_PRO');
  // La próxima presentación es la primera de todo lo que está en pantalla: propuestas en curso y convocatorias sin decidir.
  const proximaFecha = [
    ...c.planes.map((p) => p.presentacion),
    ...c.proximos.map((x) => x.fechas.find((f) => f.tipo === 'PRESENTACION')?.fecha ?? null),
  ]
    .filter((f): f is string => !!f && f >= hoy)
    .sort()[0];
  const atrasadas = c.acciones.filter((a) => a.urgencia === 'ATRASADA').length;
  const sinRespuesta = c.planes.filter((p) => p.vencida).length;

  // Frase del día: lo que hay, en lenguaje llano.
  const frase = [
    urgentes.length ? `${urgentes.length} ${urgentes.length === 1 ? 'tarea pendiente' : 'tareas pendientes'}${atrasadas ? `, ${atrasadas} ${atrasadas === 1 ? 'atrasada' : 'atrasadas'}` : ''}` : 'nada urgente por hacer',
    sinRespuesta ? `${sinRespuesta} ${sinRespuesta === 1 ? 'presentación' : 'presentaciones'} por confirmar` : null,
    oportunidades.length ? `${oportunidades.length} ${oportunidades.length === 1 ? "oportunidad detectada" : "oportunidades detectadas"}` : null,
    proximaFecha ? `la próxima presentación es ${cuandoDe(proximaFecha, hoy, (f) => `el ${diaLargo(f)}`)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // Revisión del día en el SEACE: una sola nota arriba en lugar de un chip rojo en cada tarjeta.
  const porRevisar = lista.filter(({ clave, plan: pl, proximo }) => {
    void clave;
    const proceso = pl ? pl.proceso : proximo!.proceso;
    return estadoRevision(base, proceso, hoy, cfg.feriadosSet).tono !== 'AZUL';
  }).length;

  // La lista se parte en tres para que lo de hoy no se pierda entre lo de dentro de dos semanas.
  const finDeSemana = sumarDias(hoy, 7);
  const grupos = [
    { titulo: 'Hoy', items: lista.filter((x) => x.fecha <= hoy) },
    { titulo: 'Esta semana', items: lista.filter((x) => x.fecha > hoy && x.fecha <= finDeSemana) },
    { titulo: 'Más adelante', items: lista.filter((x) => x.fecha > finDeSemana) },
  ].filter((g) => g.items.length > 0);

  const responsables = responsablesActivos(base);
  const empresas = listarEmpresas(base).map((e) => ({ id: e.id, nombre: e.nombre }));
  const postores = new Map(c.planes.map((p) => [p.proceso, resumenPostor(base, p.proceso)]));

  const vista = sp.s === 'calendario' ? 'calendario' : 'lista';
  const href = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (vista === 'calendario') p.set('s', 'calendario');
    for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/?${s}` : '/';
  };

  return (
    <div className="space-y-6">
      <header className="border-b border-[var(--borde)] pb-4">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 className="text-2xl font-semibold text-[var(--marino)]">{semanaTexto(hoy)}</h1>
          <p className="min-w-0 flex-1 text-sm text-[var(--suave)]">
            <span className="font-semibold text-[var(--marino)] first-letter:uppercase">Hoy {diaLargo(hoy)}:</span> {frase}.
          </p>
          {c.hechos.length > 0 && (
            <p className="text-sm font-semibold text-[var(--verde)]">
              {c.hechos.length} {c.hechos.length === 1 ? 'hecha hoy' : 'hechas hoy'}
            </p>
          )}
        </div>
        {(atrasadas > 0 || porRevisar > 0) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
            {atrasadas > 0 && (
              <span className="rounded-md bg-[var(--rojo-suave)] px-2 py-0.5 text-xs font-semibold text-[var(--rojo)]">
                {atrasadas} {atrasadas === 1 ? 'tarea atrasada' : 'tareas atrasadas'}
              </span>
            )}
            {porRevisar > 0 && (
              <span className="text-xs text-[var(--ambar)]">
                {porRevisar === lista.length
                  ? `Ninguna de las ${lista.length} convocatorias de esta lista se revisó hoy en el SEACE.`
                  : `${porRevisar} de ${lista.length} convocatorias de esta lista todavía no se revisan hoy en el SEACE.`}{' '}
                El botón para revisarlas está en cada ficha.
              </span>
            )}
          </div>
        )}
      </header>

      <DineroPostulado d={dinero} />

      <nav aria-label="Centro de control" className="flex flex-wrap items-center gap-1 rounded-xl bg-white p-1 text-sm shadow-[var(--sombra)] ring-1 ring-[var(--borde)] sm:inline-flex">
        {[
          ['lista', 'Próximas a vencer', '/'],
          ['calendario', 'Calendario', '/?s=calendario'],
        ].map(([id, texto, destino]) => (
          <Link key={id} href={destino!} aria-current={vista === id ? 'page' : undefined} className={`rounded-lg px-4 py-2 transition-colors ${vista === id ? 'bg-[var(--marino)] font-semibold text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`}>
            {texto}
          </Link>
        ))}
      </nav>

      {vista === 'calendario' ? (
        <Calendario c={c} hoy={hoy} feriados={cfg.feriadosSet} hrefFicha={(id) => href({ ficha: id })} />
      ) : (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* ------------------------------------------------------------------ Propuestas en curso */}
        <section aria-labelledby="t-hoy" className="space-y-4">
          <h2 id="t-hoy" className="flex items-baseline gap-2 text-sm font-semibold text-[var(--marino)]">
            Próximas a vencer <span className="font-normal text-[var(--suave)]">{lista.length}</span>
            <span className="ml-auto hidden font-normal text-[var(--suave)] sm:inline">las próximas dos semanas, por fecha</span>
          </h2>
          {lista.length === 0 && seguimiento.length === 0 && (
            <div className="panel p-8 text-center">
              <p className="text-lg font-semibold text-[var(--marino)]">Nada vence en las próximas dos semanas.</p>
              <p className="mt-1 text-sm text-[var(--suave)]">Cuando una convocatoria de la cartera tenga fechas cerca, aparece aquí.</p>
            </div>
          )}
          {grupos.map(({ titulo, items }, g) => (
              <div key={titulo} className="space-y-4">
                <h3 className="flex items-baseline gap-2 pt-1 text-xs font-semibold uppercase tracking-wide text-[var(--suave)]">
                  {titulo} <span className="font-normal normal-case tracking-normal">{items.length}</span>
                </h3>
                {items.map(({ clave, plan: pl, proximo }, i) =>
                  proximo ? (
                    <TarjetaProxima key={clave} x={proximo} hoy={hoy} abierta={g === 0 && i === 0} revisar={revisarHoy.has(proximo.proceso)} hrefFicha={href({ ficha: proximo.proceso })} empresas={empresas} />
                  ) : (
                    <TarjetaPropuesta
                      key={clave}
                      abierta={g === 0 && i === 0}
                      revisar={revisarHoy.has(pl!.proceso)}
                      plan={pl!}
                      acciones={c.acciones.filter((a) => a.postulacion === pl!.postulacion)}
                      hoy={hoy}
                      hrefFicha={href({ ficha: pl!.proceso })}
                      tareaAbierta={sp.tarea}
                      href={href}
                      postor={postores.get(pl!.proceso)!}
                      empresas={empresas}
                      responsables={responsables}
                    />
                  ),
                )}
              </div>
            ))}
          {sinRespuesta > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-[var(--ambar)]">¿Se presentaron? <span className="font-normal text-[var(--suave)]">{sinRespuesta}</span></h3>
              <ul className="panel divide-y divide-[var(--borde)] overflow-hidden">
                {c.planes.filter((pl) => pl.vencida).map((pl) => (
                  <li key={pl.postulacion} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-2.5">
                    <span className="w-14 shrink-0 text-xs text-[var(--suave)]">{diaCorto(pl.presentacion!)}</span>
                    <Link href={href({ ficha: pl.proceso })} scroll={false} className="min-w-0 flex-1 basis-64 truncate text-sm font-medium text-[var(--marino)] hover:underline">
                      {pl.convocatoria}
                    </Link>
                    <span className="flex gap-1.5">
                      <FormAccion accion={respuestaPresentacion}>
                        <input type="hidden" name="postulacion" value={pl.postulacion} />
                        <input type="hidden" name="presentada" value="si" />
                        <BotonEnvio enCurso="…" className="rounded-md bg-[var(--marino)] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[var(--marino-2)]">
                          Sí
                        </BotonEnvio>
                      </FormAccion>
                      <FormAccion accion={respuestaPresentacion}>
                        <input type="hidden" name="postulacion" value={pl.postulacion} />
                        <input type="hidden" name="presentada" value="no" />
                        <BotonEnvio enCurso="…" className="rounded-md border border-[var(--borde)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--marino)] hover:bg-[var(--fondo)]">
                          No
                        </BotonEnvio>
                      </FormAccion>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {seguimiento.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-[var(--marino)]">Presentadas, esperando la buena pro</h3>
              <ul className="panel divide-y divide-[var(--borde)] overflow-hidden">
                {seguimiento.map((a) => (
                  <FilaAccion key={a.clave} a={a} hoy={hoy} hrefFicha={href({ ficha: a.proceso })} hrefTarea={href({})} abierta={false} cerrarTarea={href({})} conConvocatoria />
                ))}
              </ul>
            </div>
          )}

          {c.hechos.length > 0 && (
            <div>
              <h3 className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-[var(--verde)]">
                Hecho hoy <span className="font-normal text-[var(--suave)]">{c.hechos.length}</span>
              </h3>
              <ul className="space-y-1">
                {c.hechos.map((h) => (
                  <li key={h.clave} className="flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--verde)] text-[11px] font-bold text-white" aria-hidden>
                      ✓
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[var(--suave)]">
                      <span className="text-[var(--texto)] line-through decoration-[var(--verde)]/50">{h.texto}</span> · {h.convocatoria}
                    </span>
                    <FormAccion accion={deshacer}>
                      <input type="hidden" name="tipo" value={h.tipo} />
                      <input type="hidden" name="postulacion" value={h.postulacion} />
                      <input type="hidden" name="paso" value={h.paso} />
                      {h.actividad && <input type="hidden" name="actividad" value={h.actividad} />}
                      <BotonEnvio enCurso="…" className="text-xs text-[var(--suave)] hover:text-[var(--acento)]">
                        Deshacer
                      </BotonEnvio>
                    </FormAccion>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* ------------------------------------------------------------------ Decidir */}
        <aside aria-labelledby="t-oportunidades" className="space-y-3">
          <h2 id="t-oportunidades" className="flex items-baseline gap-2 text-sm font-semibold text-[var(--marino)]">
            Oportunidades detectadas <span className="font-normal text-[var(--suave)]">{oportunidades.length}</span>
          </h2>
          <div className="panel flex items-center gap-3 px-4 py-3 text-xs text-[var(--suave)]">
            <p className="min-w-0 flex-1">
              {ultima ? (
                <>
                  Búsqueda {diaHora(ultima.en, hoy)}: SEACE {ultima.seace.error ? 'con error' : `${ultima.seace.nuevas} ${ultima.seace.nuevas === 1 ? 'nueva' : 'nuevas'}`}
                  {' · '}Obras por Impuestos {ultima.oxi.omitida ? 'sin clave de IA configurada' : ultima.oxi.error ? 'con error' : `${ultima.oxi.nuevas} ${ultima.oxi.nuevas === 1 ? 'nueva' : 'nuevas'}`}
                </>
              ) : (
                'La búsqueda diaria todavía no se ha ejecutado.'
              )}
            </p>
            <FormAccion accion={buscarAhora}>
              <BotonEnvio enCurso="Buscando…" className="shrink-0 rounded-lg border border-[var(--borde)] bg-white px-3 py-1.5 font-medium text-[var(--marino)] hover:bg-[var(--acento-suave)]">
                Buscar ahora
              </BotonEnvio>
            </FormAccion>
          </div>
          {(ultima?.seace.error || ultima?.oxi.error) && (
            <p className="px-1 text-[11px] text-[var(--ambar)]">{[ultima.seace.error && `SEACE: ${ultima.seace.error}`, ultima.oxi.error && `Obras por Impuestos: ${ultima.oxi.error}`].filter(Boolean).join(' · ')}</p>
          )}
          {oportunidades.length === 0 && <div className="panel p-5 text-sm text-[var(--suave)]">No hay oportunidades nuevas por revisar.</div>}
          {oportunidades.slice(0, 8).map((d) => (
            <article key={d.clave} className="panel p-4">
              <p className="text-xs font-semibold text-[var(--acento)]">
                {d.fuente === 'OXI' ? 'Obras por Impuestos' : 'SEACE'}
                {d.presentacion && <span className="font-normal text-[var(--suave)]"> · presenta {cuando(d.presentacion, hoy)}</span>}
              </p>
              <h3 className="mt-1 line-clamp-2 text-sm font-semibold text-[var(--marino)]">{d.titulo}</h3>
              <p className="mt-1 line-clamp-2 text-xs text-[var(--suave)]">{d.detalle}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <FormAccion accion={decidirOportunidad} className="flex gap-2">
                  <input type="hidden" name="id" value={d.id} />
                  <input type="hidden" name="volver" value="/" />
                  <BotonEnvio name="accion" value="POSTULAR" enCurso="…" className="rounded-lg bg-[var(--marino)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--marino-2)]">
                    Postular
                  </BotonEnvio>
                  <BotonEnvio name="accion" value="EVALUANDO" enCurso="…" className="rounded-lg border border-[var(--borde)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--marino)] hover:bg-[var(--acento-suave)]">
                    Evaluar
                  </BotonEnvio>
                </FormAccion>
                <details className="group/descartar">
                  <summary className="cursor-pointer list-none rounded-lg px-2 py-1.5 text-xs font-medium text-[var(--suave)] marker:hidden hover:text-[var(--rojo)] group-open/descartar:text-[var(--rojo)]">
                    Descartar
                  </summary>
                  <FormAccion accion={decidirOportunidad} className="mt-2 w-64 space-y-2 rounded-lg bg-[var(--fondo)] p-3 text-xs">
                    <input type="hidden" name="id" value={d.id} />
                    <input type="hidden" name="volver" value="/" />
                    <input type="hidden" name="accion" value="DESCARTAR" />
                    <label className="block text-[var(--suave)]">
                      Motivo
                      <select name="motivo" required defaultValue="" className="mt-1 block w-full rounded-md border border-[var(--borde)] bg-white px-2 py-1.5 text-xs text-[var(--texto)]">
                        <option value="" disabled>
                          Elija el motivo
                        </option>
                        {MOTIVOS_DESCARTE.map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                    </label>
                    <input name="nota" maxLength={300} placeholder="Detalle (opcional)" className="block w-full rounded-md border border-[var(--borde)] bg-white px-2 py-1.5 text-xs" />
                    <BotonEnvio enCurso="…" className="rounded-lg bg-[var(--rojo)] px-3 py-1.5 text-xs font-semibold text-white">
                      Descartar
                    </BotonEnvio>
                  </FormAccion>
                </details>
                {d.url && (
                  <a href={d.url} target="_blank" rel="noreferrer" className="ml-auto px-1 py-1.5 text-xs text-[var(--acento)] hover:underline">
                    Ver la fuente
                  </a>
                )}
                <Link href={href({ op: d.id })} scroll={false} className={`${d.url ? '' : 'ml-auto '}px-1 py-1.5 text-xs text-[var(--acento)] hover:underline`}>
                  Detalle
                </Link>
              </div>
            </article>
          ))}
          {oportunidades.length > 8 && (
            <Link href="/oportunidades" className="block px-1 text-sm text-[var(--acento)]">
              Ver las {oportunidades.length - 8} restantes
            </Link>
          )}
        </aside>
      </div>
      )}

      {sp.ficha && (
        <FichaProceso
          id={sp.ficha}
          cerrarHref={href({})}
          pestana={sp.t ?? (postulacionDe(base, sp.ficha) ? 'pasos' : 'datos')}
          pestanaHref={(t) => href({ ficha: sp.ficha, t })}
        />
      )}
      {sp.op && <FichaOportunidad id={sp.op} cerrarHref={href({})} faltaLinea={sp.falta === 'linea'} />}
    </div>
  );
}

function FilaAccion({ a, hoy, hrefFicha, hrefTarea, abierta, cerrarTarea, conConvocatoria }: { a: AccionHoy; hoy: string; hrefFicha: string; hrefTarea: string; abierta: boolean; cerrarTarea: string; conConvocatoria?: boolean }) {
  const venceTono = a.urgencia === 'ATRASADA' ? 'text-[var(--rojo)] font-semibold' : a.urgencia === 'HOY' ? 'text-[var(--marino)] font-semibold' : 'text-[var(--suave)]';
  const puedeMarcar = a.tipo === 'ACTIVIDAD' || a.tipo === 'TERMINAR' || a.tipo === 'ENVIAR';
  return (
    <li className="group">
      <div className="flex items-start gap-3 px-5 py-3">
        {puedeMarcar ? (
          <FormAccion accion={hecho} className="pt-0.5">
            <input type="hidden" name="tipo" value={a.tipo} />
            <input type="hidden" name="postulacion" value={a.postulacion} />
            <input type="hidden" name="paso" value={a.paso} />
            {a.actividad && <input type="hidden" name="actividad" value={a.actividad} />}
            <BotonEnvio
              enCurso="…"
              className={`flex h-6 w-6 items-center justify-center rounded-full border-2 text-xs font-bold text-transparent transition hover:border-[var(--verde)] hover:bg-[var(--verde)] hover:text-white focus-visible:border-[var(--verde)] ${
                a.tipo === 'ENVIAR' ? 'border-[var(--acento)]' : 'border-[var(--borde)]'
              }`}
            >
              <span aria-hidden>✓</span>
              <span className="sr-only">Marcar como hecho: {a.texto}</span>
            </BotonEnvio>
          </FormAccion>
        ) : (
          <span className="mt-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-dashed border-[var(--borde)]" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          {a.tipo === 'BUENA_PRO' ? (
            <p className="text-[15px] font-semibold leading-snug text-[var(--marino)]">
              <Link href={hrefFicha} scroll={false} className="hover:text-[var(--acento)] hover:underline">
                {a.convocatoria}
              </Link>
            </p>
          ) : (
            <p className={`text-[15px] font-semibold leading-snug ${a.urgencia === 'LUEGO' ? 'text-[var(--suave)]' : 'text-[var(--marino)]'}`}>{a.texto}</p>
          )}
          {conConvocatoria && a.tipo !== 'BUENA_PRO' && (
            <p className="mt-0.5 truncate text-sm text-[var(--suave)]">
              <Link href={hrefFicha} scroll={false} className="hover:text-[var(--acento)] hover:underline">
                {a.convocatoria}
              </Link>
            </p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--suave)]">
            {a.tipo === 'BUENA_PRO' ? (
              <>
                {a.nomenclatura && <span>{a.nomenclatura}</span>}
                {a.presentacion && <span>presentada el {diaCorto(a.presentacion)}</span>}
              </>
            ) : (
              <>
                {(a.tipo === 'ACTIVIDAD' || conConvocatoria) && <span className="rounded-md bg-[var(--fondo)] px-1.5 py-0.5">{a.pasoNombre}</span>}
                {a.avance && (
                  <Link href={hrefFicha} scroll={false} className="hover:text-[var(--acento)] hover:underline">
                    {a.avance.hechas} de {a.avance.total} del checklist
                    {a.avance.opcionalesSinTocar > 0 && ` · ${a.avance.opcionalesSinTocar} si aplica`}
                  </Link>
                )}
                {conConvocatoria && a.presentacion && <span>presenta {cuando(a.presentacion, hoy)}</span>}
              </>
            )}
            {a.fechaCambiada && <span className="rounded-md bg-[var(--ambar-suave)] px-1.5 py-0.5 font-medium text-[var(--ambar)]">fecha cambiada en el SEACE</span>}
            {a.revisadaBuenaPro && <span>revisada el {diaCorto(a.revisadaBuenaPro)}: aún no salía</span>}
            {a.tipo !== 'BUENA_PRO' && (
              <Link href={abierta ? cerrarTarea : hrefTarea} scroll={false} className="text-[var(--acento)] opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100">
                {abierta ? 'Cancelar' : '+ Dividir en tareas'}
              </Link>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className={`text-sm ${venceTono}`}>{a.tipo === 'BUENA_PRO' ? (a.vence === hoy ? 'buena pro hoy' : `buena pro ${a.vence < hoy ? 'desde el' : 'el'} ${diaCorto(a.vence)}`) : cuando(a.vence, hoy)}</span>
          <span className="flex items-center gap-1.5 text-xs text-[var(--suave)]">
            <Avatar nombre={a.responsable} definido={a.responsableDefinido} tam="h-6 w-6 text-[10px]" />
            <span className="hidden sm:inline">{a.responsableDefinido ? a.responsable : 'Sin responsable'}</span>
          </span>
          {a.tipo === 'CALIDAD' && (
            <Link
              href={a.revisionCalidad ? `/control-calidad/${a.revisionCalidad}` : `/control-calidad/nueva?postulacion=${a.postulacion}`}
              className="rounded-lg bg-[var(--marino)] px-3 py-1 text-xs font-semibold text-white hover:bg-[var(--marino-2)]"
            >
              {a.revisionCalidad ? 'Ver análisis' : 'Abrir control'}
            </Link>
          )}
          {a.tipo === 'BUENA_PRO' && (
            <span className="flex flex-col items-end gap-1">
              <a
                href={a.nomenclatura ? `${enlaceSeace(a.nomenclatura)}&modo=buenapro` : enlaceSeace(null)}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-[var(--marino)] px-3 py-1 text-xs font-semibold text-white hover:bg-[var(--marino-2)]"
              >
                Ver en el SEACE
              </a>
              <Link href={hrefFicha} scroll={false} className="text-[11px] text-[var(--suave)] hover:text-[var(--acento)]">
                o registrar manualmente
              </Link>
            </span>
          )}
        </div>
      </div>
      {abierta && (
        <FormAccion accion={nuevaTarea} className="flex flex-wrap items-end gap-2 border-t border-dashed border-[var(--borde)] bg-[var(--fondo)]/60 px-4 py-3 pl-13">
          <input type="hidden" name="postulacion" value={a.postulacion} />
          <input type="hidden" name="paso" value={a.paso} />
          <label className="min-w-[14rem] flex-1 text-xs text-[var(--suave)]">
            Nueva tarea de «{a.pasoNombre}»
            <input name="nombre" required minLength={2} autoFocus placeholder="Por ejemplo: pedir cartas de compromiso" className="mt-1 block w-full rounded-lg border border-[var(--borde)] bg-white px-3 py-1.5 text-sm text-[var(--texto)]" />
          </label>
          <label className="text-xs text-[var(--suave)]">
            Para el
            <input name="fecha" type="date" required defaultValue={a.limitePaso ?? a.vence} className="mt-1 block rounded-lg border border-[var(--borde)] bg-white px-3 py-1.5 text-sm text-[var(--texto)]" />
          </label>
          <BotonEnvio enCurso="Añadiendo…" className="rounded-lg bg-[var(--marino)] px-4 py-1.5 text-sm font-medium text-white">
            Añadir
          </BotonEnvio>
        </FormAccion>
      )}
    </li>
  );
}

/** Una propuesta: cuánto falta para presentar, cómo va su plan y lo que queda por hacer, lo más urgente arriba. */
function TarjetaPropuesta({
  abierta,
  revisar,
  plan,
  acciones,
  hoy,
  hrefFicha,
  tareaAbierta,
  href,
  postor,
  empresas,
  responsables,
}: {
  abierta: boolean;
  revisar: boolean;
  plan: PlanPropuesta;
  acciones: AccionHoy[];
  hoy: string;
  hrefFicha: string;
  tareaAbierta?: string;
  href: (e: Record<string, string | undefined>) => string;
  postor: ResumenPostor;
  empresas: { id: string; nombre: string }[];
  responsables: string[];
}) {
  const presentaHoy = plan.presentacion === hoy;
  const presentaManana = plan.presentacion === sumarDias(hoy, 1);
  const vencida = plan.presentacion && plan.presentacion < hoy;
  const lista = plan.hechos === plan.total && plan.total > 0;
  const etiqueta = !plan.presentacion ? 'Sin fecha de presentación' : vencida ? `La presentación fue el ${diaCorto(plan.presentacion)}` : presentaHoy ? 'Presenta hoy' : presentaManana ? 'Presenta mañana' : `Presenta el ${diaCorto(plan.presentacion)}`;
  const tono = vencida || presentaHoy ? 'bg-[var(--rojo)] text-white' : presentaManana ? 'bg-[var(--ambar)] text-white' : 'bg-[var(--fondo)] text-[var(--marino)]';
  if (plan.vencida)
    return (
      <article className="panel flex flex-wrap items-center gap-x-5 gap-y-3 border-l-4 border-l-[var(--ambar)] px-5 py-4">
        <div className="min-w-0 flex-1 basis-72">
          <p className="text-xs font-semibold text-[var(--ambar)]">La presentación era el {diaCorto(plan.presentacion!)}. ¿Se presentó?</p>
          <Link href={hrefFicha} scroll={false} className="mt-1 block text-base font-bold leading-snug text-[var(--marino)] hover:underline">
            {plan.convocatoria}
          </Link>
          {plan.nomenclatura && <p className="mt-0.5 text-xs text-[var(--suave)]">{plan.nomenclatura}</p>}
        </div>
        <div className="flex gap-2">
          <FormAccion accion={respuestaPresentacion}>
            <input type="hidden" name="postulacion" value={plan.postulacion} />
            <input type="hidden" name="presentada" value="si" />
            <BotonEnvio enCurso="Guardando…" className="rounded-lg bg-[var(--marino)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--marino-2)]">
              Sí, se presentó
            </BotonEnvio>
          </FormAccion>
          <FormAccion accion={respuestaPresentacion}>
            <input type="hidden" name="postulacion" value={plan.postulacion} />
            <input type="hidden" name="presentada" value="no" />
            <BotonEnvio enCurso="Guardando…" className="rounded-lg border border-[var(--borde)] bg-white px-4 py-2 text-sm font-medium text-[var(--marino)] hover:bg-[var(--fondo)]">
              No se presentó
            </BotonEnvio>
          </FormAccion>
        </div>
      </article>
    );
  const pendientes = acciones.length;
  const atrasadas = acciones.filter((a) => a.urgencia === 'ATRASADA').length;
  return (
    <details open={abierta} className="panel group/tarjeta overflow-hidden">
      <summary className="flex cursor-pointer list-none items-start gap-x-4 px-5 py-4 marker:hidden hover:bg-[var(--fondo)]/50">
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold leading-snug text-[var(--marino)]">{plan.convocatoria}</p>
          <p className="mt-0.5 text-xs text-[var(--suave)]">
            {plan.nomenclatura}
            {plan.faltan !== null && plan.faltan > 1 && ` · faltan ${plan.faltan} días hábiles`}
            <span className="group-open/tarjeta:hidden">
              {pendientes > 0 ? ` · ${pendientes} ${pendientes === 1 ? 'pendiente' : 'pendientes'}` : ' · nada pendiente'}
              {atrasadas > 0 && <span className="font-semibold text-[var(--rojo)]"> · {atrasadas} {atrasadas === 1 ? 'atrasada' : 'atrasadas'}</span>}
            </span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${tono}`}>{etiqueta}</span>
            {lista ? (
              <span className="rounded-full bg-[var(--verde-suave)] px-2.5 py-0.5 text-xs font-bold text-[var(--verde)]">Lista para presentar</span>
            ) : (
              <ChipSeace proceso={plan.proceso} />
            )}
          </div>
        </div>
        <span aria-hidden className="mt-1 text-[var(--suave)] transition-transform group-open/tarjeta:rotate-180">⌄</span>
      </summary>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--borde)] px-5 py-2">
        <div className="min-w-0 flex-1">
          <FechasSeace proceso={plan.proceso} nomenclatura={plan.nomenclatura} hoy={hoy} revisar={revisar} />
        </div>
        <Link href={hrefFicha} scroll={false} className="text-xs font-medium text-[var(--acento)] hover:underline">
          Abrir ficha
        </Link>
      </div>
      <PlanPasos plan={plan} />
      <BloquePostor proceso={plan.proceso} p={postor} empresas={empresas} />
      {acciones.length === 0 ? (
        <p className="px-5 py-4 text-sm text-[var(--suave)]">No queda nada pendiente.</p>
      ) : (
        <ul className="divide-y divide-[var(--borde)]">
          {acciones.map((a) => (
            <FilaAccion key={a.clave} a={a} hoy={hoy} hrefFicha={hrefFicha} hrefTarea={href({ tarea: a.clave })} abierta={tareaAbierta === a.clave} cerrarTarea={href({})} />
          ))}
        </ul>
      )}
    </details>
  );
}

const DECISION_CORTA: Record<string, string> = { POR_REVISAR: 'Sin decidir', EVALUANDO: 'Evaluando', PARTICIPAR: 'Por preparar' };

/** Convocatoria de la cartera sin propuesta en curso, con fechas en las próximas dos semanas. */
function TarjetaProxima({
  x,
  hoy,
  abierta,
  revisar,
  hrefFicha,
  empresas,
}: {
  x: ProximoSinPropuesta;
  hoy: string;
  abierta: boolean;
  revisar: boolean;
  hrefFicha: string;
  empresas: { id: string; nombre: string }[];
}) {
  const postor = resumenPostor(db(), x.proceso);
  const presentacion = x.fechas.find((f) => f.tipo === 'PRESENTACION')?.fecha;
  const primera = x.fechas[0]!;
  // La etiqueta es la fecha más cercana del cronograma, que es la que ordena la lista.
  const dia = (f: string) => (f === hoy ? 'hoy' : f === sumarDias(hoy, 1) ? 'mañana' : `el ${diaCorto(f)}`);
  const etiqueta = primera.tipo === 'PRESENTACION' ? `Presenta ${dia(primera.fecha)}` : `${NOMBRE_FECHA[primera.tipo] ?? primera.tipo} ${dia(primera.fecha)}`;
  const luego = presentacion && primera.tipo !== 'PRESENTACION' ? `presenta ${dia(presentacion)}` : null;
  const tono = presentacion && presentacion <= sumarDias(hoy, 1) ? 'bg-[var(--ambar)] text-white' : 'bg-[var(--fondo)] text-[var(--marino)]';
  return (
    <details open={abierta} className="panel group/tarjeta overflow-hidden border-dashed">
      <summary className="flex cursor-pointer list-none items-start gap-x-4 px-5 py-4 marker:hidden hover:bg-[var(--fondo)]/50">
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold leading-snug text-[var(--marino)]">{x.convocatoria}</p>
          <p className="mt-0.5 text-xs text-[var(--suave)]">
            {[x.nomenclatura, x.presentada ? 'Presentada' : (DECISION_CORTA[x.decision] ?? 'Sin decidir'), luego].filter(Boolean).join(' · ')}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${tono}`}>{etiqueta}</span>
            <ChipSeace proceso={x.proceso} />
          </div>
        </div>
        <span aria-hidden className="mt-1 text-[var(--suave)] transition-transform group-open/tarjeta:rotate-180">⌄</span>
      </summary>
      <div className="border-t border-[var(--borde)] px-5 py-2">
        <FechasSeace proceso={x.proceso} nomenclatura={x.nomenclatura} hoy={hoy} revisar={revisar} />
      </div>
      {postor && !x.presentada && <BloquePostor proceso={x.proceso} p={postor} empresas={empresas} />}
      <div className="flex flex-wrap items-center gap-2 px-5 py-3">
        {x.presentada ? (
          <p className="text-xs text-[var(--suave)]">Propuesta presentada. El día de la buena pro aparece el botón para ver el resultado en el SEACE.</p>
        ) : (
        <FormAccion accion={decidir} className="flex gap-2">
          <input type="hidden" name="id" value={x.proceso} />
          <BotonEnvio name="decision" value="PARTICIPAR" enCurso="…" className="rounded-lg bg-[var(--marino)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--marino-2)]">
            Postular
          </BotonEnvio>
          <BotonEnvio name="decision" value="DESCARTADO" enCurso="…" className="rounded-lg border border-[var(--borde)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--marino)] hover:bg-[var(--fondo)]">
            Descartar
          </BotonEnvio>
        </FormAccion>
        )}
        <Link href={hrefFicha} scroll={false} className="ml-auto text-xs font-medium text-[var(--acento)] hover:underline">
          Abrir ficha
        </Link>
      </div>
    </details>
  );
}

/** Fechas del SEACE de la propuesta, con su botón para actualizarlas ahí mismo. */
function FechasSeace({ proceso, nomenclatura, hoy }: { proceso: string; nomenclatura: string | null; hoy: string; revisar?: boolean }) {
  const { fechas } = fechasSeaceDe(db(), proceso);
  const estado = estadoRevision(db(), proceso, hoy, leerConfiguracion(db()).feriadosSet);
  const resumen = fechas
    .filter((f) => f.fecha && f.fecha >= hoy)
    .map((f) => `${NOMBRE_FECHA[f.tipo]} ${diaCorto(f.fecha!)}`)
    .join(' · ');
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span className="text-[var(--suave)]">{resumen || 'Sin fechas próximas registradas'}</span>
      <ChipRevision estado={estado} hoy={hoy} href={enlaceSeace(nomenclatura)} />
    </div>
  );
}

function diaHora(iso: string, hoy: string): string {
  const lima = new Date(Date.parse(iso) - 5 * 3600_000).toISOString();
  const dia = lima.slice(0, 10);
  return `${dia === hoy ? 'hoy' : dia === sumarDias(hoy, -1) ? 'ayer' : `el ${diaCorto(dia)}`} ${lima.slice(11, 16)}`;
}

/** Lo que publicó la entidad en «acciones del procedimiento»: elevado al OECE, suspendido, nulo, cancelado. */
function ChipSeace({ proceso }: { proceso: string }) {
  const e = estadoSeace(db(), proceso);
  if (!e.alerta && !e.elevado) return null;
  const f = (e.alerta ?? e.elevado)!.fecha;
  const dia = f ? ` el ${diaCorto(f.slice(0, 10))}` : '';
  return (
    <span className="rounded-md bg-[var(--ambar)] px-2 py-0.5 text-xs font-semibold text-white">
      {e.alerta ? `${NOMBRE_CATEGORIA[e.alerta.categoria]}${dia}` : `Elevado al OECE${dia}`}
    </span>
  );
}

/** La revisión del día en el SEACE: azul si ya se revisó hoy, amarillo si la última fue el día hábil anterior, rojo si pasó más. */
function ChipRevision({ estado, hoy, href, className = '' }: { estado: EstadoRevision; hoy: string; href?: string; className?: string }) {
  const hora = estado.ultima
    ? new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: 'numeric', minute: '2-digit' }).format(new Date(estado.ultima))
    : null;
  const dia = estado.ultima ? new Date(new Date(estado.ultima).getTime() - 5 * 3600_000).toISOString().slice(0, 10) : null;
  const cuandoFue = !dia ? null : dia === hoy ? `hoy ${hora}` : dia === sumarDias(hoy, -1) ? `ayer ${hora}` : `el ${diaCorto(dia)}`;
  const texto =
    estado.tono === 'AZUL'
      ? `Revisada ${cuandoFue}${estado.quien ? ` · ${estado.quien}` : ''}`
      : `Revisar en el SEACE · ${cuandoFue ? `última ${cuandoFue}` : 'nunca revisada'}`;
  // Es un botón, no una alarma: el color dice cuánto hace que no se revisa, la forma dice que se puede pulsar.
  const color =
    estado.tono === 'AZUL'
      ? 'border-[var(--acento)]/40 bg-[var(--acento-suave)] text-[var(--acento)]'
      : estado.tono === 'AMARILLO'
        ? 'border-[var(--ambar)]/40 bg-[var(--ambar-suave)] text-[var(--ambar)]'
        : 'border-[var(--rojo)]/40 bg-[var(--rojo-suave)] text-[var(--rojo)]';
  const clase = `inline-flex items-center rounded-lg border px-3 py-1.5 text-xs font-semibold ${color} ${className}`;
  // Con enlace, abre la ficha en el SEACE: la extensión lee las fechas y deja la revisión registrada.
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={`${clase} transition-colors hover:brightness-95`}>
      {texto}
    </a>
  ) : (
    <span className={clase}>{texto}</span>
  );
}

const NOMBRE_FECHA: Record<string, string> = { CONSULTAS: 'Consultas', INTEGRACION: 'Bases integradas', PRESENTACION: 'Presentación', BUENA_PRO: 'Buena pro' };

/** Los pasos del plan con su fecha; al pasar el mouse por la fecha aparece una flecha para cambiarla. */
function PlanPasos({ plan }: { plan: PlanPropuesta }) {
  const hitos = plan.hitos.filter((h) => h.estado !== 'NO_APLICA');
  if (hitos.length === 0) return null;
  return (
    <ol aria-label="Plan de la propuesta" className="grid grid-cols-2 border-b border-[var(--borde)] sm:grid-cols-4">
      {hitos.map((h) => {
        const tono = h.estado === 'HECHO' ? 'var(--verde)' : h.estado === 'ATRASADO' ? 'var(--rojo)' : 'var(--borde)';
        return (
          <li key={h.paso} className="border-r border-[var(--borde)] px-4 py-2.5 last:border-r-0" style={{ boxShadow: `inset 0 3px 0 ${tono}` }}>
            <p className={`text-xs font-semibold ${h.estado === 'HECHO' ? 'text-[var(--verde)]' : h.estado === 'ATRASADO' ? 'text-[var(--rojo)]' : 'text-[var(--marino)]'}`}>
              {h.estado === 'HECHO' ? '✓ ' : ''}
              {CORTO[h.paso]}
            </p>
            {h.estado === 'HECHO' ? (
              <p className="mt-1 py-0.5 text-xs text-[var(--suave)]">Lista</p>
            ) : (
              <FormAccion accion={fechaPaso} className="mt-1">
                <input type="hidden" name="postulacion" value={plan.postulacion} />
                <input type="hidden" name="paso" value={h.paso} />
                <FechaDiscreta
                  name="fecha"
                  value={h.vence ?? ''}
                  texto={h.vence ? (h.estado === 'ATRASADO' ? `venció el ${diaCorto(h.vence)}` : `para el ${diaCorto(h.vence)}`) : 'sin fecha'}
                  label={`Cambiar la fecha de ${CORTO[h.paso]}`}
                  className={h.estado === 'ATRASADO' ? 'text-[var(--rojo)]' : 'text-[var(--suave)]'}
                />
              </FormAccion>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const MAX_DIA = 6;

interface ItemCal {
  clave: string;
  fecha: string;
  clase: string;
  etiqueta: string;
  convocatoria: string;
  proceso: string;
  aviso?: string;
  tarea?: boolean;
}

const ESTILO: Record<string, string> = {
  PRESENTACION: 'bg-[var(--marino)] text-white',
  BUENA_PRO: 'bg-[var(--verde)] text-white',
  CONSULTAS: 'bg-[var(--fondo)] text-[var(--suave)]',
  INTEGRACION: 'bg-[var(--fondo)] text-[var(--suave)]',
  TAREA: 'bg-white text-[var(--marino)] ring-1 ring-inset ring-[var(--acento)]/40',
  EVALUANDO: 'bg-white text-[var(--marino)] ring-1 ring-inset ring-[var(--marino)]/35',
  ATRASADA: 'bg-[var(--rojo-suave)] text-[var(--rojo)] ring-1 ring-inset ring-[var(--rojo)]/30',
};

/**
 * Calendario de dos semanas hábiles (esta y la próxima): fechas del SEACE y lo que vence del plan, cada cosa en su día.
 * Lo atrasado no tiene día que mostrar, así que va en una franja arriba.
 */
function Calendario({ c, hoy, feriados, hrefFicha }: { c: ReturnType<typeof centroDeControl>; hoy: string; feriados: ReadonlySet<string>; hrefFicha: (id: string) => string }) {
  const lunes = lunesDe(hoy);
  const semanas = [0, 7].map((o) => [0, 1, 2, 3, 4].map((d) => sumarDias(lunes, o + d)));
  const fin = sumarDias(lunes, 11); // domingo de la segunda semana
  const corto = (t: string) => (t.length > 46 ? `${t.slice(0, 44).trimEnd()}…` : t);
  const items: ItemCal[] = [];
  for (const e of c.calendario) {
    if (e.tipo === 'INTERNO') continue;
    // Buena pro de una convocatoria a la que no se postuló: no hay nada que esperar.
    if (e.tipo === 'BUENA_PRO' && !e.participa) continue;
    const clase = e.tipo === 'PRESENTACION' && !e.participa ? ESTILO.EVALUANDO! : ESTILO[e.tipo]!;
    items.push({ clave: `${e.proceso}-${e.tipo}`, fecha: e.fecha, clase, etiqueta: NOMBRE_FECHA[e.tipo] ?? e.texto, convocatoria: corto(e.convocatoria), proceso: e.proceso, aviso: e.fechaCambiada ? 'fecha cambiada en el SEACE' : undefined });
  }
  for (const a of c.acciones) {
    if (a.tipo === 'ENVIAR' || a.tipo === 'BUENA_PRO') continue; // ya están como presentación y buena pro
    const atrasada = a.vence < hoy;
    items.push({ clave: a.clave, fecha: a.vence, clase: atrasada ? ESTILO.ATRASADA! : ESTILO.TAREA!, etiqueta: a.texto, convocatoria: corto(a.convocatoria), proceso: a.proceso, aviso: a.responsableDefinido ? a.responsable : undefined, tarea: true });
  }
  const atrasados = items.filter((i) => i.tarea && i.fecha < hoy).sort((x, y) => x.fecha.localeCompare(y.fecha));
  // Lo que cae en fin de semana o feriado se muestra el día hábil anterior, con su fecha real.
  const celda = (f: string) => {
    let d = f;
    while (!semanas.flat().includes(d) && d > lunes) d = sumarDias(d, -1);
    return d;
  };
  const porDia = new Map<string, ItemCal[]>();
  for (const i of items) {
    if ((i.tarea ? i.fecha < hoy : i.fecha < lunes) || i.fecha > fin) continue;
    const d = celda(i.fecha);
    porDia.set(d, [...(porDia.get(d) ?? []), i]);
  }
  // En cada día: lo nuestro primero (presentaciones, buena pro, tareas), luego lo que se evalúa.
  const rango = (i: ItemCal) => [ESTILO.PRESENTACION, ESTILO.BUENA_PRO, ESTILO.ATRASADA, ESTILO.TAREA, ESTILO.EVALUANDO, ESTILO.CONSULTAS].indexOf(i.clase);
  for (const l of porDia.values()) l.sort((a, b) => rango(a) - rango(b));
  const Chip = ({ i, conFecha }: { i: ItemCal; conFecha?: boolean }) => (
    <Link href={hrefFicha(i.proceso)} scroll={false} title={`${i.etiqueta} · ${i.convocatoria}${i.aviso ? ` · ${i.aviso}` : ''}`} className={`block rounded-md px-2 py-1 text-[11px] leading-tight hover:brightness-95 ${i.clase}`}>
      <span className="block truncate font-semibold">
        {conFecha ? `${diaCorto(i.fecha)} · ` : ''}
        {i.etiqueta}
      </span>
      <span className="block truncate opacity-80">{i.convocatoria}</span>
    </Link>
  );

  return (
    <section aria-labelledby="t-cal">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="t-cal" className="text-sm font-semibold text-[var(--marino)]">
          Calendario
        </h2>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--suave)]">
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[var(--marino)] align-middle" />Presentamos</span>
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm ring-1 ring-[var(--marino)]/50 align-middle" />Presentación sin decidir</span>
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[var(--verde)] align-middle" />Buena pro</span>
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm ring-1 ring-[var(--acento)] align-middle" />Vence una tarea del plan</span>
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[var(--fondo)] ring-1 ring-[var(--borde)] align-middle" />Consultas y bases integradas</span>
        </p>
      </div>
      {atrasados.length > 0 && (
        <div className="mb-3 rounded-xl border border-[var(--rojo)]/20 bg-[var(--rojo-suave)]/40 p-3">
          <p className="mb-2 text-xs font-semibold text-[var(--rojo)]">Atrasado · {atrasados.length}</p>
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
            {atrasados.map((i) => (
              <Chip key={i.clave} i={i} conFecha />
            ))}
          </div>
        </div>
      )}
      <div className="panel overflow-x-auto">
        <div className="grid min-w-[52rem] grid-cols-5">
          {semanas.map((sem, si) =>
            sem.map((d) => {
              const pasado = d < hoy;
              const feriado = !esHabil(d, feriados);
              const lista = porDia.get(d) ?? [];
              return (
                <div
                  key={d}
                  className={`min-h-[7.5rem] border-[var(--borde)] p-2 ${si === 0 ? 'border-b' : ''} [&:not(:nth-child(5n))]:border-r ${pasado ? 'bg-[var(--fondo)]/60' : ''} ${d === hoy ? 'bg-[var(--acento-suave)]' : ''}`}
                >
                  <p className={`mb-1.5 text-xs ${d === hoy ? 'font-bold text-[var(--marino)]' : pasado ? 'text-[var(--gris)]' : 'text-[var(--suave)]'}`}>
                    {d === hoy ? 'Hoy' : diaCorto(d)}
                    {feriado && <span className="ml-1 text-[var(--ambar)]">feriado</span>}
                  </p>
                  <div className="space-y-1">
                    {lista.slice(0, MAX_DIA).map((i) => (
                      <Chip key={i.clave} i={i} conFecha={i.fecha !== d} />
                    ))}
                    {lista.length > MAX_DIA && (
                      <Link href="/convocatorias" className="block px-2 text-[11px] font-medium text-[var(--acento)] hover:underline">
                        +{lista.length - MAX_DIA} más
                      </Link>
                    )}
                  </div>
                </div>
              );
            }),
          )}
        </div>
      </div>
    </section>
  );
}
