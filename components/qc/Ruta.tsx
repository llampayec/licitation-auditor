import Link from 'next/link';

export interface PasoRuta {
  texto: string;
  detalle: string;
  hecho: boolean;
  href: string;
}

/** Los pasos de una revisión, en orden. El primero sin terminar es el paso actual. */
export function Ruta({ pasos }: { pasos: PasoRuta[] }) {
  const actual = pasos.findIndex((p) => !p.hecho);
  return (
    <ol className="flex flex-wrap items-stretch gap-x-2 gap-y-3">
      {pasos.map((p, i) => {
        const esActual = i === actual;
        return (
          <li key={p.texto} className="flex items-center gap-2">
            <Link
              href={p.href}
              className={`group flex items-center gap-3 rounded-xl border px-3 py-2 transition-colors ${
                esActual ? 'border-[var(--marino)] bg-[var(--fondo)]' : 'border-[var(--borde)] hover:bg-[var(--fondo)]'
              }`}
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  p.hecho ? 'bg-[var(--verde)] text-white' : esActual ? 'bg-[var(--marino)] text-white' : 'bg-[var(--fondo)] text-[var(--suave)]'
                }`}
              >
                {p.hecho ? '✓' : i + 1}
              </span>
              <span className="leading-tight">
                <span className={`block text-sm font-semibold ${p.hecho || esActual ? 'text-[var(--marino)]' : 'text-[var(--suave)]'}`}>{p.texto}</span>
                <span className="block text-xs text-[var(--suave)]">{p.detalle}</span>
              </span>
            </Link>
            {i < pasos.length - 1 && <span aria-hidden className={`hidden h-px w-4 sm:block ${p.hecho ? 'bg-[var(--verde)]/60' : 'bg-[var(--borde)]'}`} />}
          </li>
        );
      })}
    </ol>
  );
}
