import Link from 'next/link';
import { db } from '@/lib/db';
import { configIA } from '@/core/qc/ia/cliente';
import { listarRevisiones } from '@/core/qc/repo';
import { NOMBRE_OBJETO, json, type Veredicto } from '@/core/qc/tipos';
import { fechaCorta } from '@/components/cartera/ui';
import { Insignia } from '@/components/qc/Insignia';
import { AnilloMini, type EstadoTramo } from '@/components/qc/Anillo';
import { BotonEnlace } from '@/components/ui/Boton';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';

export const dynamic = 'force-dynamic';

export default function ControlCalidad() {
  const cfg = configIA();
  const filas = listarRevisiones(db());
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--marino)]">Control de calidad</h1>
          <p className="mt-1 text-sm text-[var(--suave)]">
            {filas.length === 1 ? '1 revisión' : `${filas.length} revisiones`} · cada requisito con su veredicto y su evidencia, antes de presentar
          </p>
        </div>
        <BotonEnlace href="/control-calidad/nueva" tono="primario">Nueva revisión</BotonEnlace>
      </div>
      {cfg.proveedor === 'simulado' && (
        <p className="mb-4 rounded-lg border border-[var(--ambar)]/35 bg-[var(--ambar-suave)] px-4 py-2.5 text-sm text-[var(--ambar)]">
          <strong className="font-semibold">Modo simulado, sin IA.</strong> Los resultados son de demostración: sirven para probar el recorrido, no para evaluar la propuesta. Se cambia en Configuración.
        </p>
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
                {r.n_requisitos > 0 ? <AnilloMini estados={estados} tamano={52} /> : <span className="h-[52px] w-[52px]" aria-hidden />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-base font-semibold text-[var(--marino)]">{tituloConvocatoria(r.nombre) ?? r.nombre}</div>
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
