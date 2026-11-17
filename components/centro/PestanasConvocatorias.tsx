'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** La cartera es la vista principal; las nuevas del SEACE y el avance por pasos son vistas de apoyo. */
const PESTANAS = [
  { href: '/convocatorias', texto: 'Cartera' },
  { href: '/oportunidades', texto: 'Oportunidades detectadas' },
  { href: '/postulaciones', texto: 'Avance por pasos' },
  { href: '/plantel', texto: 'Planteles' },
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
