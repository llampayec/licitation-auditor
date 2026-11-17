'use client';

import { useState } from 'react';

/** Copia un texto al portapapeles (por ejemplo, los datos de una empresa para un anexo). */
export function Copiar({ texto, etiqueta = 'Copiar datos', className }: { texto: string; etiqueta?: string; className?: string }) {
  const [hecho, setHecho] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setHecho(true);
          setTimeout(() => setHecho(false), 1600);
        } catch {
          /* sin permiso de portapapeles: no hace nada */
        }
      }}
      className={className ?? 'rounded-md px-2 py-1 text-xs text-[var(--acento)] hover:bg-[var(--acento-suave)]'}
    >
      {hecho ? 'Copiado' : etiqueta}
    </button>
  );
}
