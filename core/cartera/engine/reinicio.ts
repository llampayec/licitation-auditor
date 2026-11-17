/**
 * El buscador del SEACE trae, en la columna «Reiniciado Desde», la etapa desde la que se reinició un proceso
 * (por ejemplo «Integración de las Bases»). La ficha no lo muestra, así que la extensión lo envía junto al cronograma.
 */
export interface Reinicio {
  /** Texto para el historial de la plataforma. */
  texto: string;
  /** Verdadero cuando el proceso se reinició desde la integración de las bases: las bases ya se integraron. */
  basesIntegradas: boolean;
}

const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');

export function describirReinicio(reiniciadoDesde: string | null | undefined, publicado?: string | null): Reinicio | null {
  const etapa = (reiniciadoDesde ?? '').replace(/\s+/g, ' ').trim();
  if (!etapa) return null;
  const cuando = publicado ? ` (versión publicada el ${publicado.trim()})` : '';
  if (/^integracion de (las )?bases/.test(sinTildes(etapa).toLowerCase())) {
    return { texto: `Bases integradas: el proceso se reinició desde «${etapa}»${cuando}`, basesIntegradas: true };
  }
  return { texto: `Proceso reiniciado desde «${etapa}»${cuando}`, basesIntegradas: false };
}
