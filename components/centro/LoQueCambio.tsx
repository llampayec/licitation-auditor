import Link from 'next/link';
import { BotonEnvio } from '@/components/BotonEnvio';
import { FormAccion } from '@/components/FormAccion';
import { marcarNovedadesVistas } from '@/app/(plataforma)/acciones-centro';
import type { Novedad, TonoNovedad } from '@/core/centro/novedades';
import { cuando as cuandoFue } from '@/core/formato/fecha';

/**
 * Lo que cambió en la cartera desde la última vez que esta persona miró el centro.
 *
 * Va arriba de todo porque es lo único de la pantalla que la persona no puede deducir: el resto
 * —qué vence, cuánto hay postulado— sigue ahí mañana, pero un cambio que nadie vio se pierde.
 * Cada convocatoria ocupa un renglón con sus cambios en una frase, como los lee quien los recibe:
 * primero cuál, después qué le pasó.
 */

const COLOR: Record<TonoNovedad, string> = {
  AVISO: 'text-[var(--ambar)]',
  FECHA: 'text-[var(--acento)]',
  DATO: 'text-[var(--suave)]',
};

export function LoQueCambio({ novedades, desde, total, hoy }: { novedades: Novedad[]; desde: string; total: number; hoy: string }) {
  if (novedades.length === 0) return null;
  const ocultas = total - novedades.length;

  return (
    <section aria-labelledby="t-cambios" className="panel overflow-hidden">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-[var(--borde)] bg-[var(--fondo)] px-5 py-3">
        <h2 id="t-cambios" className="text-sm font-semibold text-[var(--marino)]">
          Lo que cambió
        </h2>
        <p className="text-xs text-[var(--suave)]">
          en {total} {total === 1 ? 'convocatoria' : 'convocatorias'}, desde {cuandoFue(desde.slice(0, 10), hoy, (f) => `el ${f.slice(8, 10)}/${f.slice(5, 7)}`, 'siempre')}
        </p>
        <FormAccion accion={marcarNovedadesVistas} silencioso className="ml-auto">
          <BotonEnvio
            enCurso="…"
            className="rounded-lg border border-[var(--borde)] bg-white px-3 py-1 text-xs font-medium text-[var(--marino)] hover:bg-[var(--fondo)]"
          >
            Ya lo vi
          </BotonEnvio>
        </FormAccion>
      </div>

      <ul className="divide-y divide-[var(--borde)]">
        {novedades.map((n) => (
          <li key={n.proceso} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-3">
            <div className="min-w-0 flex-1 basis-80">
              <Link href={`/?ficha=${n.proceso}`} scroll={false} className="font-semibold text-[var(--marino)] hover:underline">
                {n.titulo}
              </Link>
              <p className="mt-0.5 truncate text-xs text-[var(--suave)]">{n.nomenclatura}</p>
            </div>
            <ul className="min-w-0 flex-[2] basis-96 space-y-0.5 text-sm">
              {n.cambios.map((c, i) => (
                <li key={i} className={COLOR[c.tono]}>
                  {c.texto}
                  {c.porPersona && <span className="text-[var(--suave)]"> · corregido a mano</span>}
                </li>
              ))}
              {n.mas > 0 && (
                <li className="text-xs text-[var(--suave)]">
                  <Link href={`/?ficha=${n.proceso}`} scroll={false} className="hover:underline">
                    y {n.mas} {n.mas === 1 ? 'cambio más' : 'cambios más'}
                  </Link>
                </li>
              )}
            </ul>
          </li>
        ))}
      </ul>

      {ocultas > 0 && (
        <p className="border-t border-[var(--borde)] px-5 py-2 text-xs text-[var(--suave)]">
          Otras {ocultas} convocatorias también cambiaron. Se ven al abrir cada ficha.
        </p>
      )}
    </section>
  );
}
