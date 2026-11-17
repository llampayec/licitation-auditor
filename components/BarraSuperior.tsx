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
 * Barra superior: clara arriba de todo y oscura en cuanto el contenido empieza a pasar por debajo.
 * La pestaña activa lleva una línea de acento.
 */
export function BarraSuperior({ enlaces, config, nombre, salir }: Props) {
  const ruta = usePathname();
  const oscura = true;

  const iniciales = nombre
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <header
      className={`sticky top-0 z-30 transition-colors duration-200 ${
        oscura ? 'bg-[var(--marino-3)]/95 text-white shadow-[0_1px_0_rgba(255,255,255,0.08)] backdrop-blur' : 'border-b border-[var(--borde)] bg-white/85 text-[var(--marino)] backdrop-blur'
      }`}
    >
      <nav className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 px-4">
        <Link href="/" className="flex shrink-0 items-center gap-3 py-3">
          <span className="relative block h-8 w-[82px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/maximize-logo-marino.png" alt="Maximize Consultora" className={`absolute inset-0 h-8 w-auto transition-opacity duration-200 ${oscura ? 'opacity-0' : 'opacity-100'}`} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/maximize-logo.png" alt="" aria-hidden className={`absolute inset-0 h-8 w-auto transition-opacity duration-200 ${oscura ? 'opacity-100' : 'opacity-0'}`} />
          </span>
          <span style={{ fontFamily: 'var(--font-titulo, inherit)' }} className={`border-l pl-3 text-base font-bold tracking-tight transition-colors duration-200 ${oscura ? 'border-white/25 text-white' : 'border-[var(--borde)] text-[var(--marino)]'}`}>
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
                    ? oscura
                      ? 'font-semibold text-white'
                      : 'font-semibold text-[var(--marino)]'
                    : oscura
                      ? 'text-white/70 hover:text-white'
                      : 'text-[var(--suave)] hover:text-[var(--marino)]'
                }`}
              >
                {e.texto}
                <span
                  className={`absolute inset-x-3 bottom-0 h-0.5 rounded-lg transition-all duration-200 ${
                    activa ? (oscura ? 'bg-white' : 'bg-[var(--acento)]') : 'bg-transparent'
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
                ruta.startsWith(config)
                  ? oscura ? 'bg-white/15 text-white' : 'bg-[var(--acento-suave)] text-[var(--acento)]'
                  : oscura ? 'text-white/70 hover:bg-white/10 hover:text-white' : 'text-[var(--suave)] hover:bg-stone-100 hover:text-[var(--marino)]'
              }`}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
            </Link>
          )}
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold transition-colors duration-200 ${
              oscura ? 'bg-white/15 text-white' : 'bg-[var(--acento-suave)] text-[var(--acento)]'
            }`}
          >
            {iniciales}
          </span>
          <span className={`hidden md:inline ${oscura ? 'text-white/85' : 'text-[var(--texto)]'}`}>{nombre}</span>
          <button
            className={`rounded-lg border px-3 py-1 transition-colors duration-150 ${
              oscura ? 'border-white/30 text-white/85 hover:bg-white/10' : 'border-[var(--borde)] text-[var(--suave)] hover:bg-stone-50'
            }`}
          >
            Salir
          </button>
        </form>
      </nav>
    </header>
  );
}
