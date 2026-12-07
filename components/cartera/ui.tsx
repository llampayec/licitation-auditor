import { dia, fechaHora } from '@/core/formato/fecha';
import { claseBoton } from '@/components/ui/estilos';

export const HITO_CORTO: Record<string, string> = {
  CONSULTAS: 'Consultas',
  INTEGRACION: 'Integración',
  PRESENTACION: 'Presentación',
  BUENA_PRO: 'Buena pro',
};

/** Los nombres de los días y los meses viven en core/formato/fecha. Aquí quedan los alias que usa la cartera. */
export const fechaCorta = dia;
export { fechaHora };

export function soles(v: number | null, moneda?: string | null): string {
  if (v === null || v === undefined) return '—';
  const s = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 }).format(v);
  return `${moneda && moneda !== 'PEN' ? moneda + ' ' : 'S/ '}${s}`;
}

/** '0' → 'vence hoy'; '1' → 'falta 1 día'; '3' → 'faltan 3 días' (hábiles). */
export function faltanTexto(d: number | null): string {
  if (d === null) return '';
  if (d <= 0) return 'vence hoy';
  return d === 1 ? 'falta 1 día' : `faltan ${d} días`;
}

/** Enlace al buscador público del SEACE; la extensión de GBO prepara la búsqueda con la nomenclatura. */
export function enlaceSeace(nomenclatura: string | null): string {
  const base = 'https://prod2.seace.gob.pe/seacebus-uiwd-pub/buscadorPublico/buscadorPublico.xhtml';
  return nomenclatura ? `${base}#gbo=${encodeURIComponent(nomenclatura)}` : base;
}

/**
 * El único botón al SEACE, con un solo texto en toda la plataforma. Dice «Revisar» y no «Abrir la
 * ficha» porque el enlace abre el buscador con la nomenclatura: la ficha la abre la persona, y al
 * abrirla la extensión la lee.
 */
export function BotonSeace({ nomenclatura, compacto, tono = 'primario' }: { nomenclatura: string | null; compacto?: boolean; tono?: 'primario' | 'secundario' }) {
  return (
    <a href={enlaceSeace(nomenclatura)} target="_blank" rel="noopener noreferrer" className={claseBoton(tono, compacto ? 'compacto' : 'normal', 'shrink-0')}>
      Revisar en el SEACE ↗
    </a>
  );
}

