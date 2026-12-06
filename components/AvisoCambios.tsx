'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useTransition } from 'react';
import { BotonEnvio } from '@/components/BotonEnvio';
import { CajaAlerta, guardar as apartarTanda } from '@/components/CajaAlerta';
import { FormAccion, MensajeAccion } from '@/components/FormAccion';
import { cerrarAvisoCambios } from '@/app/(plataforma)/acciones-centro';
import type { ResumenAviso } from '@/core/centro/aviso';

/**
 * El resumen de las notificaciones nuevas, delante de cualquier pantalla, con un enlace a la lista.
 * El porqué de cuándo aparece está en `core/centro/aviso.ts`.
 *
 * En el Centro de control no se muestra: ahí la lista está a la vista, y taparla con su propio
 * resumen sería pedir un clic para ver lo que ya se ve.
 */

export function AvisoCambios({ resumen }: { resumen: ResumenAviso | null }) {
  const ruta = usePathname();
  const [, enCurso] = useTransition();
  // Quien vio la lista en el Centro ya vio esta tanda: al salir no se le tapa la pantalla siguiente.
  useEffect(() => {
    if (resumen && ruta === '/') apartarTanda(resumen.firma);
  }, [resumen, ruta]);
  if (!resumen || ruta === '/') return null;
  const r = resumen;
  const lineas = [
    { n: r.fechas, uno: 'convocatoria con fechas movidas', varios: 'convocatorias con fechas movidas', fuerte: true },
    { n: r.elevaciones, uno: 'elevación o pronunciamiento', varios: 'elevaciones o pronunciamientos', fuerte: false },
    { n: r.bases, uno: 'integración de bases', varios: 'integraciones de bases', fuerte: false },
    { n: r.buenaPro, uno: 'buena pro', varios: 'buenas pro', fuerte: false },
    { n: r.otras, uno: 'suspensión, nulidad u otra acción', varios: 'suspensiones, nulidades u otras acciones', fuerte: true },
  ].filter((l) => l.n > 0);

  return (
    <CajaAlerta firma={r.firma} alCerrar={() => enCurso(() => void cerrarAvisoCambios(new FormData()))}>
      <div className="px-8 pt-7 pr-20 pb-7">
        <h2 id="t-alerta" className="text-[15px] font-semibold text-[var(--marino)]">
          {r.total === 1 ? 'Una notificación nueva del SEACE' : `${r.total} notificaciones nuevas del SEACE`}
        </h2>
        <ul className="mt-4 space-y-2">
          {lineas.map((l) => (
            <li key={l.uno} className="flex items-baseline gap-3">
              <span className={`w-8 text-right text-2xl leading-none font-semibold tabular-nums ${l.fuerte ? 'text-[var(--rojo)]' : 'text-[var(--marino)]'}`}>{l.n}</span>
              <span className="text-sm text-[var(--texto)]">{l.n === 1 ? l.uno : l.varios}</span>
            </li>
          ))}
        </ul>
        <FormAccion accion={cerrarAvisoCambios} silencioso className="mt-6">
          <BotonEnvio name="ir" value="lista" enCurso="…" className="rounded-full bg-[var(--marino)] px-6 py-2 text-sm font-medium text-white transition hover:bg-[var(--marino-2)]">
            Ver las notificaciones
          </BotonEnvio>
          <MensajeAccion className="mt-2 text-xs" />
        </FormAccion>
      </div>
    </CajaAlerta>
  );
}
