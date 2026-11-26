import Link from 'next/link';
import { accionInmediata, type ClaveAccion, type FilaCartera } from '@/core/cartera/vista';
import { enlaceSeace, fechaCorta, soles } from '@/components/cartera/ui';
import { BotonEnvio } from '@/components/BotonEnvio';
import { FormAccion } from '@/components/FormAccion';
import { decidir } from '@/app/(plataforma)/convocatorias/acciones';
import { anotarResultado, fichaConfirmada, respuestaPresentacion } from '@/app/(plataforma)/acciones-centro';

/**
 * Las convocatorias que requieren una acción ahora, dentro de la cartera y no en una pantalla aparte.
 *
 * Vive acá y no en una vista aislada por convocatoria porque quien revisa fechas está haciendo una
 * pasada: ve las que se movieron, las resuelve y sigue. Sacarlo a una pantalla de a una esconde el
 * resto y obliga a volver al tablero entre cada una.
 *
 * Ninguna de estas acciones decide por nadie. Que una fecha pasara no significa que la convocatoria
 * se postule ni que se descarte: significa que hay que mirar la ficha. Por eso «la fecha cambió» y
 * «descartar» son caminos distintos y ninguno está marcado como el esperado.
 */

const BOTON = 'rounded-full bg-[var(--marino)] px-4 py-1.5 text-sm font-medium text-white hover:opacity-90';
const SUAVE = 'rounded-full border border-[var(--borde)] bg-white px-4 py-1.5 text-sm font-medium text-[var(--marino)] hover:bg-[var(--fondo)]';

const RESULTADOS: [string, string][] = [
  ['GANO', 'Ganó'],
  ['NO_GANO', 'No ganó'],
  ['DESCALIFICADO_ERROR_FORMAL', 'Descalificada'],
  ['DESIERTO', 'Desierto'],
  ['NULO', 'Nulo'],
];

/** Cada motivo con su encabezado: el que llega desde un botón del tablero tiene que leer lo que vino a hacer. */
export const MOTIVOS: { clave: ClaveAccion; chip: string; titulo: (n: number) => string }[] = [
  { clave: 'CRONOGRAMA', chip: 'Cronograma movido', titulo: (n) => `El SEACE movió el cronograma de ${n === 1 ? 'una convocatoria' : `${n} convocatorias`}.` },
  { clave: 'PRESENTO', chip: 'Presentación sin confirmar', titulo: (n) => `${n === 1 ? 'Una convocatoria llegó' : `${n} convocatorias llegaron`} a su fecha de presentación sin que nadie anotara si la propuesta entró.` },
  { clave: 'VENCIO', chip: 'Venció sin decidir', titulo: (n) => `${n === 1 ? 'A una convocatoria se le pasó' : `A ${n} convocatorias se les pasó`} la fecha sin decisión. Puede que el SEACE las haya movido.` },
  { clave: 'RESULTADO', chip: 'Falta el resultado', titulo: (n) => `${n === 1 ? 'Una convocatoria' : `${n} convocatorias`} se presentaron, su buena pro ya pasó y nadie escribió en qué terminaron.` },
  { clave: 'ELEVADO', chip: 'Elevadas al OECE', titulo: (n) => `${n === 1 ? 'Una convocatoria está elevada' : `${n} convocatorias están elevadas`} al OECE, a la espera del pronunciamiento.` },
  { clave: 'REVISAR', chip: 'Sin revisar hoy', titulo: (n) => `El cronograma vigente de ${n === 1 ? 'una convocatoria abierta' : `${n} convocatorias abiertas`} no se miró hoy en el SEACE.` },
];

export function AccionesInmediatas({
  filas,
  hoy,
  postulaciones,
  motivo,
  href,
}: {
  filas: FilaCartera[];
  hoy: string;
  postulaciones: Map<string, string>;
  /** El motivo con el que se llegó, para no caer en una lista mezclada sin saber a qué. */
  motivo: ClaveAccion | null;
  href: (a: string) => string;
}) {
  const todas = filas
    .map((f) => ({ f, a: accionInmediata(f, hoy) }))
    .filter((x): x is { f: FilaCartera; a: NonNullable<ReturnType<typeof accionInmediata>> } => x.a !== null);
  const conAccion = motivo ? todas.filter((x) => x.a.clave === motivo) : todas;
  const presentes = MOTIVOS.map((m) => ({ ...m, n: todas.filter((x) => x.a.clave === m.clave).length })).filter((m) => m.n > 0);
  const elegido = motivo ? presentes.find((m) => m.clave === motivo) : null;

  const cabecera = (
    <div className="space-y-3">
      <p className="max-w-[70ch] text-[17px] leading-relaxed text-[var(--marino)]">
        {elegido ? elegido.titulo(elegido.n) : `${todas.length} ${todas.length === 1 ? 'convocatoria necesita' : 'convocatorias necesitan'} que alguien las mire hoy.`}
      </p>
      {presentes.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <Link
            href={href('')}
            aria-current={motivo ? undefined : 'true'}
            className={`rounded-full px-3 py-1 ${motivo ? 'text-[var(--suave)] hover:bg-[var(--fondo)]' : 'bg-[var(--marino)] font-medium text-white'}`}
          >
            Todas <span className="text-xs opacity-70 tabular-nums">{todas.length}</span>
          </Link>
          {presentes.map((m) => (
            <Link
              key={m.clave}
              href={href(m.clave)}
              aria-current={motivo === m.clave ? 'true' : undefined}
              className={`rounded-full px-3 py-1 ${motivo === m.clave ? 'bg-[var(--marino)] font-medium text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`}
            >
              {m.chip} <span className="text-xs opacity-70 tabular-nums">{m.n}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );

  if (conAccion.length === 0) {
    return (
      <div className="space-y-4">
        {todas.length > 0 && cabecera}
        <section className="panel px-6 py-10 text-center">
          <p className="text-lg font-semibold text-[var(--marino)]">{motivo ? 'Nada pendiente por ese motivo.' : 'Nada pendiente de mirar.'}</p>
          <p className="mt-1.5 text-sm text-[var(--suave)]">
            {motivo
              ? 'Las demás siguen en los otros grupos de arriba.'
              : 'Ninguna convocatoria tiene el cronograma movido, una fecha vencida sin decisión ni una buena pro sin anotar.'}
          </p>
        </section>
      </div>
    );
  }

  // Agrupadas por motivo: dentro de un bloque todas se resuelven igual, así que los botones se
  // aprenden una vez. Mezcladas, tres juegos de botones seguidos se leen como desorden.
  const bloques = (motivo ? [motivo] : presentes.map((m) => m.clave)).map((clave) => ({
    clave,
    def: MOTIVOS.find((m) => m.clave === clave)!,
    filas: conAccion.filter((x) => x.a.clave === clave),
  }));

  return (
    <div className="space-y-6">
      {cabecera}
      {bloques.map((b) => (
        <section key={b.clave} className="space-y-3">
          {!motivo && bloques.length > 1 && (
            <h2 className="flex items-baseline gap-2 text-sm font-semibold text-[var(--marino)]">
              {b.def.chip}
              <span className="text-xs font-normal text-[var(--suave)] tabular-nums">{b.filas.length}</span>
            </h2>
          )}
          {/* Revisar la ficha es la rutina diaria sobre decenas de convocatorias: una tarjeta por cada
              una sería la misma pantalla repetida. Va como lista densa, para recorrerla de arriba
              abajo abriendo pestañas; cada una se cae de la lista cuando la extensión reporta. */}
          {b.clave === 'REVISAR' ? (
            <ul className="panel divide-y divide-[var(--borde)] overflow-hidden">
              {b.filas.map(({ f }) => (
                <li key={f.clave} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-2.5 text-sm hover:bg-[var(--fondo)]">
                  <span className="w-20 shrink-0 text-xs tabular-nums text-[var(--suave)]">{f.presentacion ? fechaCorta(f.presentacion) : '—'}</span>
                  <Link href={`/convocatorias/${f.id}`} className="min-w-0 flex-1 truncate font-medium text-[var(--marino)] hover:underline">
                    {f.titulo}
                  </Link>
                  <span className="shrink-0 text-xs tabular-nums text-[var(--suave)]">
                    {f.valorReferencial !== null ? soles(f.valorReferencial, 'PEN') : ''}
                  </span>
                                      <a
                      href={enlaceSeace(f.nomenclatura)}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0 rounded-full border border-[var(--borde)] px-3 py-1 text-xs font-medium text-[var(--marino)] hover:bg-white"
                    >
                      {f.nomenclatura ? 'Abrir ↗' : 'Buscar ↗'}
                    </a>
                </li>
              ))}
            </ul>
          ) : (
          b.filas.map(({ f, a }) => {
            const pos = postulaciones.get(f.id) ?? null;
            return (
              <section key={f.clave} className="panel border-l-[3px] border-l-[var(--ambar)] p-5">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <Link href={`/convocatorias/${f.id}`} className="max-w-[52ch] text-[17px] leading-snug font-semibold text-[var(--marino)] hover:underline">
                    {f.titulo}
                  </Link>
                  <span className="text-xs text-[var(--suave)]">{[f.nomenclatura, f.entidad].filter(Boolean).join(' · ')}</span>
                  {f.valorReferencial !== null && (
                    <span className="ml-auto shrink-0 text-sm font-medium tabular-nums text-[var(--marino)]">{soles(f.valorReferencial, 'PEN')}</span>
                  )}
                </div>

                <p className="mt-2 text-sm">
                  <span className="font-medium text-[var(--ambar)]">{a.que}.</span>{' '}
                  {f.presentacion && <span className="text-[var(--suave)]"> Presentación: {fechaCorta(f.presentacion)}.</span>}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <a href={enlaceSeace(f.nomenclatura)} target="_blank" rel="noreferrer" className={a.clave === 'REVISAR' ? BOTON : SUAVE}>
                    {f.nomenclatura ? 'Abrir la ficha en el SEACE ↗' : 'Buscar en el SEACE ↗'}
                  </a>

                  {a.clave === 'CRONOGRAMA' && (
                    <>
                      <FormAccion accion={fichaConfirmada} confirmacion="Fechas confirmadas: sale de la lista.">
                        <input type="hidden" name="id" value={f.id} />
                        <BotonEnvio enCurso="Guardando…" className={BOTON}>
                          Confirmar las fechas
                        </BotonEnvio>
                      </FormAccion>
                      <Link href={`/convocatorias/${f.id}#cronograma`} className={SUAVE}>
                        Corregir una fecha
                      </Link>
                    </>
                  )}

                  {a.clave === 'PRESENTO' &&
                    (pos ? (
                      <FormAccion accion={respuestaPresentacion} className="flex flex-wrap items-center gap-2" confirmacion="Anotado.">
                        <input type="hidden" name="postulacion" value={pos} />
                        <BotonEnvio name="presentada" value="si" enCurso="Guardando…" className={BOTON}>
                          Se presentó
                        </BotonEnvio>
                        <BotonEnvio name="presentada" value="no" enCurso="Guardando…" className={SUAVE}>
                          No se presentó
                        </BotonEnvio>
                      </FormAccion>
                    ) : (
                      <Link href={`/convocatorias/${f.id}`} className={BOTON}>
                        Abrir la convocatoria
                      </Link>
                    ))}

                  {a.clave === 'VENCIO' && (
                    <>
                      <Link href={`/convocatorias/${f.id}#cronograma`} className={BOTON}>
                        La fecha cambió, corregirla
                      </Link>
                      <Link href={`/convocatorias/${f.id}`} className={SUAVE}>
                        Decidir
                      </Link>
                      <FormAccion accion={decidir} confirmacion="Descartada.">
                        <input type="hidden" name="id" value={f.id} />
                        <BotonEnvio name="decision" value="DESCARTADO" enCurso="Guardando…" className={SUAVE}>
                          Descartar
                        </BotonEnvio>
                      </FormAccion>
                    </>
                  )}

                  {a.clave === 'RESULTADO' &&
                    (pos ? (
                      <FormAccion accion={anotarResultado} className="flex flex-wrap items-center gap-2" confirmacion="Resultado anotado.">
                        <input type="hidden" name="postulacion" value={pos} />
                        {RESULTADOS.map(([v, t]) => (
                          <label key={v} className="cursor-pointer">
                            <input type="radio" name="resultado" value={v} required className="peer sr-only" />
                            <span className="block rounded-full border border-[var(--borde)] bg-white px-3.5 py-1.5 text-sm text-[var(--marino)] peer-checked:border-[var(--marino)] peer-checked:bg-[var(--marino)] peer-checked:text-white hover:bg-[var(--fondo)]">
                              {t}
                            </span>
                          </label>
                        ))}
                        <BotonEnvio enCurso="Guardando…" className={BOTON}>
                          Anotar
                        </BotonEnvio>
                      </FormAccion>
                    ) : (
                      <Link href={`/convocatorias/${f.id}`} className={BOTON}>
                        Abrir la convocatoria
                      </Link>
                    ))}

                  {a.clave === 'ELEVADO' && (
                    <Link href={`/convocatorias/${f.id}`} className={SUAVE}>
                      Ver la convocatoria
                    </Link>
                  )}
                </div>
              </section>
            );
          }))}
        </section>
      ))}
    </div>
  );
}
