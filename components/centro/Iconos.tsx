/**
 * Los pocos íconos del Centro de control, dibujados a mano en SVG para no sumar una dependencia.
 * Trazo de 1,75 px y caja de 24: se ven iguales a 16 y a 20 px. Siempre acompañan a un texto.
 */

type Props = { className?: string };
const base = (d: React.ReactNode, { className = 'h-4 w-4' }: Props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
    {d}
  </svg>
);

export const Calendario = (p: Props) => base(<><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>, p);
export const Reloj = (p: Props) => base(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>, p);
export const Lista = (p: Props) => base(<><path d="M9 6.5h11M9 12h11M9 17.5h11" /><circle cx="4.5" cy="6.5" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="17.5" r="1" /></>, p);
export const Moneda = (p: Props) => base(<><circle cx="12" cy="12" r="8.5" /><path d="M14.8 9.2c-.6-.8-1.6-1.2-2.8-1.2-1.6 0-2.8.8-2.8 2s1.2 1.7 2.8 2 2.8.8 2.8 2-1.2 2-2.8 2c-1.2 0-2.2-.4-2.8-1.2M12 6.5V8M12 16v1.5" /></>, p);
export const Radar = (p: Props) => base(<><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><path d="M12 12l6-6" /></>, p);
export const Actividad = (p: Props) => base(<path d="M3 12h4l3-7 4 14 3-7h4" />, p);
export const Alerta = (p: Props) => base(<><path d="M12 3.5 21 19.5H3L12 3.5Z" /><path d="M12 10v4M12 17h.01" /></>, p);
export const Flecha = (p: Props) => base(<path d="M5 12h14M13 6l6 6-6 6" />, p);
export const Externo = (p: Props) => base(<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />, p);
export const Pausa = (p: Props) => base(<><circle cx="12" cy="12" r="8.5" /><path d="M10 9v6M14 9v6" /></>, p);
export const Documento = (p: Props) => base(<><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20V3.5Z" /><path d="M14 3.5V8h4M9.5 12.5h5M9.5 16h5" /></>, p);
export const Visto = (p: Props) => base(<path d="M5 12.5 10 17.5 19 7" />, p);
export const Punto = (p: Props) => base(<circle cx="12" cy="12" r="3" fill="currentColor" />, p);
