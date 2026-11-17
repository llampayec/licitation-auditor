'use client';

import { useState, useTransition } from 'react';
import { useFormStatus } from 'react-dom';
import type { Resultado } from '@/core/resultado';

/**
 * Botón de envío para acciones que no se pueden deshacer: pide confirmación nombrando lo que se va a perder.
 * Si la persona cancela, el formulario no se envía.
 *
 * Con `accion` propia (cuando el botón hace algo distinto del formulario que lo contiene) la llama él mismo
 * y muestra lo que respondió el servidor: borrar algo y que no pase nada es el caso donde el silencio hace
 * más daño. Sin `accion`, envía el formulario y es <FormAccion> quien muestra el mensaje.
 */
export function BotonConfirmar({
  mensaje,
  children,
  className,
  accion,
}: {
  mensaje: string;
  children: React.ReactNode;
  className?: string;
  accion?: (f: FormData) => Promise<Resultado>;
}) {
  const { pending } = useFormStatus();
  const [enCurso, transicion] = useTransition();
  const [error, setError] = useState('');
  const ocupado = pending || enCurso;

  if (!accion)
    return (
      <button
        type="submit"
        disabled={ocupado}
        className={className}
        onClick={(e) => {
          if (!window.confirm(mensaje)) e.preventDefault();
        }}
      >
        {ocupado ? 'Un momento…' : children}
      </button>
    );

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={ocupado}
        className={className}
        onClick={(e) => {
          if (!window.confirm(mensaje)) return;
          const formulario = e.currentTarget.closest('form');
          if (!formulario) return;
          const datos = new FormData(formulario);
          setError('');
          transicion(async () => {
            const r = await accion(datos);
            if (!r.ok) setError(r.mensaje);
          });
        }}
      >
        {ocupado ? 'Un momento…' : children}
      </button>
      {error && (
        <span role="alert" className="text-xs text-[var(--rojo)]">
          {error}
        </span>
      )}
    </span>
  );
}
