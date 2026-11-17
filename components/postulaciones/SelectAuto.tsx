'use client';

import type { ReactNode } from 'react';

/** Lista desplegable que guarda al elegir, sin botón aparte. Va dentro de un formulario. */
export function SelectAuto({
  name,
  defaultValue,
  className,
  children,
  label,
}: {
  name: string;
  defaultValue: string;
  className?: string;
  children: ReactNode;
  label: string;
}) {
  return (
    <select
      name={name}
      defaultValue={defaultValue}
      aria-label={label}
      className={className}
      onChange={(e) => e.currentTarget.form?.requestSubmit()}
    >
      {children}
    </select>
  );
}
