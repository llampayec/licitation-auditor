'use client';

import { useEffect } from 'react';

/**
 * Si la plataforma se actualizó mientras la página estaba abierta, los botones de la página vieja ya no
 * encuentran su acción en el servidor y no hacen nada. Al detectarlo, la página se recarga sola.
 */
export function RecargaSiCambia() {
  useEffect(() => {
    const revisar = (motivo: unknown) => {
      const texto = motivo instanceof Error ? motivo.message : String(motivo ?? '');
      if (/Server Action .* was not found|Failed to find Server Action|older or newer deployment/i.test(texto)) window.location.reload();
    };
    const alRechazo = (e: PromiseRejectionEvent) => revisar(e.reason);
    const alError = (e: ErrorEvent) => revisar(e.error ?? e.message);
    window.addEventListener('unhandledrejection', alRechazo);
    window.addEventListener('error', alError);
    return () => {
      window.removeEventListener('unhandledrejection', alRechazo);
      window.removeEventListener('error', alError);
    };
  }, []);
  return null;
}
