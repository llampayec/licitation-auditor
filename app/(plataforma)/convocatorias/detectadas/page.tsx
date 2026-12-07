import Link from 'next/link';
import { BotonVerProceso, fechaCorta, soles } from '@/components/cartera/ui';
import { Copiar } from '@/components/repositorio/Copiar';
import { db } from '@/lib/db';
import { hoyLima, sumarDias } from '@/core/cartera/engine/deadlines';
import { NOMBRE_ESTADO, TONO_ESTADO } from '@/core/cartera/estado';
import { detectadasSemana, type FilaDetectada } from '@/core/centro/inicio';
import { cuando, relativo } from '@/core/formato/fecha';

export const dynamic = 'force-dynamic';

/**
 * Lo que el radar trajo a la cartera en los últimos 7 días, desde «Ver lista» de la cifra del
 * Centro (Willy, 2026-12-07). Antes ese enlace abría la cartera filtrada; una pantalla propia, como
 * la de procesos sin actualizar, deja ver el día de cada una y entrar al proceso con un botón.
 *
 * Son los mismos procesos que cuenta la cifra (`detectadas().semana`), en cualquier estado: lo que
 * entró el lunes pudo descartarse el martes, y callarlo haría que la lista no sumara la cifra.
 */

function Fila({ f, hoy }: { f: FilaDetectada; hoy: string }) {
  const presenta = f.presentacion ? `${fechaCorta(f.presentacion)}${f.hora ? ` ${f.hora.slice(0, 5)}` : ''} · ${relativo(f.presentacion, hoy)}` : 'Por confirmar';
  return (
    <li className="panel flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
      <span className={`w-28 shrink-0 rounded-md px-2.5 py-1 text-center text-xs font-semibold ${TONO_ESTADO[f.estado]}`}>{NOMBRE_ESTADO[f.estado]}</span>
      <div className="min-w-64 flex-1">
        <p className="line-clamp-1 text-sm font-semibold text-[var(--marino)]" title={f.titulo}>
          <Link href={f.href} className="hover:underline">
            {f.titulo}
          </Link>
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--suave)]">
          <span className="tabular font-medium text-[var(--marino)]">{f.nomenclatura ?? 'Sin nomenclatura'}</span>
          {f.nomenclatura && <Copiar texto={f.nomenclatura} etiqueta="Copiar" />}
          {f.entidad && <span>· {f.entidad}</span>}
        </p>
      </div>
      <div className="w-44 shrink-0 text-xs">
        <p className="text-[var(--suave)]">Presentación</p>
        <p className="font-medium text-[var(--marino)]">{presenta}</p>
      </div>
      <div className="w-32 shrink-0 text-xs">
        <p className="text-[var(--suave)]">Valor referencial</p>
        <p className="tabular font-medium text-[var(--marino)]">{f.monto == null ? 'Sin monto' : soles(f.monto, f.moneda)}</p>
      </div>
      <BotonVerProceso id={f.clave} />
    </li>
  );
}

export default function Detectadas() {
  const hoy = hoyLima();
  const filas = detectadasSemana(db(), hoy);
  const dias = [...new Set(filas.map((f) => f.detectadaEl))];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-xs text-[var(--acento)] hover:underline">
          ← Centro de control
        </Link>
        <h1 className="mt-1 text-2xl font-semibold text-[var(--marino)]">Detectadas en los últimos 7 días</h1>
        <p className="mt-1 max-w-3xl text-sm text-[var(--suave)]">
          Convocatorias que el radar trajo a la cartera desde el {fechaCorta(sumarDias(hoy, -6))}, por el día en que se detectaron por primera vez y, dentro de
          cada día, de mayor a menor monto. {filas.length} {filas.length === 1 ? 'convocatoria' : 'convocatorias'}, en cualquier estado.
        </p>
      </div>

      {filas.length === 0 && <p className="panel px-6 py-14 text-center text-sm text-[var(--suave)]">El radar no trajo convocatorias nuevas en los últimos 7 días.</p>}

      {dias.map((d) => {
        const delDia = filas.filter((f) => f.detectadaEl === d);
        return (
          <section key={d} className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--suave)]">
              {cuando(d, hoy)} <span className="font-normal">· {delDia.length}</span>
            </h2>
            <ul className="space-y-2">
              {delDia.map((f) => (
                <Fila key={f.clave} f={f} hoy={hoy} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
