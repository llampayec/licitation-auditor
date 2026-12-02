import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { configIA } from '@/core/qc/ia/cliente';
import { corridasDe, documentosDe, evaluacionesDe, obtenerRevision, requisitosDe } from '@/core/qc/repo';
import { CATEGORIAS, NOMBRE_CATEGORIA, NOMBRE_OBJETO, NOMBRE_TIPO_DOCUMENTO, estadoEfectivo, json, type Estado, type Veredicto } from '@/core/qc/tipos';
import type { Discrepancias } from '@/core/qc/traduccion';
import { BotonAccion, Proceso, SubirArchivos } from '@/components/qc/Proceso';
import { trabajoDe } from '@/core/qc/trabajos';
import { BotonConfirmar } from '@/components/BotonConfirmar';
import { Insignia } from '@/components/qc/Insignia';
import type { Tramo } from '@/components/qc/Anillo';
import { BotonEnlace, Chip } from '@/components/ui/Boton';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { Ruta } from '@/components/qc/Ruta';
import { cuando, dia } from '@/core/formato/fecha';
import { aprobar, eliminarRevisionAccion, fijarTraduccion, guardarRequisito, nuevoRequisito, quitarRequisito } from '../acciones';
import { FormAccion } from '@/components/FormAccion';

export const dynamic = 'force-dynamic';

const PESTANAS = [
  ['documentos', 'Documentos'],
  ['requisitos', 'Requisitos'],
  ['resultados', 'Resultados'],
] as const;

const NOMBRE_LEGIBILIDAD: Record<string, string> = { legible: 'Legible', parcial: 'Parcial', ilegible: 'Ilegible' };
const NOMBRE_IDIOMA: Record<string, string> = { es: 'Español', en: 'Inglés', zh: 'Chino', otro: 'Otro' };

export default async function Revision({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string; f?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const base = db();
  const rev = obtenerRevision(base, id);
  if (!rev) notFound();
  const cfg = configIA();
  const docs = documentosDe(base, id);
  const reqs = requisitosDe(base, id);
  const corridas = corridasDe(base, id);
  const ultima = corridas.find((c) => c.estado === 'terminada');
  const enMarcha = !!trabajoDe(id) && !trabajoDe(id)!.terminado;
  const t = (PESTANAS.find((p) => p[0] === sp.t)?.[0] ?? (ultima || enMarcha ? 'resultados' : reqs.length ? 'requisitos' : 'documentos')) as (typeof PESTANAS)[number][0];
  const sinProcesar = docs.filter((d) => d.estado !== 'procesado').length;
  const evsUltima = ultima ? new Map(evaluacionesDe(base, ultima.id).map((e) => [e.requisito, e])) : new Map<string, ReturnType<typeof evaluacionesDe>[number]>();
  const veredicto = ultima ? json<Veredicto | null>(ultima.veredicto, null) : null;
  const tramos: Tramo[] = reqs
    .filter((r) => r.categoria === 'admision' || r.categoria === 'calificacion')
    .map((r) => {
      const e = evsUltima.get(r.codigo);
      return {
        estado: e ? estadoEfectivo(e) : 'PENDIENTE',
        titulo: `${r.codigo}: ${r.descripcion.slice(0, 90)}`,
        href: ultima ? `/control-calidad/${id}/requisito/${r.codigo}?corrida=${ultima.id}` : undefined,
      };
    });
  // El puntaje técnico sale de los factores de evaluación: su peso es el puntaje máximo que dan.
  // Solo se muestra cuando los pesos parecen puntajes (suman al menos 10): con el peso por defecto
  // de 1 por factor, una suma sería un número sin sentido.
  const factores = reqs.filter((r) => r.categoria === 'factor_evaluacion' && r.estado_revision !== 'eliminado');
  const maximo = factores.reduce((a, r) => a + r.peso, 0);
  const puntaje =
    ultima && maximo >= 10
      ? factores.reduce(
          (a, r) => {
            const e = evsUltima.get(r.codigo);
            const est = e ? estadoEfectivo(e) : 'NO DETERMINABLE';
            if (est === 'CUMPLE') a.asegurado += r.peso;
            else if (est === 'NO CUMPLE') a.perdido += r.peso;
            else a.enDuda += r.peso;
            return a;
          },
          { asegurado: 0, enDuda: 0, perdido: 0, maximo },
        )
      : null;
  const hayBases = docs.some((d) => d.rol === 'bases' && !d.duplicado_de);
  const hayPendientes = reqs.some((r) => r.estado_revision === 'borrador') || !rev.requisitos_aprobados_en;
  const hoy = hoyLima();
  const faltan = rev.fecha_presentacion ? Math.round((Date.parse(`${rev.fecha_presentacion}T12:00:00Z`) - Date.parse(`${hoy}T12:00:00Z`)) / 86_400_000) : null;
  const tonoPlazo = faltan === null ? 'neutro' : faltan < 0 ? 'neutro' : faltan <= 2 ? 'rojo' : faltan <= 5 ? 'ambar' : 'neutro';

  return (
    <div>
      <Link href="/control-calidad" className="text-sm text-[var(--acento)]">
        ← Control de calidad
      </Link>

      {cfg.proveedor === 'simulado' && (
        <p className="mb-4 mt-3 rounded-lg border border-[var(--ambar)]/35 bg-[var(--ambar-suave)] px-4 py-2.5 text-sm text-[var(--ambar)]">
          <strong className="font-semibold">Modo simulado, sin IA.</strong> Los resultados de esta pantalla son de prueba y no sirven para decidir una presentación. Se cambia en Configuración.
        </p>
      )}

      <section className="panel mb-5 mt-3 p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1">
            <h1 className="line-clamp-2 text-2xl font-semibold leading-snug text-[var(--marino)]" title={rev.nombre}>
              {tituloConvocatoria(rev.nombre) ?? rev.nombre}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--suave)]">
              {[rev.entidad, rev.cliente ? `Cliente: ${rev.cliente}` : null, NOMBRE_OBJETO[rev.objeto], rev.id].filter(Boolean).join(' · ')}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {rev.fecha_presentacion && <Chip tono={tonoPlazo}>Presenta {cuando(rev.fecha_presentacion, hoy)}</Chip>}
            {/* Quién hizo la revisión que se muestra, no el modelo que está configurado hoy. */}
            {ultima ? (
              <span className="text-xs text-[var(--suave)]">{ultima.proveedor === 'manual' ? 'Revisión asistida' : `${ultima.proveedor} · ${ultima.modelo}`}</span>
            ) : (
              cfg.proveedor !== 'simulado' && <span className="text-xs text-[var(--suave)]">{cfg.proveedor} · {cfg.modelo}</span>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-x-10 gap-y-5 border-t border-[var(--borde)] pt-5">
          {veredicto ? (
            <>
              <Chip tono={veredicto.veredicto === 'CUMPLE' ? 'verde' : veredicto.veredicto === 'NO CUMPLE' ? 'rojo' : 'ambar'}>
                {veredicto.veredicto === 'PENDIENTE DE REVISIÓN' ? 'Por revisar' : veredicto.veredicto === 'CUMPLE' ? 'Cumple' : 'No cumple'}
              </Chip>
              <Cifra n={veredicto.conteos.cumple} de={veredicto.conteos.total} texto="admisión y calificación cumplen" color="var(--verde)" />
              <Cifra n={veredicto.conteos.no_cumple} de={veredicto.conteos.total} texto="admisión y calificación no cumplen" color="var(--rojo)" />
              <Cifra n={veredicto.conteos.no_determinable} de={veredicto.conteos.total} texto="admisión y calificación por revisar" color="var(--ambar)" />
              {puntaje && (
                <div className="border-l border-[var(--borde)] pl-10">
                  <p className="text-3xl font-semibold leading-none tabular-nums text-[var(--marino)]">
                    {puntaje.asegurado}
                    <span className="ml-1 text-sm font-normal text-[var(--suave)]">de {puntaje.maximo} puntos técnicos</span>
                  </p>
                  <p className="mt-1 text-xs text-[var(--suave)]">
                    asegurados{puntaje.enDuda > 0 && <span className="text-[var(--ambar)]"> · {puntaje.enDuda} en duda</span>}
                    {puntaje.perdido > 0 && <span className="text-[var(--rojo)]"> · {puntaje.perdido} perdidos</span>}
                  </p>
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-[var(--suave)]">
              {tramos.length ? `${tramos.length} ${tramos.length === 1 ? 'requisito identificado, sin evaluar' : 'requisitos identificados, sin evaluar'}` : 'Todavía no hay requisitos identificados.'}
            </p>
          )}
        </div>

        <div className="mt-5 border-t border-[var(--borde)] pt-5">
          <Ruta
            pasos={[
              { texto: 'Lectura', detalle: docs.length ? `${docs.length} documentos` : 'Sin documentos', hecho: docs.length > 0 && sinProcesar === 0, href: `/control-calidad/${id}?t=documentos` },
              { texto: 'Requisitos', detalle: reqs.length ? `${reqs.length} identificados` : 'Sin identificar', hecho: reqs.length > 0, href: `/control-calidad/${id}?t=requisitos` },
              { texto: 'Análisis', detalle: ultima ? 'Terminado' : 'Sin ejecutar', hecho: !!ultima, href: `/control-calidad/${id}?t=resultados` },
            ]}
          />
        </div>
      </section>

      <Proceso revision={id} />

      <div className="mb-5 inline-flex gap-1 rounded-xl bg-white p-1 shadow-[var(--sombra)]">
        {PESTANAS.map(([k, n]) => (
          <Link key={k} href={`/control-calidad/${id}?t=${k}`} className={`rounded-lg px-5 py-2 text-sm transition-colors ${t === k ? 'bg-[var(--marino)] font-semibold text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`}>
            {n}
          </Link>
        ))}
      </div>

      {t === 'documentos' && (
        <section className="space-y-4">
          <div className="panel p-4">
            <SubirArchivos revision={id} />
          </div>
          <div className="panel overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--fondo)] text-left text-xs uppercase text-[var(--suave)]">
                <tr>
                  <th className="px-3 py-2">Código</th>
                  <th className="px-3 py-2">Archivo</th>
                  <th className="px-3 py-2">Rol</th>
                  <th className="px-3 py-2">Tipo</th>
                  <th className="px-3 py-2">Idioma</th>
                  <th className="px-3 py-2">Lectura</th>
                  <th className="px-3 py-2">Traducción de</th>
                </tr>
              </thead>
              <tbody>
                {docs.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-[var(--suave)]">
                      Cargue los documentos del concurso y nuestra propuesta.
                    </td>
                  </tr>
                )}
                {docs.map((d) => {
                  const disc = json<Discrepancias | null>(d.discrepancias, null);
                  return (
                    <tr key={d.id} className="border-t border-[var(--borde)] align-top">
                      <td className="px-3 py-2 tabular">{d.codigo}</td>
                      <td className="px-3 py-2">
                        <a href={`/api/qc/documentos/${d.id}/archivo`} target="_blank" className="text-[var(--acento)]">
                          {d.nombre_original}
                        </a>
                        {d.duplicado_de && <div className="text-xs text-[var(--ambar)]">Duplicado de {d.duplicado_de}; no se usa.</div>}
                        {d.error && <div className="text-xs text-[var(--rojo)]">{d.error}</div>}
                        {d.observaciones && <div className="text-xs text-[var(--suave)]">{d.observaciones}</div>}
                        {disc?.hay_diferencias && (
                          <div className="mt-1 rounded bg-[var(--ambar-suave)] px-2 py-1 text-xs text-[var(--ambar)]">
                            La traducción difiere del original en cifras o fechas: solo en original {[...disc.solo_en_original.numeros, ...disc.solo_en_original.fechas].join(', ') || '—'}; solo en traducción{' '}
                            {[...disc.solo_en_traduccion.numeros, ...disc.solo_en_traduccion.fechas].join(', ') || '—'}.
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2">{d.rol === 'bases' ? 'Concurso' : 'Nuestra propuesta'}</td>
                      <td className="px-3 py-2">{d.tipo ? (NOMBRE_TIPO_DOCUMENTO[d.tipo] ?? d.tipo) : '—'}</td>
                      <td className="px-3 py-2">{d.idioma ? (NOMBRE_IDIOMA[d.idioma] ?? d.idioma) : '—'}</td>
                      <td className="px-3 py-2">
                        {d.legibilidad ? NOMBRE_LEGIBILIDAD[d.legibilidad] : d.estado === 'error' ? 'Error' : 'Pendiente'}
                        {d.paginas ? <span className="text-xs text-[var(--suave)]"> · {d.paginas_legibles}/{d.paginas} pág.</span> : null}
                      </td>
                      <td className="px-3 py-2">
                        <FormAccion accion={fijarTraduccion} className="flex gap-1">
                          <input type="hidden" name="revision" value={id} />
                          <input type="hidden" name="documento" value={d.id} />
                          <select name="original" defaultValue={d.traduccion_de ?? ''} className="max-w-[9rem] rounded border border-[var(--borde)] px-1 py-1 text-xs">
                            <option value="">No es traducción</option>
                            {docs.filter((o) => o.id !== d.id && !o.duplicado_de).map((o) => (
                              <option key={o.id} value={o.codigo}>
                                {o.codigo} {o.nombre_original.slice(0, 18)}
                              </option>
                            ))}
                          </select>
                          <button className="rounded border border-[var(--borde)] px-2 text-xs">Fijar</button>
                        </FormAccion>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <BotonAccion revision={id} accion="completo" texto={ultima ? 'Analizar de nuevo' : 'Analizar documentos'} deshabilitado={!hayBases || !docs.some((d) => d.rol === 'expediente' && !d.duplicado_de) || enMarcha} />
            <FormAccion accion={eliminarRevisionAccion} className="ml-auto">
              <input type="hidden" name="revision" value={id} />
              <BotonConfirmar
                mensaje={`¿Eliminar la revisión «${rev.nombre}»? Se borran sus documentos, requisitos y análisis, y no se puede deshacer.`}
                className="text-sm text-[var(--rojo)]"
              >
                Eliminar revisión
              </BotonConfirmar>
            </FormAccion>
          </div>
        </section>
      )}

      {t === 'requisitos' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-[var(--suave)]">Los requisitos se identifican automáticamente al analizar.</p>
            <span className="ml-auto" />
            <BotonAccion revision={id} accion="completo" texto="Analizar de nuevo con estos requisitos" deshabilitado={reqs.length === 0 || enMarcha} />
          </div>
          {reqs.length === 0 ? (
            <div className="panel p-8 text-center text-[var(--suave)]">Aún no hay requisitos. Se identifican al analizar los documentos.</div>
          ) : (
            <div className="space-y-2">
              {reqs.map((r) => (
                <details key={r.codigo} className="panel px-4 py-3">
                  <summary className="cursor-pointer text-sm">
                    <span className="tabular mr-2 font-semibold">{r.codigo}</span>
                    <span className="mr-2 rounded bg-[var(--fondo)] px-2 py-0.5 text-xs">{NOMBRE_CATEGORIA[r.categoria]}</span>
                    {r.eliminatorio ? <span className="mr-2 rounded bg-[var(--rojo-suave)] px-2 py-0.5 text-xs text-[var(--rojo)]">Eliminatorio</span> : null}
                    {r.descripcion}
                  </summary>
                  <FormAccion accion={guardarRequisito} className="mt-3 grid gap-3 sm:grid-cols-2">
                    <input type="hidden" name="revision" value={id} />
                    <input type="hidden" name="codigo" value={r.codigo} />
                    <label className="text-sm sm:col-span-2">
                      Descripción
                      <textarea name="descripcion" defaultValue={r.descripcion} rows={2} className="mt-1 w-full rounded border border-[var(--borde)] px-2 py-1" />
                    </label>
                    <label className="text-sm sm:col-span-2">
                      Condición
                      <textarea name="condicion" defaultValue={r.condicion} rows={2} className="mt-1 w-full rounded border border-[var(--borde)] px-2 py-1" />
                    </label>
                    <label className="text-sm">
                      Categoría
                      <select name="categoria" defaultValue={r.categoria} className="mt-1 w-full rounded border border-[var(--borde)] px-2 py-1">
                        {CATEGORIAS.map((c) => (
                          <option key={c} value={c}>
                            {NOMBRE_CATEGORIA[c]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      Peso
                      <input name="peso" type="number" step="0.5" min="0" max="100" defaultValue={r.peso} className="mt-1 w-full rounded border border-[var(--borde)] px-2 py-1" />
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="eliminatorio" defaultChecked={!!r.eliminatorio} /> Eliminatorio
                    </label>
                    <div className="flex items-center gap-3 sm:justify-end">
                      <button className="rounded-lg bg-[var(--marino)] px-4 py-1.5 text-sm text-white">Guardar</button>
                      <BotonConfirmar accion={quitarRequisito} mensaje={`¿Quitar el requisito ${r.codigo}? Dejará de evaluarse en los próximos análisis.`} className="text-sm text-[var(--rojo)]">
                        Quitar
                      </BotonConfirmar>
                    </div>
                  </FormAccion>
                </details>
              ))}
            </div>
          )}
          <details className="panel px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium">Añadir un requisito manualmente</summary>
            <FormAccion accion={nuevoRequisito} className="mt-3 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="revision" value={id} />
              <label className="text-sm sm:col-span-2">
                Descripción
                <textarea name="descripcion" required rows={2} className="mt-1 w-full rounded border border-[var(--borde)] px-2 py-1" />
              </label>
              <label className="text-sm sm:col-span-2">
                Condición
                <textarea name="condicion" rows={2} className="mt-1 w-full rounded border border-[var(--borde)] px-2 py-1" />
              </label>
              <label className="text-sm">
                Categoría
                <select name="categoria" defaultValue="calificacion" className="mt-1 w-full rounded border border-[var(--borde)] px-2 py-1">
                  {CATEGORIAS.map((c) => (
                    <option key={c} value={c}>
                      {NOMBRE_CATEGORIA[c]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="eliminatorio" /> Eliminatorio
              </label>
              <button className="w-fit rounded-lg bg-[var(--marino)] px-4 py-1.5 text-sm text-white">Añadir</button>
            </FormAccion>
          </details>
        </section>
      )}

      {t === 'resultados' && (
        <Resultados id={id} filtro={sp.f} enMarcha={enMarcha} />
      )}
    </div>
  );
}

function Resultados({ id, filtro, enMarcha }: { id: string; filtro?: string; enMarcha: boolean }) {
  const base = db();
  const docs = documentosDe(base, id);
  const reqs = requisitosDe(base, id);
  const corridas = corridasDe(base, id);
  const c = corridas.find((x) => x.estado === 'terminada');
  if (!c)
    return (
      <div className="panel p-8 text-center text-[var(--suave)]">
        {enMarcha ? 'Analizando… el resultado aparece aquí en cuanto termine.' : 'Todavía no hay un análisis terminado. Cargue los documentos del concurso y de la propuesta en «Documentos».'}
      </div>
    );
  const v = json<Veredicto | null>(c.veredicto, null);
  const evs = new Map(evaluacionesDe(base, c.id).map((e) => [e.requisito, e]));
  // Los botones cuentan lo mismo que muestra la lista: todos los requisitos, factores incluidos.
  const n = { total: 0, cumple: 0, no_cumple: 0, no_determinable: 0 };
  for (const r of reqs) {
    const e = evs.get(r.codigo);
    const est = e ? estadoEfectivo(e) : 'NO DETERMINABLE';
    n.total++;
    if (est === 'CUMPLE') n.cumple++;
    else if (est === 'NO CUMPLE') n.no_cumple++;
    else n.no_determinable++;
  }
  const bloquean = v?.eliminatorios_no_determinables.length ?? 0;
  const filas = reqs.filter((r) => {
    const e = evs.get(r.codigo);
    return !filtro || (e ? estadoEfectivo(e) === (filtro as Estado) : false);
  });
  return (
    <section className="space-y-4">
      {v && (
        <div className="panel flex flex-wrap items-center gap-3 p-4 text-sm">
          <Link href={`/control-calidad/${id}?t=resultados`} className={`rounded-full px-3 py-1 ${!filtro ? 'bg-[var(--marino)] text-white' : 'bg-[var(--fondo)]'}`}>Todos ({n.total})</Link>
          <Link href={`/control-calidad/${id}?t=resultados&f=CUMPLE`} className="rounded-full bg-[var(--verde-suave)] px-3 py-1 text-[var(--verde)]">Cumple ({n.cumple})</Link>
          <Link href={`/control-calidad/${id}?t=resultados&f=NO CUMPLE`} className="rounded-full bg-[var(--rojo-suave)] px-3 py-1 text-[var(--rojo)]">No cumple ({n.no_cumple})</Link>
          <Link href={`/control-calidad/${id}?t=resultados&f=NO DETERMINABLE`} className="rounded-full bg-[var(--ambar-suave)] px-3 py-1 text-[var(--ambar)]">No determinable ({n.no_determinable})</Link>
          <span className="tabular ml-2 text-[var(--suave)]">
            {v.veredicto === 'PENDIENTE DE REVISIÓN'
              ? `Falta revisar ${bloquean} ${bloquean === 1 ? 'requisito eliminatorio' : 'requisitos eliminatorios'} para dar el veredicto`
              : `Cumplimiento ponderado ${pct(v.cumplimiento_pct)}`}
          </span>
          <BotonEnlace href={`/api/qc/revisiones/${id}/excel?corrida=${c.id}`} tono="primario" className="ml-auto">
            Descargar Excel
          </BotonEnlace>
        </div>
      )}
      <div className="hidden grid-cols-[1fr_72px_1fr] items-end gap-0 px-1 md:grid">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--marino)]"><i className="h-2.5 w-2.5 rounded-sm bg-[var(--marino)]" />Lo que exige el concurso</div>
        <div />
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--marino)]"><i className="h-2.5 w-2.5 rounded-sm bg-[var(--acento)]" />Lo que ofrece nuestra propuesta</div>
      </div>
      <div className="space-y-3">
        {filas.length === 0 && <div className="panel p-8 text-center text-[var(--suave)]">Ningún requisito coincide con el filtro.</div>}
        {filas.map((r) => {
          const e = evs.get(r.codigo);
          const est = e ? estadoEfectivo(e) : null;
          const color = est === 'CUMPLE' ? 'var(--verde)' : est === 'NO CUMPLE' ? 'var(--rojo)' : 'var(--ambar)';
          const fondo = est === 'CUMPLE' ? 'var(--verde-suave)' : est === 'NO CUMPLE' ? 'var(--rojo-suave)' : 'var(--ambar-suave)';
          const citas = e ? json<{ document_id: string; page: number; excerpt: string }[]>(e.evidencia, []) : [];
          const refs = json<{ documento: string; pagina: number; numeral: string | null }[]>(r.referencias, []);
          const faltante = e ? json<string[]>(e.faltante, []) : [];
          const nombreDoc = (cod: string) => docs.find((d) => d.codigo === cod)?.nombre_original ?? cod;
          return (
            <Link key={r.codigo} href={`/control-calidad/${id}/requisito/${r.codigo}?corrida=${c.id}`} className="group grid items-stretch gap-2 md:grid-cols-[1fr_72px_1fr] md:gap-0">
              <div className="panel p-4 transition-shadow group-hover:shadow-[0_14px_30px_-14px_rgba(0,31,61,0.45)]" style={{ borderLeft: '4px solid var(--marino)' }}>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--suave)]">
                  <span className="tabular font-semibold text-[var(--marino)]">{r.codigo}</span>
                  <span>{NOMBRE_CATEGORIA[r.categoria]}</span>
                  {r.eliminatorio ? <span className="rounded bg-[var(--rojo-suave)] px-1.5 py-0.5 font-medium text-[var(--rojo)]">Eliminatorio</span> : null}
                </div>
                <p className="mt-1.5 text-sm text-[var(--texto)]">{r.descripcion}</p>
                {refs[0] && <p className="mt-2 text-xs text-[var(--suave)]">Bases: {nombreDoc(refs[0].documento)}, p. {refs[0].pagina}{refs[0].numeral ? `, numeral ${refs[0].numeral}` : ''}</p>}
              </div>
              <div className="relative hidden items-center justify-center md:flex" aria-hidden>
                <span className="absolute inset-y-1/2 left-0 right-0 h-0 border-t-2" style={{ borderColor: color, borderStyle: est === 'CUMPLE' ? 'solid' : 'dashed' }} />
                <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-white text-sm font-bold shadow-[var(--sombra)]" style={{ border: `2px solid ${color}`, color }}>
                  {est === 'CUMPLE' ? '✓' : est === 'NO CUMPLE' ? '✕' : '?'}
                </span>
              </div>
              {citas.length > 0 ? (
                <div className="panel p-4 transition-shadow group-hover:shadow-[0_14px_30px_-14px_rgba(0,31,61,0.45)]" style={{ borderLeft: '4px solid var(--acento)' }}>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--suave)]">
                    <span className="font-semibold text-[var(--marino)]">{nombreDoc(citas[0]!.document_id)}</span>
                    <span>p. {citas[0]!.page}</span>
                    {citas.length > 1 && <span>+{citas.length - 1} más</span>}
                    {est && <Insignia valor={est} />}
                    {e?.correccion_estado && <span>Corregido por el auditor</span>}
                  </div>
                  <blockquote className="mt-1.5 line-clamp-3 text-sm text-[var(--texto)]">«{citas[0]!.excerpt}»</blockquote>
                  {e?.razon && <p className="mt-2 text-xs text-[var(--suave)]">{e.razon}</p>}
                </div>
              ) : (
                <div className="flex flex-col justify-center rounded-[14px] border border-dashed p-4" style={{ borderColor: color, background: fondo }}>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--suave)]">
                    {est && <Insignia valor={est} />}
                    <span>Sin cita de la propuesta</span>
                  </div>
                  <p className="mt-1.5 text-sm text-[var(--texto)]">{faltante[0] ?? e?.razon ?? 'No se evaluó.'}</p>
                </div>
              )}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

const pct = (n: number | null) => (n === null ? 'sin datos' : `${n.toLocaleString('es-PE', { maximumFractionDigits: 1 })} %`);

function _Dato({ t, v }: { t: string; v: string }) {
  return (
    <div>
      <div className="text-xs uppercase text-[var(--suave)]">{t}</div>
      <div className="tabular mt-1 text-xl font-semibold text-[var(--marino)]">{v}</div>
    </div>
  );
}

/** Una cifra del veredicto: el número grande y, debajo, de qué es. */
function Cifra({ n, de, texto, color }: { n: number; de: number; texto: string; color: string }) {
  return (
    <div>
      <p className="text-3xl font-semibold leading-none tabular-nums" style={{ color: n === 0 ? 'var(--suave)' : color }}>
        {n}
        <span className="ml-1 text-sm font-normal text-[var(--suave)]">de {de}</span>
      </p>
      <p className="mt-1 text-xs text-[var(--suave)]">{texto}</p>
    </div>
  );
}
