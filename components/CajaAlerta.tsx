'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * El marco del aviso, con sus salidas: la X, Escape y un clic fuera de la caja.
 *
 * Willy pidió (2026-12-06) que no insista: se cierra como cualquier ventana, y cerrarlo de
 * cualquier forma es darlo por visto (`alCerrar` lo anota en el servidor). Mientras la anotación
 * viaja, la tanda queda apartada en la pestaña para que no reaparezca en la página siguiente.
 */

const CLAVE = 'alerta-apartada';

const leer = (): string | null => {
  try {
    return window.sessionStorage.getItem(CLAVE);
  } catch {
    return null;
  }
};

/** Si la tanda ya está apartada en esta pestaña: cerrada, o vista por otro lado. */
export const apartada = (firma: string): boolean => leer() === firma;

/** Aparta una tanda en esta pestaña sin mostrarla: la usa quien ya la tiene a la vista por otro lado. */
export const guardar = (firma: string): void => {
  try {
    window.sessionStorage.setItem(CLAVE, firma);
  } catch {
    /* modo privado: el aviso puede volver en la página siguiente, y el acuse del servidor lo evita igual */
  }
};

export function CajaAlerta({ firma, alCerrar, children }: { firma: string; alCerrar: () => void; children: React.ReactNode }) {
  // Empieza apartado para que el cartel no parpadee delante de quien ya lo cerró: en el servidor
  // no se sabe qué guardó esta pestaña, y mostrarlo para esconderlo a los 20 ms es peor que tardar.
  const [apartado, setApartado] = useState(true);
  useEffect(() => setApartado(leer() === firma), [firma]);

  const cerrar = useRef(() => {});
  cerrar.current = () => {
    guardar(firma);
    setApartado(true);
    alCerrar();
  };

  useEffect(() => {
    if (apartado) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrar.current();
    };
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, [apartado]);

  // Un diálogo modal se lleva el foco: si no, el teclado y el lector de pantalla siguen detrás del velo.
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (apartado) return;
    const antes = document.activeElement as HTMLElement | null;
    caja.current?.focus();
    return () => antes?.focus?.();
  }, [apartado]);

  if (apartado) return null;

  return (
    <div
      role="dialog"
      aria-labelledby="t-alerta"
      aria-modal="true"
      // Sólo el clic sobre el velo cierra; el que cae dentro de la caja no.
      onClick={(e) => e.target === e.currentTarget && cerrar.current()}
      className="fixed inset-0 z-50 flex overflow-y-auto bg-[var(--marino)]/30 p-4 backdrop-blur-[2px] sm:p-8"
    >
      <div ref={caja} tabIndex={-1} className="relative m-auto w-full max-w-md rounded-3xl bg-white shadow-[0_24px_60px_-15px_rgba(0,31,61,0.35)] outline-none">
        <button
          type="button"
          onClick={() => cerrar.current()}
          aria-label="Cerrar el aviso"
          title="Cerrar · las notificaciones siguen en el Centro de control"
          className="absolute top-5 right-5 grid h-8 w-8 place-items-center rounded-full text-[var(--suave)] transition hover:bg-[var(--fondo)] hover:text-[var(--marino)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acento)]"
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        {children}
      </div>
    </div>
  );
}
