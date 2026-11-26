import Link from 'next/link';
import type { Etapa } from '@/core/postulaciones/tuberia';
import { fechaCorta } from '@/components/cartera/ui';

/**
 * El riel de etapas del expediente.
 *
 * Cinco tramos, uno por paso: el terminado lleno, el que se está trabajando lleno a la mitad que
 * lleve su checklist, los que faltan vacíos. La barra no decora —es cuánto del expediente está
 * hecho— y debajo de cada tramo va lo único que se necesita saber de esa etapa desde afuera:
 * cuánto le falta si está abierta, para cuándo tiene que estar si todavía no empieza.
 */

/** Lo que dice cada tramo debajo del nombre. Depende del paso: el 6 se envía, el 7 se espera. */
function nota(e: Etapa, hoy: string): { texto: string; alerta: boolean } {
  if (e.estado === 'TERMINADO') return { texto: e.dias === null ? 'hecho' : `hecho · ${e.dias === 1 ? '1 día' : `${e.dias} días`}`, alerta: false };
  if (e.siSeGana) return { texto: 'si se gana', alerta: false };
  if (e.estado === 'EN_CURSO') {
    const avance = e.total > 0 ? `${e.hechas} de ${e.total}` : 'abierta';
    return { texto: e.dias === null ? avance : `${avance} · ${e.dias === 1 ? '1 día' : `${e.dias} días`}`, alerta: e.vencida };
  }
  if (!e.meta) return { texto: '—', alerta: false };
  const verbo = e.numero === 6 ? 'enviar hasta el' : e.numero === 7 ? 'buena pro el' : 'para el';
  return { texto: `${verbo} ${fechaCorta(e.meta)}`, alerta: e.meta < hoy };
}

export function Tuberia({ etapas, abierta, href, hoy }: { etapas: Etapa[]; abierta: number; href: (n: number) => string; hoy: string }) {
  if (etapas.length === 0) return null;
  return (
    <nav aria-label="Etapas del expediente" className="grid gap-x-2.5 gap-y-4" style={{ gridTemplateColumns: `repeat(${etapas.length}, minmax(0, 1fr))` }}>
      {etapas.map((e) => {
        const aqui = e.numero === abierta;
        const n = nota(e, hoy);
        return (
          <Link
            key={e.numero}
            href={href(e.numero)}
            scroll={false}
            aria-current={aqui ? 'step' : undefined}
            className={`group block rounded-lg px-2 pt-0 pb-1.5 -mx-2 ${aqui ? 'bg-[var(--acento-suave)]' : ''} ${e.siSeGana ? 'opacity-55' : ''}`}
          >
            <span className="block h-[5px] overflow-hidden rounded-full bg-[var(--borde)]">
              <span
                className={`block h-full rounded-full ${e.estado === 'EN_CURSO' ? 'bg-[var(--acento)]' : 'bg-[var(--marino)]'}`}
                style={{ width: `${Math.round(e.llenado * 100)}%` }}
              />
            </span>
            <span className="mt-2 block text-[11px] tracking-wide text-[var(--gris)]">PASO {e.numero}</span>
            <span
              className={`mt-px block text-[13px] leading-tight font-semibold group-hover:underline ${
                aqui ? 'text-[var(--marino)] underline decoration-[var(--acento)] decoration-2 underline-offset-4' : e.estado === 'PENDIENTE' ? 'text-[var(--suave)]' : 'text-[var(--marino)]'
              }`}
            >
              {e.corto}
            </span>
            <span className={`mt-1 block text-xs tabular-nums ${n.alerta ? 'font-medium text-[var(--rojo)]' : 'text-[var(--suave)]'}`}>
              {n.texto}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
