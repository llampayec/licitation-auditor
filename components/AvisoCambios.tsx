'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { BotonEnvio } from '@/components/BotonEnvio';
import { CajaAlerta, apartada, guardar as apartarTanda } from '@/components/CajaAlerta';
import { FormAccion, MensajeAccion } from '@/components/FormAccion';
import { cerrarAvisoCambios } from '@/app/(plataforma)/acciones-aviso';
import type { ResumenAviso } from '@/core/centro/aviso';
import { EVENTO_LECTURA } from '@/components/AvisoLecturas';
import type { LecturaRecibida } from '@/core/cartera/lecturas';

/** Cuánto después de una lectura propia una tanda nueva se toma como suya. */
const TRAS_LECTURA_MS = 20_000;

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

  // La ficha que esta persona acaba de leer mueve fechas, y eso llega como notificación nueva. El
  // aviso de la lectura ya lo dice abajo a la derecha: tapar la pantalla con lo mismo sobra. La tanda
  // que aparece justo después se aparta en esta pestaña; en el Centro sigue en la lista.
  //
  // Sólo si esa tanda no trae nada más: la anterior estaba vista o no había, y lo único que creció
  // son las fechas movidas, no más que los procesos que la lectura cambió. Una buena pro o una
  // suspensión que llegó en el mismo momento se muestra igual.
  const previo = useRef(resumen);
  const [tras, setTras] = useState<{ hasta: number; antes: ResumenAviso | null; procesos: number } | null>(null);
  useEffect(() => {
    const alLeer = (e: Event) => {
      const procesos = new Set((e as CustomEvent<LecturaRecibida[]>).detail.filter((l) => l.cambios.length > 0).map((l) => l.procesoId)).size;
      if (procesos > 0) setTras({ hasta: Date.now() + TRAS_LECTURA_MS, antes: previo.current, procesos });
    };
    window.addEventListener(EVENTO_LECTURA, alLeer);
    return () => window.removeEventListener(EVENTO_LECTURA, alLeer);
  }, []);
  const propia = !!resumen && !!tras && Date.now() < tras.hasta && soloLasPropias(tras.antes, resumen, tras.procesos);
  useEffect(() => {
    previo.current = resumen;
    if (propia && resumen) apartarTanda(resumen.firma);
  }, [propia, resumen]);

  if (!resumen || ruta === '/' || propia) return null;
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

function soloLasPropias(antes: ResumenAviso | null, ahora: ResumenAviso, procesos: number): boolean {
  if (antes && (antes.firma === ahora.firma || !apartada(antes.firma))) return false;
  const base = antes ?? { fechas: 0, elevaciones: 0, bases: 0, buenaPro: 0, otras: 0 };
  return (
    ahora.elevaciones === base.elevaciones &&
    ahora.bases === base.bases &&
    ahora.buenaPro === base.buenaPro &&
    ahora.otras === base.otras &&
    // Igual también cuenta: si el proceso ya estaba en la tanda, la lectura sólo renueva su fila.
    ahora.fechas >= base.fechas &&
    ahora.fechas - base.fechas <= procesos
  );
}
