'use client';

/** Fecha que se guarda al elegirla, sin botón aparte. Va dentro de un formulario; no se puede dejar vacía. */
export function DateAuto({ name, defaultValue, className, label }: { name: string; defaultValue: string; className?: string; label: string }) {
  return (
    <input
      type="date"
      name={name}
      defaultValue={defaultValue}
      required
      aria-label={label}
      className={className}
      onChange={(e) => {
        if (e.currentTarget.value) e.currentTarget.form?.requestSubmit();
      }}
    />
  );
}
