import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { documentosDe, evaluacion, obtenerCorrida, requisitoPorCodigo } from '@/core/qc/repo';
import { NOMBRE_CATEGORIA, estadoEfectivo, json, type Estado } from '@/core/qc/tipos';
import { Insignia } from '@/components/qc/Insignia';
import { analizarFallaAccion, corregir } from '../../../acciones';
import { FormAccion } from '@/components/FormAccion';

export const dynamic = 'force-dynamic';

export default async function Detalle({ params, searchParams }: { params: Promise<{ id: string; req: string }>; searchParams: Promise<{ corrida?: string }> }) {
  const { id, req } = await params;
  const { corrida } = await searchParams;
  const base = db();
  const r = requisitoPorCodigo(base, id, req);
  const c = corrida ? obtenerCorrida(base, corrida) : undefined;
  if (!r || !c || c.revision_id !== id) notFound();
  const e = evaluacion(base, c.id, req);
  const docs = documentosDe(base, id);
  const nombre = (cod: string) => docs.find((d) => d.codigo === cod);
  const citas = e ? json<{ evidence_id: string; document_id: string; page: number; excerpt: string }[]>(e.evidencia, []) : [];
  const faltante = e ? json<string[]>(e.faltante, []) : [];
  const contra = e ? json<string[]>(e.contradicciones, []) : [];
  const num = e ? json<Record<string, unknown> | null>(e.chequeo_numerico, null) : null;
  const falla = e?.analisis_falla ? json<{ what_bases_require: string; gap: string; what_to_review: string[] } | null>(e.analisis_falla, null) : null;
  const refs = json<{ documento: string; pagina: number; numeral: string | null }[]>(r.referencias, []);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link href={`/control-calidad/${id}?t=resultados`} className="text-sm text-[var(--acento)]">
        ← Resultados
      </Link>
      <div>
        <div className="text-sm text-[var(--suave)]">
          {r.codigo} · {NOMBRE_CATEGORIA[r.categoria]}
          {r.eliminatorio ? ' · Eliminatorio' : ''}
        </div>
        <h1 className="text-xl font-semibold text-[var(--marino)]">{r.descripcion}</h1>
        {r.condicion && <p className="mt-1 text-sm text-[var(--suave)]">{r.condicion}</p>}
        {refs.length > 0 && (
          <p className="mt-1 text-xs text-[var(--suave)]">
            Bases:{' '}
            {refs.map((x, i) => {
              const d = nombre(x.documento);
              return (
                <span key={i}>
                  {d ? (
                    <a className="text-[var(--acento)]" target="_blank" href={`/api/qc/documentos/${d.id}/archivo#page=${x.pagina}`}>
                      {d.nombre_original} p.{x.pagina}
                    </a>
                  ) : (
                    `${x.documento} p.${x.pagina}`
                  )}
                  {x.numeral ? ` n.${x.numeral}` : ''}
                  {i < refs.length - 1 ? '; ' : ''}
                </span>
              );
            })}
          </p>
        )}
      </div>

      {!e ? (
        <div className="panel p-6 text-[var(--suave)]">Este requisito no se evaluó en el análisis.</div>
      ) : (
        <>
          <div className="panel space-y-2 p-5">
            <div className="flex items-center gap-3">
              <Insignia valor={estadoEfectivo(e)} />
              {e.correccion_estado && <span className="text-xs text-[var(--suave)]">Sistema: {e.estado} · corregido por el auditor</span>}
            </div>
            <p className="text-sm">{e.razon}</p>
            {e.correccion_motivo && <p className="text-sm text-[var(--suave)]">Motivo de la corrección: {e.correccion_motivo}</p>}
            {num && typeof num.offered === 'number' && (
              <p className="tabular text-sm text-[var(--suave)]">
                Cálculo: ofrecido {String(num.offered)} frente a lo exigido {String(num.required)} ({String(num.unit ?? '')})
              </p>
            )}
          </div>

          <div className="panel p-5">
            <h2 className="mb-2 font-semibold">Evidencia</h2>
            {citas.length === 0 ? (
              <p className="text-sm text-[var(--suave)]">No se encontró evidencia.</p>
            ) : (
              <ul className="space-y-3">
                {citas.map((x, i) => {
                  const d = nombre(x.document_id);
                  return (
                    <li key={i} className="text-sm">
                      {d ? (
                        <a className="font-medium text-[var(--acento)]" target="_blank" href={`/api/qc/documentos/${d.id}/archivo#page=${x.page}`}>
                          {d.nombre_original}, página {x.page}
                        </a>
                      ) : (
                        <span className="font-medium">{x.document_id}, página {x.page}</span>
                      )}
                      <blockquote className="mt-1 border-l-2 border-[var(--borde)] pl-3 text-[var(--suave)]">«{x.excerpt}»</blockquote>
                    </li>
                  );
                })}
              </ul>
            )}
            {faltante.length > 0 && (
              <div className="mt-4">
                <h3 className="text-sm font-semibold text-[var(--ambar)]">Evidencia faltante</h3>
                <ul className="list-disc pl-5 text-sm">{faltante.map((f, i) => <li key={i}>{f}</li>)}</ul>
              </div>
            )}
            {contra.length > 0 && (
              <div className="mt-4">
                <h3 className="text-sm font-semibold text-[var(--rojo)]">Contradicciones</h3>
                <ul className="list-disc pl-5 text-sm">{contra.map((f, i) => <li key={i}>{f}</li>)}</ul>
              </div>
            )}
          </div>

          {estadoEfectivo(e) !== 'CUMPLE' && (
            <div className="panel space-y-3 p-5">
              <h2 className="font-semibold">Análisis de la falla</h2>
              {falla ? (
                <div className="space-y-2 text-sm">
                  <p><strong>Lo que exigen las bases:</strong> {falla.what_bases_require}</p>
                  <p><strong>Brecha:</strong> {falla.gap}</p>
                  {falla.what_to_review.length > 0 && <ul className="list-disc pl-5">{falla.what_to_review.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                </div>
              ) : (
                <FormAccion accion={analizarFallaAccion}>
                  <input type="hidden" name="revision" value={id} />
                  <input type="hidden" name="corrida" value={c.id} />
                  <input type="hidden" name="requisito" value={req} />
                  <button className="rounded-lg border border-[var(--borde)] px-4 py-2 text-sm">Analizar falla</button>
                </FormAccion>
              )}
            </div>
          )}

          <FormAccion accion={corregir} className="panel space-y-3 p-5">
            <h2 className="font-semibold">Corrección del auditor</h2>
            <input type="hidden" name="revision" value={id} />
            <input type="hidden" name="corrida" value={c.id} />
            <input type="hidden" name="requisito" value={req} />
            <div className="flex flex-wrap gap-3">
              <select name="estado" defaultValue={estadoEfectivo(e)} className="rounded border border-[var(--borde)] px-2 py-1.5 text-sm">
                {(['CUMPLE', 'NO CUMPLE', 'NO DETERMINABLE'] as Estado[]).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <input name="motivo" required minLength={5} placeholder="Motivo (obligatorio)" className="min-w-[16rem] flex-1 rounded border border-[var(--borde)] px-3 py-1.5 text-sm" />
              <button className="rounded-lg bg-[var(--marino)] px-4 py-1.5 text-sm text-white">Guardar corrección</button>
            </div>
            <p className="text-xs text-[var(--suave)]">Toda corrección queda en la bitácora con su autor, el valor anterior y el motivo.</p>
          </FormAccion>
        </>
      )}
    </div>
  );
}
