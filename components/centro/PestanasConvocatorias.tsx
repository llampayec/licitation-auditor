'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Dos vistas del mismo universo: lo que seguimos y lo que el SEACE trajo sin que nadie lo mire todavía.
 *
 * El avance por pasos y los planteles se entran desde la ficha de su convocatoria, que es donde se
 * necesitan. Acá sobraban: convertían una decisión de dos opciones en una de cuatro.
 */
const PESTANAS = [
  { href: '/convocatorias', texto: 'Cartera' },
  { href: '/oportunidades', texto: 'Oportunidades detectadas' },
];

export function PestanasConvocatorias() {
  const ruta = usePathname();
  return (
    <nav aria-label="Convocatorias" className="mb-6 flex items-center gap-1 overflow-x-auto rounded-xl bg-white p-1 text-sm shadow-[var(--sombra)] ring-1 ring-[var(--borde)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:inline-flex sm:overflow-visible">
      {PESTANAS.map((p) => {
        const activa = ruta === p.href || ruta.startsWith(p.href + '/');
        return (
          <Link key={p.href} href={p.href} aria-current={activa ? 'page' : undefined} className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 transition-colors sm:px-4 ${activa ? 'bg-[var(--marino)] font-semibold text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`}>
            {p.texto}
          </Link>
        );
      })}
    </nav>
  );
}
