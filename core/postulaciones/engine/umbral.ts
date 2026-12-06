/**
 * El umbral de GBO.
 *
 * Está escrito en `docs/criterio/prompt_gbo.md`, en el párrafo que empieza por UMBRALES, y dice
 * esto, literal:
 *
 *   «radar principal fuera de Lima estrictamente > S/900,000; Lima Metropolitana y región Lima
 *    todos los montos. Complementario fuera de Lima > S/200,000 y <= S/900,000. Fuera de Lima
 *    <= S/200,000, fuera de seguimiento comercial ordinario.»
 *
 * Son tres niveles de atención, no un filtro. Nada se descarta: el mismo prompt insiste dos veces
 * en no excluir procesos, una por derecho de participación gratuito y otra por costo cero. El tramo
 * decide dónde aparece una convocatoria y si genera aviso, nunca si se guarda.
 *
 * Este módulo es el único sitio donde vive la regla. Cualquier pantalla que quiera respetarla la
 * llama en vez de reimplementarla, porque a la tercera copia una se desincroniza. Si GBO mueve un
 * corte, se cambia acá y se recalcula.
 */

/** Los cortes, tal como los fija GBO. Fuera de Lima; en Lima no hay piso. */
export const CORTE_PRINCIPAL = 900_000;
export const CORTE_COMPLEMENTARIO = 200_000;

/**
 * Los departamentos sin piso de monto.
 *
 * El prompt dice «Lima Metropolitana y región Lima» y no nombra al Callao, que en el OCDS es su
 * propio departamento. Comercialmente el Callao es Lima metropolitana —una supervisión en Ventanilla
 * se moviliza igual que una en San Miguel, y GBO tiene una del Gobierno Regional del Callao en
 * cartera—, pero eso lo decide GBO, no nosotros. Queda como dice el documento, y agregar 'CALLAO'
 * a esta lista es todo lo que hace falta si responden que sí. Al 2026-12-04 mueve 7 convocatorias.
 */
export const SIN_PISO = ['LIMA'] as const;

export type Tramo =
  /** Lo que GBO sigue de forma ordinaria. */
  | 'PRINCIPAL'
  /** Por debajo del corte principal pero todavía en el radar. */
  | 'COMPLEMENTARIO'
  /** Fuera del seguimiento comercial ordinario. Se guarda igual. */
  | 'FUERA_DE_SEGUIMIENTO'
  /** La convocatoria no publicó monto: la cuantía vive dentro de las bases. */
  | 'SIN_MONTO'
  /** Hay monto pero no sabemos de dónde es, así que no se puede saber si le toca piso. */
  | 'SIN_UBICACION';

export interface Clasificable {
  /** Departamento, normalizado en mayúsculas sin tildes. Es lo que GBO llama «región». */
  departamento: string | null;
  /** Valor referencial en soles. Nulo o cero significa que no se publicó. */
  monto: number | null;
}

/** Si al departamento no le aplica piso de monto. */
export function sinPisoDeMonto(departamento: string | null): boolean {
  return !!departamento && (SIN_PISO as readonly string[]).includes(departamento);
}

/**
 * En cuál de los tres niveles de GBO cae una convocatoria.
 *
 * El orden de las preguntas importa. Sin monto no hay nada que comparar, y se dice así en vez de
 * suponer que es chica. Por encima del corte principal el lugar no cambia nada: dentro o fuera de
 * Lima es radar principal. Por debajo, sin departamento no se puede decidir, porque la regla de
 * Lima es justamente la excepción al piso: suponer «no es Lima» degradaría en silencio
 * convocatorias limeñas, que es el error que el piso nacional ya cometió una vez.
 */
export function tramoDe({ departamento, monto }: Clasificable): Tramo {
  if (monto === null || monto <= 0) return 'SIN_MONTO';
  if (monto > CORTE_PRINCIPAL) return 'PRINCIPAL';
  if (sinPisoDeMonto(departamento)) return 'PRINCIPAL';
  if (!departamento) return 'SIN_UBICACION';
  if (monto > CORTE_COMPLEMENTARIO) return 'COMPLEMENTARIO';
  return 'FUERA_DE_SEGUIMIENTO';
}

/** Cómo se nombra cada tramo donde lo lee una persona. */
export const NOMBRE_TRAMO: Record<Tramo, string> = {
  PRINCIPAL: 'Radar principal',
  COMPLEMENTARIO: 'Radar complementario',
  FUERA_DE_SEGUIMIENTO: 'Fuera de seguimiento ordinario',
  SIN_MONTO: 'Sin monto publicado',
  SIN_UBICACION: 'Sin ubicación',
};
