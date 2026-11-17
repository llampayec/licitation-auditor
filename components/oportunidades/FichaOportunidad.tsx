import Link from 'next/link';
import { db } from '@/lib/db';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { diasHabiles, hoyLima } from '@/core/cartera/engine/deadlines';
import { contextoDecision } from '@/core/postulaciones/db/consultas';
import { obtenerOportunidad } from '@/core/postulaciones/db/repo';
import { MOTIVOS_DESCARTE } from '@/core/postulaciones/db/schema';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { valoresFiltro } from '@/core/cartera/db/consultas';
import { BotonEnvio } from '@/components/BotonEnvio';
import { BotonSeace, fechaCorta, soles } from '@/components/cartera/ui';
import { decidirOportunidad } from '@/app/(plataforma)/oportunidades/acciones';
import { FormAccion } from '@/components/FormAccion';

const LINEAS_BASE = ['Hospitales', 'Carreteras', 'Colegios', 'Agua y saneamiento', 'Servicios de suelos y afines'];
const RESULTADO: Record<string, string> = {
  GANO: 'Ganó el cliente', NO_GANO: 'No ganó', DESCALIFICADO_ERROR_FORMAL: 'Descalificada por error formal', DESIERTO: 'Desierto', NULO: 'Nulo',
};
const SITUACION: Record<string, string> = {
  EN_PREPARACION: 'En preparación', PRESENTADA: 'Presentada, sin resultado', GANADA: 'Ganada', NO_GANADA: 'No ganada', CERRADA: 'Cerrada',
};

const CATEGORIA: Record<string, string> = { services: 'Servicios', works: 'Obras', goods: 'Bienes', consultingServices: 'Consultoría' };
const campo = 'rounded-lg border border-[var(--borde)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--acento)]';

export async function FichaOportunidad({ id, cerrarHref, faltaLinea }: { id: string; cerrarHref: string; faltaLinea?: boolean }) {
  const base = db();
  const o = obtenerOportunidad(base, id);
  if (!o) return null;
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const ctx = contextoDecision(base, o, hoy, cfg.feriadosSet);
  const faltan = o.presentacion && o.presentacion >= hoy ? diasHabiles(hoy, o.presentacion, cfg.feriadosSet) : null;
  const lineas = [...new Set([...LINEAS_BASE, ...valoresFiltro(base).lineas])].sort();
  const pendiente = o.estado === 'NUEVA' || o.estado === 'EVALUANDO';
  const otrasEnSemana = ctx.semana.filter((s) => s.nomenclatura !== o.nomenclatura);
  const mismoDia = otrasEnSemana.filter((s) => s.fecha === o.presentacion).length;

  return (
    <>
      <Link href={cerrarHref} scroll={false} aria-label="Cerrar" className="fixed inset-0 z-30 bg-[var(--marino)]/25 backdrop-blur-[2px]" />
      <aside aria-label="Ficha de la oportunidad" className="fixed inset-y-0 right-0 z-40 w-full max-w-2xl overflow-y-auto bg-[var(--fondo)] shadow-2xl">
        <header className="sticky top-0 z-10 border-b border-[var(--borde)] bg-white/90 px-6 py-5 backdrop-blur">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-xl font-bold leading-snug text-[var(--marino)]">{tituloConvocatoria(o.objeto, 400) ?? o.nomenclatura ?? o.ocid}</h2>
              <p className="mt-0.5 text-sm text-[var(--suave)]">{[o.nomenclatura, o.entidad].filter(Boolean).join(" · ")}</p>
            </div>
            <Link href={cerrarHref} scroll={false} className="shrink-0 rounded-lg px-3 py-1.5 text-sm text-[var(--suave)] hover:bg-stone-100">Cerrar ✕</Link>
          </div>
        </header>

        <div className="space-y-4 p-6">
          <section className="panel grid grid-cols-2 gap-4 p-5">
            <div>
              <p className="text-xs text-[var(--suave)]">Faltan para presentar</p>
              <p className="tabular text-3xl font-bold text-[var(--marino)]">
                {faltan === null ? '—' : faltan === 0 ? 'Hoy' : `${faltan} ${faltan === 1 ? 'día hábil' : 'días hábiles'}`}
              </p>
              <p className="text-sm text-[var(--suave)]">{o.presentacion ? fechaCorta(o.presentacion) : 'Sin fecha publicada'}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--suave)]">Valor referencial</p>
              <p className="tabular text-3xl font-bold text-[var(--marino)]">{o.valor_referencial ? soles(o.valor_referencial, o.moneda) : '—'}</p>
              <p className="text-sm text-[var(--suave)]">{o.valor_referencial ? '' : 'Sin valor publicado'}</p>
            </div>
          </section>

          <section className="panel space-y-3 p-5">
            <h3 className="text-sm font-semibold text-[var(--marino)]">La convocatoria</h3>
            <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-[var(--suave)]">Entidad</dt><dd>{o.entidad ?? '—'}</dd>
              <dt className="text-[var(--suave)]">Región</dt><dd>{o.region ?? '—'}</dd>
              <dt className="text-[var(--suave)]">Tipo</dt><dd>{[o.tipo, o.categoria ? (CATEGORIA[o.categoria] ?? o.categoria) : null].filter(Boolean).join(' · ') || '—'}</dd>
              <dt className="text-[var(--suave)]">Línea sugerida</dt><dd>{o.linea_sugerida ?? 'Sin línea: se elige al postular'}</dd>
              <dt className="text-[var(--suave)]">Publicada</dt><dd>{o.publicada_en ? fechaCorta(o.publicada_en) : '—'}</dd>
              <dt className="text-[var(--suave)]">Objeto completo</dt><dd className="leading-snug">{o.objeto ?? '—'}</dd>
            </dl>
            <div className="flex flex-wrap items-center gap-3 border-t border-[var(--borde)] pt-3">
              {o.fuente === 'OXI' ? (
                <>
                  {o.url && (
                    <a href={o.url} target="_blank" rel="noreferrer" className="rounded-lg bg-[var(--marino)] px-3.5 py-1.5 text-sm font-medium text-white hover:bg-[var(--marino-2)]">
                      Ver la convocatoria
                    </a>
                  )}
                  <span className="text-xs text-[var(--suave)]">Obras por Impuestos: no pasa por el SEACE. Encontrada en internet; confirme los datos en la fuente.</span>
                </>
              ) : (
                <>
                  <BotonSeace nomenclatura={o.nomenclatura} />
                  <span className="text-xs text-[var(--suave)]">Bases, cronograma y anexos están en el SEACE.</span>
                </>
              )}
            </div>
          </section>

          <section className="panel space-y-3 p-5">
            <h3 className="text-sm font-semibold text-[var(--marino)]">Antecedentes con esta entidad</h3>
            {ctx.antecedentes.length === 0 ? (
              <p className="text-sm text-[var(--suave)]">GBO no tiene postulaciones registradas con esta entidad.</p>
            ) : (
              <>
                <p className="text-sm">
                  <b>{ctx.antecedentes.length}</b> {ctx.antecedentes.length === 1 ? 'postulación' : 'postulaciones'} · <b className="text-[var(--verde)]">{ctx.ganadas}</b> {ctx.ganadas === 1 ? 'ganada' : 'ganadas'} · <b>{ctx.noGanadas}</b> sin ganar
                </p>
                <ul className="divide-y divide-[var(--borde)] text-sm">
                  {ctx.antecedentes.slice(0, 6).map((a) => (
                    <li key={a.proceso_id} className="flex items-start justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p className="line-clamp-2 font-medium text-[var(--marino)]">{tituloConvocatoria(a.objeto) ?? a.nomenclatura}</p>
                        <p className="text-xs text-[var(--suave)]">{a.nomenclatura}{a.presentacion ? ` · ${fechaCorta(a.presentacion)}` : ''}</p>
                      </div>
                      <span className="shrink-0 rounded-md bg-stone-100 px-2 py-0.5 text-xs text-stone-700">{a.resultado ? RESULTADO[a.resultado] : SITUACION[a.situacion]}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section className="panel space-y-3 p-5">
            <h3 className="text-sm font-semibold text-[var(--marino)]">Carga del equipo</h3>
            <p className="text-sm"><b>{ctx.enPreparacion}</b> {ctx.enPreparacion === 1 ? 'propuesta en preparación' : 'propuestas en preparación'} ahora.</p>
            {o.presentacion && (
              otrasEnSemana.length === 0 ? (
                <p className="text-sm text-[var(--suave)]">Ninguna otra presentación la semana del {fechaCorta(o.presentacion)}.</p>
              ) : (
                <>
                  <p className="text-sm">
                    {otrasEnSemana.length} {otrasEnSemana.length === 1 ? 'presentación más' : 'presentaciones más'} esa misma semana
                    {mismoDia > 0 && <>, <b className="text-[var(--rojo)]">{mismoDia} el mismo día</b></>}:
                  </p>
                  <ul className="space-y-1.5 text-sm">
                    {otrasEnSemana.map((s) => (
                      <li key={s.proceso_id} className="flex justify-between gap-3">
                        <span className="min-w-0 truncate">{tituloConvocatoria(s.objeto, 80) ?? s.nomenclatura}</span>
                        <span className="tabular shrink-0 text-[var(--suave)]">{fechaCorta(s.fecha)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )
            )}
          </section>

          {pendiente && (
            <section className="panel space-y-4 p-5">
              <h3 className="text-sm font-semibold text-[var(--marino)]">Decisión</h3>
              <FormAccion accion={decidirOportunidad} className="space-y-3">
                <input type="hidden" name="id" value={o.id} />
                <input type="hidden" name="volver" value={cerrarHref} />
                <textarea name="nota" rows={2} maxLength={500} placeholder="Nota de la decisión (opcional)" className={`${campo} w-full`} />
                {faltaLinea && <p className="text-sm text-[var(--rojo)]">Elija la línea antes de postular.</p>}
                <div className="flex flex-wrap items-center gap-2">
                  {o.linea_sugerida ? (
                    <input type="hidden" name="linea" value={o.linea_sugerida} />
                  ) : (
                    <select name="linea" defaultValue="" className={campo} aria-label="Línea">
                      <option value="">Línea (obligatoria para postular)…</option>
                      {lineas.map((l) => <option key={l}>{l}</option>)}
                    </select>
                  )}
                  <BotonEnvio name="accion" value="POSTULAR" enCurso="Pasando…" className="rounded-lg bg-[var(--marino)] px-5 py-2 text-sm font-medium text-white hover:bg-[var(--marino-2)]">Postular</BotonEnvio>
                  {o.estado !== 'EVALUANDO' && (
                    <BotonEnvio name="accion" value="EVALUANDO" enCurso="Guardando…" className="rounded-lg border border-[var(--borde)] bg-white px-4 py-2 text-sm hover:bg-[var(--acento-suave)]">Seguir evaluando</BotonEnvio>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--borde)] pt-3">
                  <select name="motivo" defaultValue="" className={campo} aria-label="Motivo del descarte">
                    <option value="">Motivo del descarte…</option>
                    {MOTIVOS_DESCARTE.map((m) => <option key={m}>{m}</option>)}
                  </select>
                  <BotonEnvio name="accion" value="DESCARTAR" enCurso="Descartando…" className="rounded-lg px-4 py-2 text-sm text-[var(--rojo)] hover:bg-[var(--rojo-suave)]">Descartar</BotonEnvio>
                </div>
              </FormAccion>
            </section>
          )}
          {!pendiente && (
            <p className="text-sm text-[var(--suave)]">
              {o.estado === 'POSTULAR' ? 'Esta convocatoria pasó a la preparación de propuestas.' : `Descartada · ${o.motivo_descarte ?? ''}`}
              {o.nota ? ` · ${o.nota}` : ''}
            </p>
          )}
        </div>
      </aside>
    </>
  );
}
