import Link from 'next/link';

/** Piezas compartidas del repositorio: formato de montos, enlace al PDF en su página y campos de formulario. */

export const soles = (n: number | null | undefined, moneda = 'PEN') =>
  n == null ? '—' : `${moneda === 'PEN' ? 'S/' : moneda === 'USD' ? 'US$' : moneda === 'CNY' ? '¥' : moneda} ${n.toLocaleString('es-PE', { maximumFractionDigits: 0 })}`;

export const millones = (n: number | null | undefined) =>
  n == null ? '—' : n >= 1e6 ? `S/ ${(n / 1e6).toLocaleString('es-PE', { maximumFractionDigits: 2 })} M` : soles(n);

export function paginas(desde: number | null, hasta: number | null) {
  if (!desde) return null;
  return hasta && hasta !== desde ? `pp. ${desde}–${hasta}` : `p. ${desde}`;
}

export function EnlacePdf({ fuente, desde, hasta, children }: { fuente: string | null; desde: number | null; hasta?: number | null; children?: React.ReactNode }) {
  const p = paginas(desde, hasta ?? null);
  if (!fuente) return p ? <span className="text-[var(--suave)]">{p}</span> : null;
  return (
    <a href={`/api/repositorio/fuentes/${fuente}${desde ? `#page=${desde}` : ''}`} target="_blank" rel="noreferrer" className="whitespace-nowrap text-[var(--acento)] hover:underline">
      {children ?? (p ? `Ver ${p}` : 'Ver archivo')}
    </a>
  );
}

export const campo = 'mt-1 block w-full rounded-lg border border-[var(--borde)] bg-white px-3 py-2 text-sm text-[var(--texto)] focus:border-[var(--acento)] focus:outline-none';
export const etiqueta = 'block text-xs font-medium text-[var(--suave)]';
export const botonPrincipal = 'rounded-lg bg-[var(--marino)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--marino-2)]';
export const botonSecundario = 'rounded-lg border border-[var(--borde)] bg-white px-4 py-2 text-sm font-medium text-[var(--marino)] hover:bg-[var(--fondo)]';

export function Volver({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-sm text-[var(--suave)] hover:text-[var(--acento)]">
      ← {children}
    </Link>
  );
}

/** Formulario plegable: el repositorio se lee mucho más de lo que se edita, así que los formularios esperan cerrados. */
export function Plegable({ titulo, children, abierto }: { titulo: string; children: React.ReactNode; abierto?: boolean }) {
  return (
    <details open={abierto} className="group rounded-xl border border-dashed border-[var(--borde)] bg-white/60 open:border-solid open:bg-white">
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-[var(--acento)] marker:hidden">
        <span className="group-open:hidden">+ </span>
        {titulo}
      </summary>
      <div className="border-t border-[var(--borde)] px-4 py-4">{children}</div>
    </details>
  );
}
