/**
 * Las clases de los cuatro botones y de los chips, en un solo lugar.
 * Antes el botón principal era marino en unas pantallas y `--acento` en otras ocho, lo que hacía dudar
 * de si hacían lo mismo. Regla: `--acento` es color de enlace, nunca fondo de botón.
 */

export type TonoBoton = 'primario' | 'secundario' | 'terciario' | 'destructivo';
export type Tamano = 'normal' | 'compacto';

const BASE = 'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:opacity-60';

const TONOS: Record<TonoBoton, string> = {
  primario: 'bg-[var(--marino)] text-white hover:bg-[var(--marino-2)]',
  secundario: 'border border-[var(--borde)] bg-white text-[var(--marino)] hover:bg-[var(--fondo)]',
  terciario: 'text-[var(--acento)] hover:bg-[var(--acento-suave)]',
  destructivo: 'bg-[var(--rojo)] text-white hover:opacity-90',
};

const TAMANOS: Record<Tamano, string> = { normal: 'px-4 py-2 text-sm', compacto: 'px-3 py-1.5 text-xs' };

export const claseBoton = (tono: TonoBoton = 'primario', tamano: Tamano = 'normal', extra = ''): string =>
  `${BASE} ${TONOS[tono]} ${TAMANOS[tamano]} ${extra}`.trim();

/** Los cuatro tonos de chip, con el mismo significado en toda la plataforma. */
export type TonoChip = 'neutro' | 'verde' | 'ambar' | 'rojo' | 'acento';

const CHIPS: Record<TonoChip, string> = {
  neutro: 'bg-[var(--fondo)] text-[var(--suave)]',
  verde: 'bg-[var(--verde-suave)] text-[var(--verde)]',
  ambar: 'bg-[var(--ambar-suave)] text-[var(--ambar)]',
  rojo: 'bg-[var(--rojo-suave)] text-[var(--rojo)]',
  acento: 'bg-[var(--acento-suave)] text-[var(--acento)]',
};

export const claseChip = (tono: TonoChip = 'neutro', extra = ''): string =>
  `inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${CHIPS[tono]} ${extra}`.trim();
