import Link from 'next/link';
import { millones } from '@/core/formato/dinero';
import type { DineroPostulado as Dinero } from '@/core/centro/dinero';

/**
 * Cuánto dinero hay puesto en la mesa y cuánto de eso ya se ganó.
 *
 * Tres cifras y una barra que las ordena: lo que sigue vivo, lo que ya salió bien y el total
 * de todo lo que GBO decidió postular. La nota del pie aparece solo cuando el total se queda
 * corto, para que nadie lea una cifra redonda como si fuera completa.
 */
export function DineroPostulado({ d }: { d: Dinero }) {
  if (d.total.n === 0) return null;

  const resueltas = d.ganado.n + d.sinBuenaPro.n;
  const partes = [
    { clave: 'enPreparacion', texto: 'En preparación', color: 'var(--ambar)', g: d.enPreparacion },
    { clave: 'esperando', texto: 'Esperando resultado', color: 'var(--acento)', g: d.esperando },
    { clave: 'ganado', texto: 'Ganadas', color: 'var(--verde)', g: d.ganado },
    { clave: 'sinBuenaPro', texto: 'Sin buena pro', color: 'var(--gris)', g: d.sinBuenaPro },
  ].filter((p) => p.g.monto > 0);

  const pesos = d.total.monto > 0 ? partes.map((p) => (p.g.monto / d.total.monto) * 100) : [];
  const reparos = [
    d.sinImporte > 0
      ? `${d.sinImporte} ${d.sinImporte === 1 ? 'convocatoria no tiene' : 'convocatorias no tienen'} valor referencial: el total es un piso, no la cifra final.`
      : null,
    d.otrasMonedas.length > 0
      ? `${d.otrasMonedas.map((m) => `${m.n} en ${m.moneda}`).join(' y ')} ${d.otrasMonedas.reduce((s, m) => s + m.n, 0) === 1 ? 'queda' : 'quedan'} fuera del total: no se suman monedas distintas.`
      : null,
  ].filter(Boolean);

  return (
    <section aria-labelledby="t-dinero" className="panel px-5 py-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="t-dinero" className="text-sm font-semibold text-[var(--marino)]">
          Dinero postulado
        </h2>
        <p className="text-xs text-[var(--suave)]">Todo lo que decidimos postular, por valor referencial</p>
        <Link href="/convocatorias?o=monto" className="ml-auto text-xs text-[var(--acento)] hover:underline">
          Ver las convocatorias
        </Link>
      </div>

      <dl className="mt-3 flex flex-wrap items-start gap-x-10 gap-y-4">
        <Importe
          titulo="En juego"
          monto={d.enJuego.monto}
          moneda={d.moneda}
          color="var(--marino)"
          detalle={[
            d.enPreparacion.n ? `${d.enPreparacion.n} en preparación` : null,
            d.esperando.n ? `${d.esperando.n} esperando resultado` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        <Importe
          titulo="Ganado"
          monto={d.ganado.monto}
          moneda={d.moneda}
          color="var(--verde)"
          detalle={
            resueltas === 0
              ? 'Todavía no hay ninguna resuelta'
              : `${d.ganado.n} de ${resueltas} ${resueltas === 1 ? 'resuelta' : 'resueltas'}`
          }
        />
        <Importe
          titulo="Total postulado"
          monto={d.total.monto}
          moneda={d.moneda}
          color="var(--suave)"
          detalle={`${d.total.n} ${d.total.n === 1 ? 'convocatoria' : 'convocatorias'}`}
          chica
        />
      </dl>

      {partes.length > 1 && (
        <>
          <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-[var(--fondo)]" aria-hidden>
            {partes.map((p, i) => (
              <div key={p.clave} style={{ width: `${pesos[i]}%`, background: p.color }} />
            ))}
          </div>
          <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[var(--suave)]">
            {partes.map((p) => (
              <li key={p.clave} className="flex items-center gap-1.5">
                <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />
                {p.texto} <span className="font-semibold tabular-nums text-[var(--marino)]">{millones(p.g.monto, d.moneda)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {reparos.length > 0 && <p className="mt-3 text-xs text-[var(--ambar)]">{reparos.join(' ')}</p>}
    </section>
  );
}

function Importe({
  titulo,
  monto,
  moneda,
  detalle,
  color,
  chica,
}: {
  titulo: string;
  monto: number;
  moneda: string;
  detalle: string;
  color: string;
  chica?: boolean;
}) {
  return (
    <div>
      <dt className="text-xs text-[var(--suave)]">{titulo}</dt>
      <dd>
        <span className={`block font-semibold tabular-nums ${chica ? 'text-xl' : 'text-3xl'}`} style={{ color }}>
          {millones(monto, moneda)}
        </span>
        <span className="text-xs text-[var(--suave)]">{detalle}</span>
      </dd>
    </div>
  );
}
