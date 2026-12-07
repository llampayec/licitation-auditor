/**
 * Las tres secciones del repositorio, con su ícono y su línea de descripción: las usan el menú de
 * la barra superior, la portada del repositorio y la cabecera de cada sección, para que digan lo
 * mismo en los tres lugares.
 */

export type ClaveSeccion = 'personal' | 'propuestas' | 'empresas';

export const SECCIONES: { clave: ClaveSeccion; href: string; titulo: string; detalle: string }[] = [
  { clave: 'personal', href: '/repositorio/personal', titulo: 'Personal', detalle: 'Profesionales, sus cargos, años y certificados' },
  { clave: 'propuestas', href: '/repositorio/propuestas', titulo: 'Propuestas presentadas', detalle: 'Ofertas ya entregadas, con atajos a sus anexos' },
  { clave: 'empresas', href: '/repositorio/empresas', titulo: 'Empresas', detalle: 'Postores y socios, su facturación y sus papeles' },
];

export function IconoSeccion({ clave, tamano = 20 }: { clave: ClaveSeccion; tamano?: number }) {
  const comun = { width: tamano, height: tamano, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (clave === 'personal')
    return (
      <svg {...comun}>
        <circle cx="9" cy="8" r="3.2" />
        <path d="M3.5 19c.8-3 3-4.6 5.5-4.6s4.7 1.6 5.5 4.6" />
        <circle cx="17" cy="9" r="2.4" />
        <path d="M15.5 14.6c2.3.1 4 1.5 4.8 4.4" />
      </svg>
    );
  if (clave === 'propuestas')
    return (
      <svg {...comun}>
        <path d="M7 3h7l4 4v14H7z" />
        <path d="M14 3v4h4" />
        <path d="M10 12h5M10 16h5" />
      </svg>
    );
  return (
    <svg {...comun}>
      <path d="M4 21V7l6-3v17" />
      <path d="M10 9h10v12" />
      <path d="M3 21h18" />
      <path d="M14 13h2M14 17h2M6.5 10h1M6.5 14h1" />
    </svg>
  );
}
