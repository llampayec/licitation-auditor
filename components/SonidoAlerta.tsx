'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * El sonido de la alerta.
 *
 * El navegador no deja sonar una página con la que nadie interactuó todavía, así que si el intento
 * sale callado se queda esperando el primer clic o la primera tecla y suena ahí. El tono se genera
 * en el momento: sin archivo que cargar, suena aunque la máquina esté sin internet.
 *
 * Suena una vez por tanda. Si mañana se mueve otra fecha, esa es una tanda nueva y vuelve a sonar.
 */

const SILENCIO = 'alerta-silenciada';

function tocar(): boolean {
  try {
    const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return false;
    const ctx = new Audio();
    if (ctx.state === 'suspended') {
      void ctx.resume();
      if (ctx.state === 'suspended') {
        void ctx.close();
        return false;
      }
    }
    // Tres pulsos cortos, subiendo: se reconoce sin ser una sirena.
    [0, 0.18, 0.36].forEach((desfase, i) => {
      const osc = ctx.createOscillator();
      const vol = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = [740, 880, 1175][i]!;
      const t = ctx.currentTime + desfase;
      vol.gain.setValueAtTime(0.0001, t);
      vol.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      vol.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      osc.connect(vol).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    });
    window.setTimeout(() => void ctx.close(), 1200);
    return true;
  } catch {
    return false;
  }
}

const leer = (clave: string): string | null => {
  try {
    return window.localStorage.getItem(clave);
  } catch {
    return null;
  }
};

const guardar = (clave: string, valor: string | null): void => {
  try {
    if (valor === null) window.localStorage.removeItem(clave);
    else window.localStorage.setItem(clave, valor);
  } catch {
    /* modo privado: el sonido vuelve a su estado normal y no pasa nada */
  }
};

export function SonidoAlerta({ firma }: { firma: string }) {
  const [silenciado, setSilenciado] = useState(false);
  const sonado = useRef(false);

  useEffect(() => setSilenciado(leer(SILENCIO) === '1'), []);

  useEffect(() => {
    if (silenciado || sonado.current) return;
    const yaSono = (() => {
      try {
        return window.sessionStorage.getItem('alerta-sonada') === firma;
      } catch {
        return false;
      }
    })();
    if (yaSono) return;

    const marcar = () => {
      sonado.current = true;
      try {
        window.sessionStorage.setItem('alerta-sonada', firma);
      } catch {
        /* sin sessionStorage suena una vez por carga, que sigue sirviendo */
      }
    };

    if (tocar()) {
      marcar();
      return;
    }
    // Quedó callado porque nadie tocó la página todavía: suena en cuanto lo haga.
    const alTocar = () => {
      if (tocar()) marcar();
      quitar();
    };
    const quitar = () => {
      document.removeEventListener('pointerdown', alTocar);
      document.removeEventListener('keydown', alTocar);
    };
    document.addEventListener('pointerdown', alTocar, { once: true });
    document.addEventListener('keydown', alTocar, { once: true });
    return quitar;
  }, [firma, silenciado]);

  return (
    <button
      type="button"
      onClick={() => {
        const nuevo = !silenciado;
        setSilenciado(nuevo);
        guardar(SILENCIO, nuevo ? '1' : null);
        if (!nuevo) tocar();
      }}
      className="text-xs text-[var(--suave)] underline-offset-2 hover:underline"
    >
      {silenciado ? 'Activar sonido' : 'Silenciar'}
    </button>
  );
}
