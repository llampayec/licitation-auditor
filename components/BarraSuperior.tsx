'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface Props {
  enlaces: { href: string; texto: string; prefijos?: string[] }[];
  config?: string;
  nombre: string;
  salir: () => Promise<void>;
}

/**
 * Barra superior, siempre oscura: la versión clara se probó y se dejó, así que no queda en el
 * código. La pestaña activa lleva una línea blanca.
 */
export function BarraSuperior({ enlaces, config, nombre, salir }: Props) {
  const ruta = usePathname();

  const iniciales = nombre
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <header
      className="sticky top-0 z-30 bg-[var(--marino-3)]/95 text-white shadow-[0_1px_0_rgba(255,255,255,0.08)] backdrop-blur"
    >
      <nav className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 px-4">
        <Link href="/" className="flex shrink-0 items-center gap-3 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/maximize-logo.png" alt="Maximize Consultora" className="h-8 w-auto" />
          <span style={{ fontFamily: 'var(--font-titulo, inherit)' }} className={`border-l pl-3 text-base font-bold tracking-tight transition-colors duration-200 border-white/25 text-white`}>
            GBO
          </span>
        </Link>
        <div className="-mx-4 order-last flex w-[calc(100%+2rem)] items-stretch gap-1 self-stretch overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:order-none sm:w-auto sm:overflow-visible sm:px-0 sm:pb-0">
          {enlaces.map((e) => {
            const activa =
              e.href === '/' ? ruta === '/' : [e.href, ...(e.prefijos ?? [])].some((h) => ruta === h || ruta.startsWith(h + '/'));
            return (
              <Link
                key={e.href}
                href={e.href}
                className={`relative flex shrink-0 items-center whitespace-nowrap px-3 py-2 text-sm transition-colors duration-150 sm:py-0 ${
                  activa
                    ? 'font-semibold text-white'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                {e.texto}
                <span
                  className={`absolute inset-x-3 bottom-0 h-0.5 rounded-lg transition-all duration-200 ${
                    activa ? 'bg-white' : 'bg-transparent'
                  }`}
                />
              </Link>
            );
          })}
        </div>
        <form action={salir} className="ml-auto flex shrink-0 items-center gap-3 py-2 text-sm">
          {config && (
            <Link
              href={config}
              aria-label="Configuración"
              title="Configuración"
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors duration-150 ${
                // El registro del barrido se entra desde Configuración (Willy, 7/12): ahí se marca.
                ruta.startsWith(config) || ruta === '/oportunidades' || ruta.startsWith('/oportunidades/')
                  ? 'bg-white/15 text-white'
                  : 'text-white/70 hover:bg-white/10 hover:text-white'
              }`}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
            </Link>
          )}
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold transition-colors duration-200 bg-white/15 text-white`}
          >
            {iniciales}
          </span>
          <span className={`hidden md:inline text-white/85`}>{nombre}</span>
          <button
            className={`rounded-lg border px-3 py-1 transition-colors duration-150 border-white/30 text-white/85 hover:bg-white/10`}
          >
            Salir
          </button>
        </form>
      </nav>
    </header>
  );
}
