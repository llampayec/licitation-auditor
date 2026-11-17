'use client';

import { useFormStatus } from 'react-dom';

/**
 * Botón de envío para acciones que no se pueden deshacer: pide confirmación nombrando lo que se va a perder.
 * Si la persona cancela, el formulario no se envía.
 */
export function BotonConfirmar({ mensaje, children, className, formAction }: { mensaje: string; children: React.ReactNode; className?: string; formAction?: (f: FormData) => void | Promise<void> }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      formAction={formAction}
      disabled={pending}
      className={className}
      onClick={(e) => {
        if (!window.confirm(mensaje)) e.preventDefault();
      }}
    >
      {pending ? 'Un momento…' : children}
    </button>
  );
}
