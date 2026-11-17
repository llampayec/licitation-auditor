import Link from 'next/link';
import { db } from '@/lib/db';
import { configIA } from '@/core/qc/ia/cliente';
import { listarRevisiones } from '@/core/qc/repo';
import { NOMBRE_OBJETO, json, type Veredicto } from '@/core/qc/tipos';
import { fechaCorta } from '@/components/cartera/ui';
import { Insignia } from '@/components/qc/Insignia';
import { AnilloMini, type EstadoTramo } from '@/components/qc/Anillo';

export const dynamic = 'force-dynamic';

export default function ControlCalidad() {
  const cfg = configIA();
  const filas = listarRevisiones(db());
  return (
    <div>
      <section className="tablero mb-6 flex flex-wrap items-end justify-between gap-6 p-8 lg:p-10">
        <div className="max-w-xl">
          <h1 className="text-4xl leading-[1.05] sm:text-5xl">Control de calidad documental</h1>
          <p className="mt-3 text-sm text-white/70">Ponga la propuesta frente a lo que exige el concurso. Cada requisito queda con su veredicto y su evidencia, antes de presentar.</p>
        </div>
        <Link href="/control-calidad/nueva" className="rounded-xl bg-[var(--cian)] px-5 py-3 text-sm font-bold text-[var(--marino-3)] shadow-[0_0_0_6px_rgba(63,208,240,0.15)] transition-transform hover:-translate-y-0.5">
          Nueva revisión
        </Link>
      </section>
      {cfg.proveedor === 'simulado' && (
        <div className="mb-4 rounded-xl border border-[var(--ambar)]/40 bg-[var(--ambar-suave)] px-4 py-3 text-sm">
          <strong>Modo simulado:</strong> no se usa inteligencia artificial. Los resultados son de demostración y solo prueban el recorrido. Configure <code>AI_PROVIDER</code> y su clave para análisis reales.
        </div>
      )}
      {filas.length === 0 ? (
        <div className="panel p-10 text-center text-[var(--suave)]">Todavía no hay revisiones. Cree la primera con «Nueva revisión».</div>
      ) : (
        <div className="space-y-3">
          {filas.map((r) => {
            const v = json<Veredicto | null>(r.veredicto, null);
            const estados: EstadoTramo[] = r.estados.length ? r.estados : Array.from({ length: r.n_requisitos }, () => 'PENDIENTE' as const);
            return (
              <Link key={r.id} href={`/control-calidad/${r.id}`} className="panel group flex flex-wrap items-center gap-5 p-4 transition-shadow hover:shadow-[0_14px_30px_-14px_rgba(0,31,61,0.45)]">
                <AnilloMini estados={estados} tamano={52} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-base font-semibold text-[var(--marino)]">{r.nombre}</div>
                  <div className="text-xs text-[var(--suave)]">
                    {r.id}{r.proceso_nomenclatura ? ` · ${r.proceso_nomenclatura}` : ''} · {NOMBRE_OBJETO[r.objeto]} · creada el {fechaCorta(r.creado_en.slice(0, 10))}
                  </div>
                </div>
                <div className="tabular text-xs text-[var(--suave)]">{r.n_bases} del concurso · {r.n_expediente} de la propuesta · {r.n_requisitos} requisitos</div>
                <div className="w-44 text-right">{v ? <Insignia valor={v.veredicto} /> : <span className="text-xs text-[var(--suave)]">Sin analizar</span>}</div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
