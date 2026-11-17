import { REGLAS } from './reglas';
import {
  estadoEfectivo,
  json,
  type Estado,
  type FilaEvaluacion,
  type FilaRequisito,
  type Numerico,
  type Veredicto,
  type Vigencia,
} from './tipos';

/** Comparaciones y veredicto. Todo es código determinista: la IA nunca decide el veredicto ni suma montos. */

export interface EvidenciaNumerica {
  codigo: string;
  documento: string;
  datos: Record<string, unknown>;
}

export interface ChequeoNumerico {
  required: number;
  offered: number;
  unit: string;
  kind: 'min' | 'max';
  aggregation: string;
  ratio: number;
  cumple: boolean;
  evidencias_usadas: string[];
  computed_by: 'code';
}

const MONEDAS = new Set(['PEN', 'USD', 'SOLES', 'S/', 'S/.', 'DOLARES', 'EUR']);

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const dia = (iso: string): number => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;

/**
 * Días cubiertos por la unión de periodos: los tramos que se traslapan no se cuentan dos veces.
 * Un periodo incluye el día de inicio y el de fin.
 */
export function diasUnion(periodos: { inicio: string; fin: string }[]): number {
  const tramos = periodos
    .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.inicio) && /^\d{4}-\d{2}-\d{2}$/.test(p.fin) && p.fin >= p.inicio)
    .map((p) => [dia(p.inicio), dia(p.fin)] as const)
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let desde = -Infinity;
  let hasta = -Infinity;
  for (const [i, f] of tramos) {
    if (i > hasta + 1) {
      if (hasta >= desde && Number.isFinite(desde)) total += hasta - desde + 1;
      desde = i;
      hasta = f;
    } else if (f > hasta) hasta = f;
  }
  if (Number.isFinite(desde)) total += hasta - desde + 1;
  return total;
}

/** Convierte días a la unidad pedida (meses de 30 días, años de 365). */
function desdeDias(dias: number, unidad: string): number {
  const u = unidad.toLowerCase();
  if (u.startsWith('mes')) return dias / 30;
  if (u.startsWith('a')) return dias / 365;
  return dias;
}

/** Suma o agrega los valores de las evidencias citadas, sin repetir la misma evidencia ni documentos duplicados. */
export function chequeoNumerico(
  req: Numerico,
  citadas: EvidenciaNumerica[],
  excluidos: ReadonlySet<string> = new Set(),
): ChequeoNumerico | null {
  const vistas = new Set<string>();
  const usables = citadas.filter((e) => {
    if (vistas.has(e.codigo) || excluidos.has(e.documento)) return false;
    vistas.add(e.codigo);
    return true;
  });
  if (usables.length === 0) return null;

  let ofrecido: number;
  const esDinero = MONEDAS.has(req.unit.toUpperCase());
  if (req.aggregation === 'union_days') {
    const periodos = usables
      .map((e) => ({ inicio: String(e.datos.fecha_inicio ?? ''), fin: String(e.datos.fecha_fin ?? '') }))
      .filter((p) => p.inicio && p.fin);
    if (periodos.length === 0) return null;
    ofrecido = desdeDias(diasUnion(periodos), req.unit);
  } else if (req.aggregation === 'count') {
    ofrecido = usables.length;
  } else {
    const valores = usables.map((e) => num(esDinero ? e.datos.monto : (e.datos.cantidad ?? e.datos.monto))).filter((v): v is number => v !== null);
    if (valores.length === 0) return null;
    ofrecido = req.aggregation === 'max' ? Math.max(...valores) : valores.reduce((a, b) => a + b, 0);
  }
  ofrecido = Math.round(ofrecido * 100) / 100;

  const cumple = req.kind === 'min' ? ofrecido >= req.value : ofrecido <= req.value;
  const ratio = req.kind === 'min' ? (req.value === 0 ? 1 : Math.min(ofrecido / req.value, 1)) : cumple ? 1 : req.value / ofrecido;
  return {
    required: req.value,
    offered: ofrecido,
    unit: req.unit,
    kind: req.kind,
    aggregation: req.aggregation,
    ratio: Math.round(ratio * 1000) / 1000,
    cumple,
    evidencias_usadas: usables.map((e) => e.codigo),
    computed_by: 'code',
  };
}

export interface ChequeoVigencia {
  fecha_referencia: string;
  vencimientos: { evidencia: string; vigencia_hasta: string; vigente: boolean }[];
  vigente: boolean;
  computed_by: 'code';
}

/** Compara las fechas de vencimiento de las evidencias con la fecha de presentación (u otra fecha fija). */
export function chequeoVigencia(
  req: Vigencia,
  citadas: EvidenciaNumerica[],
  fechaPresentacion: string | null,
): ChequeoVigencia | null {
  const referencia = req.must_be_valid_at === 'fecha_presentacion' ? fechaPresentacion : req.must_be_valid_at;
  if (!referencia || !/^\d{4}-\d{2}-\d{2}$/.test(referencia)) return null;
  const venc = citadas
    .map((e) => ({ evidencia: e.codigo, vigencia_hasta: String(e.datos.vigencia_hasta ?? '') }))
    .filter((v) => /^\d{4}-\d{2}-\d{2}$/.test(v.vigencia_hasta))
    .map((v) => ({ ...v, vigente: v.vigencia_hasta >= referencia }));
  if (venc.length === 0) return null;
  return { fecha_referencia: referencia, vencimientos: venc, vigente: venc.every((v) => v.vigente), computed_by: 'code' };
}

/**
 * Reconcilia el estado que devolvió la IA con los chequeos hechos por código.
 * Si el código contradice a la IA, el requisito pasa a NO DETERMINABLE con la contradicción registrada.
 */
export function reconciliar(
  estadoIA: Estado,
  numerico: ChequeoNumerico | null,
  vigencia: ChequeoVigencia | null,
): { estado: Estado; contradicciones: string[] } {
  const contradicciones: string[] = [];
  let estado = estadoIA;
  if (numerico) {
    const deberia: Estado = numerico.cumple ? 'CUMPLE' : 'NO CUMPLE';
    if (estadoIA === 'NO DETERMINABLE') estado = deberia;
    else if (estadoIA !== deberia) {
      estado = 'NO DETERMINABLE';
      contradicciones.push(
        `La evaluación indicó ${estadoIA}, pero el cálculo da ${numerico.offered} ${numerico.unit} frente a ${numerico.required} ${numerico.unit} exigidos (${numerico.kind === 'min' ? 'mínimo' : 'máximo'}).`,
      );
    }
  }
  if (vigencia && estado !== 'NO DETERMINABLE') {
    if (!vigencia.vigente && estado === 'CUMPLE') {
      estado = 'NO CUMPLE';
    } else if (vigencia.vigente && estado === 'NO CUMPLE' && !numerico) {
      contradicciones.push('Las fechas están vigentes a la fecha de presentación, pero la evaluación indicó NO CUMPLE.');
      estado = 'NO DETERMINABLE';
    }
  }
  return { estado, contradicciones };
}

// ------------------------------------------------------------------------------------------ veredicto

const pct = (n: number) => Math.round(n * 10) / 10;

export function calcularVeredicto(
  requisitos: FilaRequisito[],
  evaluaciones: FilaEvaluacion[],
  ahora: string,
): Veredicto {
  const porCodigo = new Map(evaluaciones.map((e) => [e.requisito, e]));
  const vigentes = requisitos.filter((r) => r.estado_revision !== 'eliminado');
  const conteos = { total: 0, cumple: 0, no_cumple: 0, no_determinable: 0 };
  const porCategoria: Veredicto['por_categoria'] = {};
  const noCumplen: string[] = [];
  const noDeterminables: string[] = [];
  let pesoDeterminable = 0;
  let pesoLogrado = 0;
  let pesoConsiderado = 0;

  for (const r of vigentes) {
    const ev = porCodigo.get(r.codigo);
    const estado: Estado = ev ? estadoEfectivo(ev) : 'NO DETERMINABLE';
    const cat = (porCategoria[r.categoria] ??= { total: 0, cumple: 0, no_cumple: 0, no_determinable: 0 });
    cat.total++;
    if (estado === 'CUMPLE') cat.cumple++;
    else if (estado === 'NO CUMPLE') cat.no_cumple++;
    else cat.no_determinable++;

    if (!(REGLAS.categorias_incluidas as readonly string[]).includes(r.categoria)) continue;
    conteos.total++;
    pesoConsiderado += r.peso;
    if (estado === 'CUMPLE') conteos.cumple++;
    else if (estado === 'NO CUMPLE') conteos.no_cumple++;
    else conteos.no_determinable++;

    if (r.eliminatorio) {
      if (estado === 'NO CUMPLE') noCumplen.push(r.codigo);
      else if (estado === 'NO DETERMINABLE') noDeterminables.push(r.codigo);
    }
    if (estado === 'NO DETERMINABLE') continue;
    pesoDeterminable += r.peso;
    let logro = estado === 'CUMPLE' ? 1 : 0;
    if (estado === 'NO CUMPLE' && REGLAS.logro_parcial_numerico && r.numerico && ev && !ev.correccion_estado) {
      const chk = json<{ ratio?: number } | null>(ev.chequeo_numerico, null);
      if (chk && typeof chk.ratio === 'number') logro = chk.ratio;
    }
    pesoLogrado += r.peso * logro;
  }

  const cumplimiento = pesoDeterminable > 0 ? pct((100 * pesoLogrado) / pesoDeterminable) : null;
  const cobertura = pesoConsiderado > 0 ? pct((100 * pesoDeterminable) / pesoConsiderado) : null;
  const veredicto: Veredicto['veredicto'] = noCumplen.length > 0 ? 'NO CUMPLE' : noDeterminables.length > 0 ? 'PENDIENTE DE REVISIÓN' : 'CUMPLE';
  return {
    veredicto,
    cumplimiento_pct: cumplimiento,
    incumplimiento_pct: cumplimiento === null ? null : pct(100 - cumplimiento),
    cobertura_pct: cobertura,
    conteos,
    eliminatorios_no_cumplen: noCumplen,
    eliminatorios_no_determinables: noDeterminables,
    por_categoria: porCategoria,
    version_reglas: REGLAS.version,
    calculado_en: ahora,
  };
}

export function semaforo(cumplimiento: number | null): 'VERDE' | 'AMBAR' | 'ROJO' | 'NEUTRO' {
  if (cumplimiento === null) return 'NEUTRO';
  if (cumplimiento >= REGLAS.semaforo.verde_desde) return 'VERDE';
  if (cumplimiento >= REGLAS.semaforo.ambar_desde) return 'AMBAR';
  return 'ROJO';
}
