import Link from 'next/link';
import type { FilaCartera } from '@/core/cartera/vista';
import { NOMBRE_RESULTADO, RESULTADOS } from '@/core/cartera/estado';
import { fechaCorta, soles } from '@/components/cartera/ui';
import { BotonEnvio } from '@/components/BotonEnvio';
import { FormAccion } from '@/components/FormAccion';
import { claseBoton } from '@/components/ui/estilos';
import { anotarResultado } from '@/app/(plataforma)/convocatorias/acciones';

/**
 * La única acción inmediata que queda (Willy, 2026-12-06): anotar en qué terminó una propuesta
 * presentada cuya buena pro ya pasó.
 *
 * Va como tarjetas con el formulario a la vista porque se resuelve de un toque y en pasada: pedir
 * que se abra cada ficha para anotar un dato es la razón por la que antes no se anotaba ninguno.
 */
export function FaltaResultado({ filas }: { filas: FilaCartera[] }) {
  if (filas.length === 0) {
    return (
      <section className="panel px-6 py-10 text-center">
        <p className="text-lg font-semibold text-[var(--marino)]">No falta ningún resultado.</p>
        <p className="mt-1.5 text-sm text-[var(--suave)]">Todas las propuestas presentadas cuya buena pro ya salió tienen anotado en qué terminaron.</p>
      </section>
    );
  }
  return (
    <div className="space-y-3">
      <p className="max-w-[70ch] text-[17px] leading-relaxed text-[var(--marino)]">
        {filas.length === 1 ? 'Una propuesta se presentó' : `${filas.length} propuestas se presentaron`}, su buena pro ya pasó y nadie anotó en qué
        {filas.length === 1 ? ' terminó. Anotar el resultado cierra la convocatoria.' : ' terminaron. Anotar el resultado cierra cada convocatoria.'}
      </p>
      {filas.map((f) => (
        <section key={f.clave} className="panel border-l-[3px] border-l-[var(--ambar)] p-5">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <Link href={`/convocatorias/${f.id}#resultado`} className="max-w-[52ch] text-[17px] leading-snug font-semibold text-[var(--marino)] hover:underline">
              {f.titulo}
            </Link>
            <span className="text-xs text-[var(--suave)]">{[f.nomenclatura, f.entidad].filter(Boolean).join(' · ')}</span>
            {f.valorReferencial !== null && <span className="ml-auto shrink-0 text-sm font-medium tabular-nums text-[var(--marino)]">{soles(f.valorReferencial, 'PEN')}</span>}
          </div>
          <p className="mt-2 text-sm text-[var(--suave)]">
            {f.presentacion && <>Presentada el {fechaCorta(f.presentacion)}. </>}
            {f.buenaPro && <>Buena pro del {fechaCorta(f.buenaPro)}.</>}
          </p>
          <FormAccion accion={anotarResultado} className="mt-3 flex flex-wrap items-center gap-2" confirmacion="Resultado anotado.">
            <input type="hidden" name="id" value={f.id} />
            {RESULTADOS.map((r) => (
              <label key={r} className="cursor-pointer">
                <input type="radio" name="resultado" value={r} required className="peer sr-only" />
                <span className="block rounded-lg border border-[var(--borde)] bg-white px-3.5 py-1.5 text-sm text-[var(--marino)] peer-checked:border-[var(--marino)] peer-checked:bg-[var(--marino)] peer-checked:text-white hover:bg-[var(--fondo)]">
                  {NOMBRE_RESULTADO[r]}
                </span>
              </label>
            ))}
            <BotonEnvio enCurso="Guardando…" className={claseBoton('primario')}>
              Anotar
            </BotonEnvio>
          </FormAccion>
        </section>
      ))}
    </div>
  );
}
