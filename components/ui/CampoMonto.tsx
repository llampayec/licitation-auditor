'use client';

import { useState } from 'react';
import { conSeparadores } from '@/core/formato/dinero';

/**
 * Campo para escribir un importe. Va poniendo los separadores de miles mientras se escribe, porque un número
 * largo sin separar esconde un dígito de más o de menos, y envía el valor limpio al servidor.
 */
export function CampoMonto({
  name,
  defaultValue,
  className,
  moneda = 'S/',  // vacío cuando al lado hay un selector de moneda
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'defaultValue' | 'value' | 'onChange'> & { name: string; defaultValue?: number | string | null; moneda?: string }) {
  const [texto, setTexto] = useState(() => conSeparadores(String(defaultValue ?? '')));
  return (
    <span className="relative block">
      {moneda && (
        <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[var(--suave)]">
          {moneda}
        </span>
      )}
      <input
        {...props}
        inputMode="decimal"
        autoComplete="off"
        value={texto}
        onChange={(e) => setTexto(conSeparadores(e.target.value))}
        className={`w-full text-right tabular-nums ${moneda ? 'pl-10' : ''} ${className ?? ''}`}
      />
      {/* Lo que viaja al servidor es el número sin separadores. */}
      <input type="hidden" name={name} value={texto.replace(/,/g, '')} />
    </span>
  );
}
