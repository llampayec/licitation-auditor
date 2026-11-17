import Link from 'next/link';
import { claseBoton, claseChip, type Tamano, type TonoBoton, type TonoChip } from './estilos';

/** Botón de acción. El tono dice qué peso tiene, no de qué color es: así no se decide el color en cada pantalla. */
export function Boton({
  tono = 'primario',
  tamano = 'normal',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { tono?: TonoBoton; tamano?: Tamano }) {
  return <button {...props} className={claseBoton(tono, tamano, className)} />;
}

/** Lo mismo, cuando la acción es ir a otro sitio. */
export function BotonEnlace({
  tono = 'secundario',
  tamano = 'normal',
  className,
  href,
  externo,
  ...props
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { tono?: TonoBoton; tamano?: Tamano; href: string; externo?: boolean }) {
  const clase = claseBoton(tono, tamano, className);
  if (externo) return <a {...props} href={href} target="_blank" rel="noreferrer" className={clase} />;
  return <Link {...props} href={href} className={clase} />;
}

/** Etiqueta de estado. Dos como máximo por fila: la tercera baja a metadato. */
export function Chip({ tono = 'neutro', className, children }: { tono?: TonoChip; className?: string; children: React.ReactNode }) {
  return <span className={claseChip(tono, className)}>{children}</span>;
}
