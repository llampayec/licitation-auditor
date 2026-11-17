'use client';

import { useFormStatus } from 'react-dom';

/** Botón de formulario que se apaga y cambia de texto mientras el servidor responde. */
export function BotonEnvio({ children, enCurso, className, name, value }: { children: React.ReactNode; enCurso: string; className?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return (
    <button name={name} value={value} disabled={pending} className={`${className ?? ''} transition disabled:opacity-60`}>
      {pending ? enCurso : children}
    </button>
  );
}
