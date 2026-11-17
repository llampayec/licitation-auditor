'use client';

/**
 * Fecha que se lee como texto y solo al pasar el mouse muestra una flecha para cambiarla.
 * Al elegir otra fecha en el calendario del navegador, el formulario se guarda solo.
 */
export function FechaDiscreta({ name, value, texto, label, className }: { name: string; value: string; texto: string; label: string; className?: string }) {
  return (
    <label className={`group/fecha relative inline-flex cursor-pointer items-center gap-1 rounded-md py-0.5 pr-1 text-xs hover:bg-[var(--fondo)] ${className ?? ''}`}>
      <span>{texto}</span>
      <svg aria-hidden viewBox="0 0 12 12" className="h-3 w-3 opacity-0 transition group-hover/fecha:opacity-60 group-focus-within/fecha:opacity-60">
        <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <input
        type="date"
        name={name}
        defaultValue={value}
        aria-label={label}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        onClick={(e) => {
          try {
            e.currentTarget.showPicker();
          } catch {
            /* navegadores sin showPicker: el clic normal abre el selector */
          }
        }}
        onChange={(e) => {
          if (e.currentTarget.value) e.currentTarget.form?.requestSubmit();
        }}
      />
    </label>
  );
}
