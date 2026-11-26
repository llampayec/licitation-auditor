import Link from 'next/link';
import type { DineroPostulado } from '@/core/centro/dinero';
import { soles } from '@/components/cartera/ui';

/**
 * Dónde está el dinero que GBO tiene puesto en la mesa ahora mismo.
 *
 * Solo las tres etapas vivas: la propuesta que se arma, la presentada que espera su buena pro y la
 * presentada cuya buena pro ya pasó sin que nadie anotara el resultado. Lo ganado y lo perdido son
 * historia; mezclarlos aquí haría un acumulado donde el trabajo de esta semana queda escondido
 * detrás del de todo el año.
 *
 * El tramo en cero se muestra igual, apagado: un estado vacío no es un hueco del gráfico, es
 * trabajo que falta. Los colores pasan las pruebas de separación en visión normal y daltónica
 * sobre el fondo oscuro, y aun así ningún tramo depende de su color: cada uno lleva su nombre y su
 * cifra al lado.
 */

type Clave = 'enPreparacion' | 'esperando';

/**
 * El orden es el del camino: se arma, se presenta, sale la buena pro.
 *
 * Los dos primeros son dos pasos del mismo azul porque las dos siguen su curso; el naranja es el
 * único que señala algo detenido, y por eso es el único que cambia de familia.
 */
const ESTADOS: { clave: Clave; nombre: string; color: string; nota: string }[] = [
  { clave: 'enPreparacion', nombre: 'En preparación', color: '#2F6FD0', nota: 'el expediente se está armando' },
  { clave: 'esperando', nombre: 'Esperando buena pro', color: '#6FB0F2', nota: 'presentada, la fecha no llegó' },
];

/*
 * Lo presentado cuya buena pro ya pasó sin que nadie anotara el resultado no va en la barra ni en el
 * total: no es dinero en juego, es un dato que falta. Se dice al pie, en una línea, con el enlace
 * para anotarlo.
 */

export function Dinero({ d }: { d: DineroPostulado }) {
  const total = ESTADOS.reduce((a, e) => a + d[e.clave].monto, 0);
  const cuantas = ESTADOS.reduce((a, e) => a + d[e.clave].n, 0);
  const conMonto = ESTADOS.filter((e) => d[e.clave].monto > 0);

  return (
    <section className="rounded-xl border border-[var(--borde)] bg-[var(--superficie)] p-4">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 className="text-[13px] font-semibold">Monto postulado</h2>
        <p className="text-[11px] text-[var(--gris)]">
          {cuantas} {cuantas === 1 ? 'convocatoria en juego' : 'convocatorias en juego'}
          {d.sinImporte > 0 && ` · ${d.sinImporte} sin valor referencial`}
        </p>
        <p className="ml-auto text-sm font-semibold tabular-nums">{soles(total, d.moneda)}</p>
      </div>

      <div className="mt-3 flex h-3.5 gap-0.5 overflow-hidden rounded-full bg-[var(--borde-suave)]" role="img" aria-label="Reparto del monto postulado por estado">
        {conMonto.length === 0 ? (
          <span className="flex-1" />
        ) : (
          conMonto.map((e) => (
            <span
              key={e.clave}
              className="h-full first:rounded-l-full last:rounded-r-full"
              style={{ width: `${total > 0 ? (d[e.clave].monto / total) * 100 : 0}%`, background: e.color }}
            />
          ))
        )}
      </div>

      <dl className="mt-3">
        {ESTADOS.map((e) => {
          const g = d[e.clave];
          const vacio = g.n === 0;
          return (
            <div key={e.clave} className={`flex items-baseline gap-2 border-t border-[var(--borde-suave)] py-1.5 first:border-t-0 ${vacio ? 'opacity-45' : ''}`}>
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: e.color }} />
              <dt className="min-w-0">
                <span className="text-[13px]">{e.nombre}</span>
                <span className="ml-1.5 text-[11px] text-[var(--gris)]">{vacio ? e.nota : `${g.n} ${g.n === 1 ? 'convocatoria' : 'convocatorias'}`}</span>
              </dt>
              <dd className={`ml-auto shrink-0 text-[13px] tabular-nums ${vacio ? 'text-[var(--gris)]' : 'font-medium'}`}>
                {vacio ? '—' : soles(g.monto, d.moneda)}
              </dd>
            </div>
          );
        })}
      </dl>

      {d.sinResultado.n > 0 && (
        <p className="mt-2 text-[11px] text-[var(--gris)]">
          Fuera del total: {d.sinResultado.n} {d.sinResultado.n === 1 ? 'presentada' : 'presentadas'} con la buena pro ya pasada y sin resultado anotado.{' '}
          <Link href="/convocatorias?a=RESULTADO" className="underline hover:no-underline">
            Anotar el resultado
          </Link>
        </p>
      )}

      {d.otrasMonedas.length > 0 && (
        <p className="mt-2 text-[11px] text-[var(--gris)]">
          Fuera del total: {d.otrasMonedas.map((m) => `${m.n} en ${m.moneda}`).join(' · ')}.
        </p>
      )}
    </section>
  );
}
