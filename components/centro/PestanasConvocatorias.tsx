'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * La cartera —una sola, con todo el radar principal adentro—, el registro de lo que el barrido vio
 * y quedó fuera, y la cola de fichas del SEACE que hay que abrir hoy para saber cuándo se presenta.
 *
 * El avance por pasos y los planteles se entran desde la ficha de su convocatoria, que es donde se
 * necesitan. Acá sobraban: convertían una decisión de dos opciones en una de cuatro.
 */
const PESTANAS = [
  { href: '/convocatorias', texto: 'Cartera' },
  { href: '/oportunidades', texto: 'Registro del barrido' },
  { href: '/oportunidades/fichas', texto: 'Fichas por leer' },
];

export function PestanasConvocatorias() {
  const ruta = usePathname();
  return (
    <nav aria-label="Convocatorias" className="mb-6 flex items-center gap-1 overflow-x-auto rounded-xl bg-white p-1 text-sm shadow-[var(--sombra)] ring-1 ring-[var(--borde)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:inline-flex sm:overflow-visible">
      {PESTANAS.map((p) => {
        // Gana la pestaña más específica: en /oportunidades/fichas no se marca también /oportunidades.
        const coincide = (h: string) => ruta === h || ruta.startsWith(h + '/');
        const activa = coincide(p.href) && !PESTANAS.some((q) => q.href.length > p.href.length && coincide(q.href));
        return (
          <Link key={p.href} href={p.href} aria-current={activa ? 'page' : undefined} className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 transition-colors sm:px-4 ${activa ? 'bg-[var(--marino)] font-semibold text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`}>
            {p.texto}
          </Link>
        );
      })}
    </nav>
  );
}
