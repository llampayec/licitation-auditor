import Link from 'next/link';
import { PestanasConvocatorias } from '@/components/centro/PestanasConvocatorias';
import { db } from '@/lib/db';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { diasHabiles, hoyLima } from '@/core/cartera/engine/deadlines';
import { bandejaOportunidades, contarBandeja, type FiltrosBandeja } from '@/core/postulaciones/db/consultas';
import { criterios } from '@/core/postulaciones/db/repo';
import { valoresFiltro } from '@/core/cartera/db/consultas';
import { MOTIVOS_DESCARTE } from '@/core/postulaciones/db/schema';
import { fechaCorta, soles } from '@/components/cartera/ui';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { BotonEnvio } from '@/components/BotonEnvio';
import { SelectAuto } from '@/components/postulaciones/SelectAuto';
import { FichaOportunidad } from '@/components/oportunidades/FichaOportunidad';
import { decidirOportunidad } from './acciones';

export const dynamic = 'force-dynamic';

const LINEAS_BASE = ['Hospitales', 'Carreteras', 'Colegios', 'Agua y saneamiento', 'Servicios de suelos y afines'];

export default async function Oportunidades({ searchParams }: { searchParams: Promise<FiltrosBandeja & { id?: string; falta?: string }> }) {
  const sp = await searchParams;
  const base = db();
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const filas = bandejaOportunidades(base, sp);
  const cuenta = contarBandeja(base);
  const lista = criterios(base);
  // Las líneas que ya usa la cartera, más las habituales, para la convocatoria que llega sin línea.
  const LINEAS = [...new Set([...LINEAS_BASE, ...valoresFiltro(base).lineas])].sort();
  const decididas = sp.estado === 'decididas';
  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, id: undefined, falta: undefined, ...extra })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/oportunidades?${s}` : '/oportunidades';
  };
  const sel = 'rounded-full border border-[var(--borde)] bg-white px-4 py-2 text-sm shadow-sm outline-none transition focus:border-[var(--acento)]';
  const porDecidir = cuenta.nuevas + cuenta.evaluando;
  const yaDecididas = cuenta.postuladas + cuenta.descartadas;

  return (
    <div className="space-y-6">
      <PestanasConvocatorias />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold text-[var(--marino)]">Oportunidades</h1>
        <div className="flex flex-wrap items-center gap-3">
        <Link href="/cartera/nueva?desde=oportunidades" className="rounded-lg border border-[var(--borde)] bg-white px-4 py-2 text-sm font-medium text-[var(--marino)] shadow-sm transition hover:bg-[var(--acento-suave)]">
          + Registrar oportunidad
        </Link>
        <nav className="flex gap-1 rounded-xl bg-white p-1 text-sm shadow-sm ring-1 ring-[var(--borde)]">
          {(
            [
              [false, 'Por decidir', porDecidir],
              [true, 'Decididas', yaDecididas],
            ] as const
          ).map(([dec, texto, n]) => (
            <Link
              key={texto}
              href={qs({ estado: dec ? 'decididas' : undefined })}
              className={`rounded-lg px-4 py-1.5 font-medium transition ${
                decididas === dec ? 'bg-[var(--marino)] text-white' : 'text-[var(--suave)] hover:bg-[var(--acento-suave)]'
              }`}
            >
              {texto} <span className={decididas === dec ? 'text-white/70' : 'text-[var(--gris)]'}>{n}</span>
            </Link>
          ))}
        </nav>
        </div>
      </div>

      <form className="flex flex-wrap items-center gap-2" method="get">
        {decididas && <input type="hidden" name="estado" value="decididas" />}
        <SelectAuto name="linea" defaultValue={sp.linea ?? ''} label="Línea" className={sel}>
          <option value="">Todas las líneas</option>
          {LINEAS.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </SelectAuto>
        <SelectAuto name="criterio" defaultValue={sp.criterio ?? ''} label="Criterio" className={sel}>
          <option value="">Todos los criterios</option>
          {lista.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </SelectAuto>
      </form>

      {filas.length === 0 && (
        <p className="panel px-6 py-14 text-center text-sm text-[var(--suave)]">
          {decididas ? 'Todavía no hay convocatorias decididas.' : 'No hay convocatorias esperando decisión.'}
        </p>
      )}

      <div className="space-y-3">
        {filas.map((o, i) => {
          const faltan = o.presentacion && o.presentacion >= hoy ? diasHabiles(hoy, o.presentacion, cfg.feriadosSet) : null;
          const color = faltan === null ? 'text-[var(--suave)]' : faltan <= 3 ? 'text-[var(--rojo)]' : faltan <= 7 ? 'text-[var(--ambar)]' : 'text-[var(--verde)]';
          return (
            <article key={o.id} className="panel entra relative p-5 hover:shadow-lg" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
              <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
                <div className="w-24 shrink-0">
                  <p className="text-xs text-[var(--suave)]">Faltan</p>
                  <p className={`tabular text-3xl font-bold leading-tight ${color}`}>
                    {faltan === null ? '—' : faltan === 0 ? 'Hoy' : faltan}
                    {faltan !== null && faltan > 0 && <span className="ml-1 text-sm font-medium text-[var(--suave)]">{faltan === 1 ? 'día' : 'días'}</span>}
                  </p>
                  <p className="text-xs text-[var(--suave)]">{o.presentacion ? fechaCorta(o.presentacion) : 'Sin fecha'}</p>
                </div>
                <div className="w-44 shrink-0">
                  <p className="text-xs text-[var(--suave)]">Valor referencial</p>
                  <p className="tabular text-xl font-bold leading-tight text-[var(--marino)]">
                    {o.valor_referencial ? soles(o.valor_referencial, o.moneda) : <span className="text-sm font-normal text-[var(--suave)]">Sin valor publicado</span>}
                  </p>
                </div>

                <div className="min-w-64 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="line-clamp-2 text-base font-semibold leading-snug text-[var(--marino)]" title={o.objeto ?? undefined}>
                      <Link href={qs({ id: o.id })} scroll={false} className="after:absolute after:inset-0 after:content-['']">
                        {tituloConvocatoria(o.objeto) ?? o.nomenclatura ?? o.ocid}
                      </Link>
                    </h2>
                  </div>
                  <p className="mt-1 truncate text-xs text-[var(--suave)]">
                    <span className="tabular">{o.nomenclatura ?? o.ocid}</span>{o.entidad ? ` · ${o.entidad}` : ''}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                    {o.linea_sugerida && <span className="rounded-md bg-[var(--acento-suave)] px-2.5 py-0.5 text-[var(--acento)]">{o.linea_sugerida}</span>}
                    {o.tipo && <span className="rounded-md bg-stone-100 px-2.5 py-0.5 text-stone-600">{o.tipo}</span>}
                    {o.estado === 'EVALUANDO' && <span className="rounded-md bg-[var(--ambar-suave)] px-2.5 py-0.5 text-[var(--ambar)]">En evaluación</span>}
                    {o.estado === 'POSTULAR' && <span className="rounded-md bg-[var(--verde-suave)] px-2.5 py-0.5 text-[var(--verde)]">Pasó a Propuestas</span>}
                    {o.estado === 'DESCARTADA' && <span className="rounded-md bg-stone-100 px-2.5 py-0.5 text-stone-600">Descartada · {o.motivo_descarte}</span>}
                    {o.decidida_por_nombre && <span className="text-[var(--suave)]">Decidió {o.decidida_por_nombre}</span>}
                  </div>
                </div>

                {!decididas && (
                  <div className="relative z-10 ml-auto flex shrink-0 items-center gap-2">
                    <form action={decidirOportunidad} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={o.id} />
                      <input type="hidden" name="accion" value="POSTULAR" />
                      {/* La línea ya viene del criterio que encontró la convocatoria; solo se pregunta
                          cuando el objeto no delató ninguna. Después se cambia desde la ficha. */}
                      {o.linea_sugerida ? (
                        <input type="hidden" name="linea" value={o.linea_sugerida} />
                      ) : (
                        <select name="linea" defaultValue="" required className={`${sel} py-1.5`} aria-label="Línea">
                          <option value="" disabled>
                            Elegir línea…
                          </option>
                          {LINEAS.map((l) => (
                            <option key={l}>{l}</option>
                          ))}
                        </select>
                      )}
                      <BotonEnvio enCurso="Pasando…" className="rounded-lg bg-[var(--marino)] px-6 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-[var(--marino-2)]">
                        Postular
                      </BotonEnvio>
                    </form>
                    <details className="relative">
                      <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-lg text-lg text-[var(--suave)] transition hover:bg-stone-100 [&::-webkit-details-marker]:hidden" aria-label="Más opciones">
                        ⋯
                      </summary>
                      <div className="entra absolute right-0 z-10 mt-1 w-64 space-y-3 rounded-2xl bg-white p-3 shadow-xl ring-1 ring-[var(--borde)]">
                        {o.estado !== 'EVALUANDO' && (
                          <form action={decidirOportunidad}>
                            <input type="hidden" name="id" value={o.id} />
                            <input type="hidden" name="accion" value="EVALUANDO" />
                            <BotonEnvio enCurso="Guardando…" className="w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-[var(--acento-suave)]">
                              Marcar como evaluando
                            </BotonEnvio>
                          </form>
                        )}
                        <form action={decidirOportunidad} className="space-y-2 border-t border-[var(--borde)] pt-3">
                          <input type="hidden" name="id" value={o.id} />
                          <input type="hidden" name="accion" value="DESCARTAR" />
                          <select name="motivo" defaultValue="" required className={`${sel} w-full py-1.5`} aria-label="Motivo del descarte">
                            <option value="" disabled>
                              Motivo del descarte…
                            </option>
                            {MOTIVOS_DESCARTE.map((m) => (
                              <option key={m}>{m}</option>
                            ))}
                          </select>
                          <BotonEnvio enCurso="Descartando…" className="w-full rounded-xl px-3 py-2 text-left text-sm text-[var(--rojo)] hover:bg-[var(--rojo-suave)]">
                            Descartar
                          </BotonEnvio>
                        </form>
                      </div>
                    </details>
                  </div>
                )}
                {decididas && o.proceso_id && (
                  <Link
                    href={`/cartera/procesos?id=${o.proceso_id}`}
                    className="relative z-10 ml-auto shrink-0 rounded-lg border border-[var(--borde)] px-4 py-2 text-sm transition hover:bg-[var(--acento-suave)]"
                  >
                    Ver en la cartera
                  </Link>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {sp.id && <FichaOportunidad id={sp.id} cerrarHref={qs({ id: undefined })} faltaLinea={sp.falta === 'linea'} />}

      <p className="text-center text-xs text-[var(--gris)]">
        El sistema revisa el SEACE todos los días con los criterios de GBO. Las convocatorias aparecen de 1 a 2 días después de publicadas.
      </p>
    </div>
  );
}
