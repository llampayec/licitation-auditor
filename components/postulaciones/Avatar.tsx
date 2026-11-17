/** Círculo con las iniciales de la persona; gris con «?» cuando el responsable aún no está definido. */
export function Avatar({ nombre, definido = true, tam = 'h-7 w-7 text-[11px]' }: { nombre: string; definido?: boolean; tam?: string }) {
  const iniciales = nombre
    .split(/[\s/]+/)
    .filter((p) => /^\p{L}/u.test(p))
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-lg font-semibold ${tam} ${
        definido ? 'bg-[var(--acento-suave)] text-[var(--acento)]' : 'bg-stone-100 text-stone-400'
      }`}
      aria-hidden
    >
      {definido ? iniciales || '?' : '?'}
    </span>
  );
}
