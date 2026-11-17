import type { DB } from '@/lib/db';

/**
 * Cuánto dinero tiene GBO puesto en la mesa y cuánto de eso ya se ganó.
 *
 * Solo entra lo que el equipo decidió postular: una convocatoria en evaluación todavía no es dinero
 * comprometido y una descartada nunca lo fue. De cada una se toma el valor referencial, salvo en las
 * ganadas, donde manda el monto adjudicado cuando está registrado.
 *
 * Dos cosas no se maquillan, porque un total redondo que esconde un hueco es peor que un total con nota:
 * las convocatorias sin valor referencial se cuentan aparte (el total es un piso, no una cifra cerrada)
 * y los importes en otra moneda no se suman a la principal.
 */

export interface GrupoDinero {
  n: number;
  monto: number;
}

export interface DineroPostulado {
  /** La moneda de la mayoría de las convocatorias contadas; en ella están todos los montos. */
  moneda: string;
  /** Decidimos postular y la propuesta se está armando. */
  enPreparacion: GrupoDinero;
  /** Presentada: solo falta que salga la buena pro. */
  esperando: GrupoDinero;
  /** Ganada. */
  ganado: GrupoDinero;
  /** Resuelta sin buena pro a favor: no ganada, descalificada, desierta o nula. */
  sinBuenaPro: GrupoDinero;
  /** Todo lo que decidimos postular: la suma de los cuatro grupos. */
  total: GrupoDinero;
  /** Lo que sigue vivo: en preparación más lo que espera resultado. */
  enJuego: GrupoDinero;
  /** Contadas pero sin importe conocido: por eso el total es un piso. */
  sinImporte: number;
  /** Lo que quedó fuera del total por estar en otra moneda. */
  otrasMonedas: { moneda: string; n: number }[];
}

type Fila = {
  situacion: string;
  resultado: string | null;
  monto_adjudicado: number | null;
  valor_referencial: number | null;
  moneda: string | null;
};

const GRUPOS = ['enPreparacion', 'esperando', 'ganado', 'sinBuenaPro'] as const;
type Grupo = (typeof GRUPOS)[number];

/** En qué grupo cae una postulación, o null si todavía no es dinero comprometido. */
export function grupoDe(f: Pick<Fila, 'situacion' | 'resultado'>): Grupo | null {
  if (f.situacion === 'GANADA' || f.resultado === 'GANO') return 'ganado';
  if (f.situacion === 'NO_GANADA' || f.situacion === 'CERRADA' || f.resultado) return 'sinBuenaPro';
  if (f.situacion === 'PRESENTADA') return 'esperando';
  if (f.situacion === 'EN_PREPARACION') return 'enPreparacion';
  return null;
}

/** El importe que representa esa postulación: lo adjudicado si se ganó y está anotado, si no el valor referencial. */
const importeDe = (f: Fila, grupo: Grupo): number | null => {
  const n = grupo === 'ganado' && f.monto_adjudicado != null ? f.monto_adjudicado : f.valor_referencial;
  return n != null && Number.isFinite(n) ? n : null;
};

export function dineroPostulado(db: DB, moneda = 'PEN'): DineroPostulado {
  const filas = db
    .prepare(
      `SELECT po.situacion, po.resultado, po.monto_adjudicado, pr.valor_referencial, pr.moneda
       FROM postulaciones po JOIN procesos pr ON pr.id = po.proceso_id
       WHERE po.situacion IN ('EN_PREPARACION', 'PRESENTADA', 'GANADA', 'NO_GANADA', 'CERRADA')`,
    )
    .all() as Fila[];

  const vacio = (): GrupoDinero => ({ n: 0, monto: 0 });
  const r: DineroPostulado = {
    moneda,
    enPreparacion: vacio(),
    esperando: vacio(),
    ganado: vacio(),
    sinBuenaPro: vacio(),
    total: vacio(),
    enJuego: vacio(),
    sinImporte: 0,
    otrasMonedas: [],
  };
  const otras = new Map<string, number>();

  for (const f of filas) {
    const grupo = grupoDe(f);
    if (!grupo) continue;
    const propia = f.moneda ?? moneda;
    if (propia !== moneda) {
      otras.set(propia, (otras.get(propia) ?? 0) + 1);
      continue;
    }
    r[grupo].n++;
    r.total.n++;
    const importe = importeDe(f, grupo);
    if (importe == null) r.sinImporte++;
    else {
      r[grupo].monto += importe;
      r.total.monto += importe;
    }
  }

  r.enJuego = {
    n: r.enPreparacion.n + r.esperando.n,
    monto: r.enPreparacion.monto + r.esperando.monto,
  };
  r.otrasMonedas = [...otras].map(([m, n]) => ({ moneda: m, n })).sort((a, b) => b.n - a.n);
  return r;
}
