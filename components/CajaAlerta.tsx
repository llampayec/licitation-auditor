'use client';

import { useEffect, useState } from 'react';

/**
 * El marco del aviso de cambios, con su salida.
 *
 * El aviso nació sin forma de cerrarse, y por una buena razón: una presentación se corrió del 20 al
 * 24 y nadie se enteró en cinco semanas. Pero un cartel que tapa la pantalla y sólo se quita
 * acusando dieciocho convocatorias de una vez no se lee, se padece, y lo que se padece se despacha
 * sin mirar. Eso es peor que no avisar.
 *
 * La salida está acotada para que no deshaga el propósito. Apartar no escribe el acuse: la
 * convocatoria sigue marcada y sigue apareciendo en «Cronograma movido» del centro de control,
 * donde se la mira con tiempo. Y se aparta esta tanda, no el aviso: la firma es la lista de
 * cambios, así que en cuanto el SEACE mueva una fecha más, el cartel vuelve.
 *
 * Dura lo que la pestaña. Mañana, si nadie confirmó nada en el SEACE, vuelve a aparecer.
 */

const CLAVE = 'alerta-apartada';

const leer = (): string | null => {
  try {
    return window.sessionStorage.getItem(CLAVE);
  } catch {
    return null;
  }
};

const guardar = (firma: string): void => {
  try {
    window.sessionStorage.setItem(CLAVE, firma);
  } catch {
    /* modo privado: el aviso vuelve en la siguiente página y tampoco es un drama */
  }
};

export function CajaAlerta({ firma, children }: { firma: string; children: React.ReactNode }) {
  // Empieza apartado para que el cartel no parpadee delante de quien ya lo apartó: en el servidor
  // no se sabe qué guardó esta pestaña, y mostrarlo para esconderlo a los 20 ms es peor que tardar.
  const [apartado, setApartado] = useState(true);

  useEffect(() => setApartado(leer() === firma), [firma]);

  useEffect(() => {
    if (apartado) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        guardar(firma);
        setApartado(true);
      }
    };
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, [apartado, firma]);

  if (apartado) return null;

  const apartar = () => {
    guardar(firma);
    setApartado(true);
  };

  return (
    <div
      role="alertdialog"
      aria-labelledby="t-alerta"
      aria-modal="true"
      className="fixed inset-0 z-50 flex overflow-y-auto bg-[var(--marino)]/40 p-4 backdrop-blur-sm sm:p-8"
    >
      <div className="relative m-auto w-full max-w-lg rounded-3xl bg-white shadow-[0_24px_60px_-15px_rgba(0,31,61,0.35)]">
        <button
          type="button"
          onClick={apartar}
          aria-label="Apartar el aviso por ahora"
          title="Apartar por ahora · sigue en Cronograma movido"
          className="absolute top-5 right-5 grid h-8 w-8 place-items-center rounded-full text-[var(--gris)] transition hover:bg-[var(--fondo)] hover:text-[var(--marino)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acento)]"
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
