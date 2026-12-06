'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

/**
 * Refresca el Centro de control cuando la persona vuelve a la pestaña: es el momento en que regresa
 * del SEACE y la ficha que leyó la extensión ya llegó. Sin sondeo ni temporizador.
 *
 * Con tope de una vez cada 30 segundos: «focus» y «visibilitychange» se disparan juntos, y quien
 * salta entre pestañas no debe pagar un refresco cada vez.
 */
export function AlVolver() {
  const router = useRouter();
  const ultimo = useRef(Date.now());
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState !== 'visible' || Date.now() - ultimo.current < 30_000) return;
      ultimo.current = Date.now();
      router.refresh();
    };
    window.addEventListener('focus', alVolver);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.removeEventListener('focus', alVolver);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [router]);
  return null;
}
