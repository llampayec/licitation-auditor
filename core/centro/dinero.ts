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
  /** Presentada y su buena pro todavía no llega. */
  esperando: GrupoDinero;
  /** Presentada, la buena pro ya pasó y nadie anotó qué pasó. No es dinero en juego: es un hueco. */
  sinResultado: GrupoDinero;
  /** Ganada. */
  ganado: GrupoDinero;
  /** Resuelta sin buena pro a favor: no ganada, descalificada, desierta o nula. */
  sinBuenaPro: GrupoDinero;
  /** Todo lo que decidimos postular: la suma de los cinco grupos. */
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
  buena_pro: string | null;
};

const GRUPOS = ['enPreparacion', 'esperando', 'sinResultado', 'ganado', 'sinBuenaPro'] as const;
type Grupo = (typeof GRUPOS)[number];

/**
 * En qué grupo cae una postulación, o null si todavía no es dinero comprometido.
 *
 * Una presentada cuya buena pro ya pasó no está esperando: el resultado salió y nadie lo anotó.
 * Contarla como dinero en juego infla la cifra con convocatorias de hace meses. Si no se conoce la
 * fecha de la buena pro no se adivina: sigue esperando, que es lo único que consta.
 */
export function grupoDe(f: Pick<Fila, 'situacion' | 'resultado'> & { buena_pro?: string | null }, hoy?: string): Grupo | null {
  if (f.situacion === 'GANADA' || f.resultado === 'GANO') return 'ganado';
  if (f.situacion === 'NO_GANADA' || f.situacion === 'CERRADA' || f.resultado) return 'sinBuenaPro';
  if (f.situacion === 'PRESENTADA') return hoy && f.buena_pro && f.buena_pro < hoy ? 'sinResultado' : 'esperando';
  if (f.situacion === 'EN_PREPARACION') return 'enPreparacion';
  return null;
}

/** El importe que representa esa postulación: lo adjudicado si se ganó y está anotado, si no el valor referencial. */
const importeDe = (f: Fila, grupo: Grupo): number | null => {
  const n = grupo === 'ganado' && f.monto_adjudicado != null ? f.monto_adjudicado : f.valor_referencial;
  return n != null && Number.isFinite(n) ? n : null;
};

export function dineroPostulado(db: DB, moneda = 'PEN', hoy?: string): DineroPostulado {
  const filas = db
    .prepare(
      `SELECT po.situacion, po.resultado, po.monto_adjudicado, pr.valor_referencial, pr.moneda,
              (SELECT h.fecha FROM hitos h WHERE h.proceso_id = pr.id AND h.tipo = 'BUENA_PRO') AS buena_pro
       FROM postulaciones po JOIN procesos pr ON pr.id = po.proceso_id
       WHERE po.situacion IN ('EN_PREPARACION', 'PRESENTADA', 'GANADA', 'NO_GANADA', 'CERRADA')`,
    )
    .all() as Fila[];

  const vacio = (): GrupoDinero => ({ n: 0, monto: 0 });
  const r: DineroPostulado = {
    moneda,
    enPreparacion: vacio(),
    esperando: vacio(),
    sinResultado: vacio(),
    ganado: vacio(),
    sinBuenaPro: vacio(),
    total: vacio(),
    enJuego: vacio(),
    sinImporte: 0,
    otrasMonedas: [],
  };
  const otras = new Map<string, number>();

  for (const f of filas) {
    const grupo = grupoDe(f, hoy);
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
