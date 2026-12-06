'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { BotonEnvio } from '@/components/BotonEnvio';
import { CajaAlerta, guardar as apartarTanda } from '@/components/CajaAlerta';
import { FormAccion, MensajeAccion } from '@/components/FormAccion';
import { cerrarAvisoCambios } from '@/app/(plataforma)/acciones-centro';
import type { ResumenAviso } from '@/core/centro/aviso';

/**
 * El resumen de lo que cambió, delante de cualquier pantalla, con un enlace a la lista.
 * El porqué de cuándo aparece está en `core/centro/aviso.ts`.
 *
 * En el Centro de control no se muestra: ahí la lista está a la vista, y taparla con su propio
 * resumen sería pedir un clic para ver lo que ya se ve.
 */

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const diaHora = (iso: string) => {
  const d = new Date(Date.parse(iso) - 5 * 3600_000).toISOString();
  return `${d.slice(8, 10)}/${d.slice(5, 7)} a las ${d.slice(11, 16)}`;
};

export function AvisoCambios({ resumen }: { resumen: ResumenAviso | null }) {
  const ruta = usePathname();
  // Quien vio la lista en el Centro ya vio esta tanda: al salir no se le tapa la pantalla siguiente
  // con su resumen. Es sólo apartarla en esta pestaña; el acuse lo da cerrar el aviso o marcar visto.
  useEffect(() => {
    if (resumen && ruta === '/') apartarTanda(resumen.firma);
  }, [resumen, ruta]);
  if (!resumen || ruta === '/') return null;
  const r = resumen;
  const lineas = [
    r.conFechas > 0 && { n: r.conFechas, texto: r.conFechas === 1 ? 'convocatoria con fechas movidas' : 'convocatorias con fechas movidas', fuerte: true },
    r.conAvisos > 0 && { n: r.conAvisos, texto: 'con avisos del SEACE', fuerte: false },
    r.otras > 0 && { n: r.otras, texto: 'con otros cambios, como una fecha nueva o un monto', fuerte: false },
  ].filter(Boolean) as { n: number; texto: string; fuerte: boolean }[];
  const total = r.conFechas + r.conAvisos + r.otras;

  return (
    <CajaAlerta firma={r.firma}>
      <div className="px-8 pt-7 pr-20 pb-6">
        <h2 id="t-alerta" className="text-[15px] font-medium text-[var(--marino)]">
          {total === 1 ? 'Cambió una convocatoria de la cartera' : `Cambiaron ${total} convocatorias de la cartera`}
        </h2>
        <p className="mt-1 text-xs text-[var(--suave)]">{r.marco ? `Desde que usted miró, el ${diaHora(r.desde)}.` : 'En la última semana. Todavía no marcó nada como visto.'}</p>

        <ul className="mt-5 space-y-2">
          {lineas.map((l) => (
            <li key={l.texto} className="flex items-baseline gap-3">
              <span className={`w-10 text-right text-2xl leading-none tabular-nums ${l.fuerte ? 'font-medium text-[var(--rojo)]' : 'font-light text-[var(--marino)]'}`}>{l.n}</span>
              <span className="text-sm text-[var(--texto)]">{l.texto}</span>
            </li>
          ))}
        </ul>

        {(r.radarNuevas > 0 || r.radarCerradas > 0) && (
          <p className="mt-4 text-xs text-[var(--suave)]">
            En el radar principal:{' '}
            {[r.radarNuevas > 0 && plural(r.radarNuevas, 'convocatoria nueva', 'convocatorias nuevas'), r.radarCerradas > 0 && plural(r.radarCerradas, 'que ya estaba y muestra señal de cierre', 'que ya estaban y muestran señal de cierre')]
              .filter(Boolean)
              .join(' y ')}
            .
          </p>
        )}

        <FormAccion accion={cerrarAvisoCambios} silencioso className="mt-6">
          <div className="flex items-center gap-4">
            <BotonEnvio name="ir" value="lista" enCurso="…" className="rounded-full bg-[var(--marino)] px-6 py-2 text-sm font-medium text-white transition hover:bg-[var(--marino-2)]">
              Ver los cambios
            </BotonEnvio>
            <BotonEnvio enCurso="…" className="rounded-full border border-[var(--borde)] px-5 py-2 text-sm text-[var(--marino)] transition hover:border-[var(--marino)]">
              Entendido
            </BotonEnvio>
          </div>
          <MensajeAccion className="mt-2 text-xs" />
        </FormAccion>
      </div>
      <p className="border-t border-[var(--borde)] px-8 py-4 text-[11px] leading-relaxed text-[var(--suave)]">
        Cerrarlo no marca nada como visto: la lista sigue en el Centro de control. El aviso vuelve cuando cambie algo más.
      </p>
    </CajaAlerta>
  );
}
