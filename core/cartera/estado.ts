/**
 * El estado de una convocatoria, en un solo lugar.
 *
 * Hasta el 2026-12-06 el estado se armaba con cuatro fuentes que podían contradecirse: la decisión
 * del proceso, la «situación» de la postulación, el resultado y la fecha de cierre, además de
 * señales sueltas como el semáforo gris o la etapa del OECE. Una convocatoria cerrada por el
 * registro seguía «abierta» en la cartera y pidiendo cosas, y el azul quería decir GO en el Centro
 * y «Por evaluar» en la cartera.
 *
 * Ahora hay cuatro estados y salen de dos datos: la decisión (`procesos.decision`) y el cierre
 * (`procesos.cerrado_en`). El resultado de la buena pro no es un estado: es un dato de la cerrada.
 * Los códigos de la decisión se quedan como están porque el historial es de solo agregado y
 * renombrarlos dejaría dos vocabularios; lo que cambia son los nombres en pantalla.
 *
 * El mismo día Willy retiró GO / REVISAR / NO GO: eran otra forma de decir «postular» y sumaban
 * ruido. REVISAR se fundió con Por evaluar (migración 050); en la ficha quedan «Preparar
 * propuesta», «Descartar» y «Volver a evaluar», con el mismo nombre que el estado al que llevan.
 *
 * Este módulo no toca la base: lo importan también los componentes del navegador.
 */

export const ESTADOS = ['POR_REVISAR', 'PREPARANDO', 'PRESENTADA', 'CERRADA'] as const;
export type EstadoCartera = (typeof ESTADOS)[number];

export const NOMBRE_ESTADO: Record<EstadoCartera, string> = {
  POR_REVISAR: 'Por evaluar',
  PREPARANDO: 'En preparación',
  PRESENTADA: 'Presentada',
  CERRADA: 'Cerrada',
};

/**
 * Un color por estado, igual en el Centro, la cartera y la ficha.
 *
 * Lo que nadie tomó va en gris para que no compita con lo que GBO sí trabaja; En preparación en
 * marino lleno porque es el trabajo; Presentada en azul porque sólo espera; Cerrada apagada.
 */
export const TONO_ESTADO: Record<EstadoCartera, string> = {
  POR_REVISAR: 'bg-[var(--fondo)] text-[var(--suave)] ring-1 ring-inset ring-[var(--borde)]',
  PREPARANDO: 'bg-[var(--marino)] text-white',
  PRESENTADA: 'bg-[var(--acento-suave)] text-[var(--acento)]',
  CERRADA: 'bg-[var(--fondo)] text-[var(--gris)]',
};

export function estadoDe(decision: string, cerradoEn: string | null): EstadoCartera {
  if (cerradoEn) return 'CERRADA';
  if (decision === 'PRESENTADO') return 'PRESENTADA';
  if (decision === 'PARTICIPAR') return 'PREPARANDO';
  // EVALUANDO (el REVISAR retirado) y DESCARTADO abierto no deberían existir: la migración 050 pasó
  // el primero a Por evaluar y Descartar cierra al instante. Si una fila vieja quedó así, se muestra
  // como lo que nadie trabaja en lugar de inventarle un estado.
  return 'POR_REVISAR';
}

export const RESULTADOS = ['GANO', 'NO_GANO', 'DESCALIFICADO_ERROR_FORMAL', 'DESIERTO', 'NULO'] as const;
export type Resultado = (typeof RESULTADOS)[number];

export const NOMBRE_RESULTADO: Record<Resultado, string> = {
  GANO: 'Ganada',
  NO_GANO: 'No ganada',
  DESCALIFICADO_ERROR_FORMAL: 'Descalificada por error formal',
  DESIERTO: 'Desierto',
  NULO: 'Nulo',
};

const ETAPA_CIERRE: Record<string, string> = {
  NULO: 'el proceso se declaró nulo',
  DESIERTO: 'el proceso quedó desierto',
  CANCELADO: 'el proceso se canceló',
};

/**
 * Por qué se cerró, dicho con lo que la base sabe y sin columna propia: el descarte lo dice la decisión,
 * el resultado lo dice la postulación y el resto es el registro del OECE o la semana de gracia.
 */
export function motivoCierre(decision: string, resultado: string | null, etapa: string | null): string {
  if (resultado) return NOMBRE_RESULTADO[resultado as Resultado] ?? resultado;
  if (decision === 'DESCARTADO') return 'Descartada';
  if (decision === 'PRESENTADO') return 'Presentada, sin resultado';
  const e = etapa ? ETAPA_CIERRE[etapa] : undefined;
  // Una en preparación que se cerró sin llegar a presentarse no es «sin GBO»: GBO la había tomado.
  if (decision === 'PARTICIPAR') return e ? `En preparación, sin presentar: ${e}` : 'En preparación, sin presentar';
  return e ? `Sin GBO: ${e}` : 'Sin GBO';
}

/**
 * La única acción inmediata que queda: anotar en qué terminó una propuesta presentada.
 *
 * Se pide cuando la buena pro ya pasó o cuando el registro cerró el proceso, aunque la
 * convocatoria ya figure cerrada: que el OECE la dé por terminada no dice si GBO ganó.
 */
export function faltaResultado(
  f: { decision: string; resultado: string | null; buenaPro: string | null; cerradoEn: string | null },
  hoy: string,
): boolean {
  if (f.decision !== 'PRESENTADO' || f.resultado) return false;
  return !!f.cerradoEn || (f.buenaPro !== null && f.buenaPro.slice(0, 10) < hoy);
}
