import type { DB } from '@/lib/db';
import { diasHabiles, sumarDias } from '@/core/cartera/engine/deadlines';
import { resumenPostor, type ResumenPostor } from '@/core/repositorio/repo';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { procesosElevados } from '@/core/cartera/acciones_seace';
import { diasVencida, GRACIA_DIAS } from '@/core/cartera/clasificacion';
import { estadoDe, faltaResultado, motivoCierre, type EstadoCartera } from '@/core/cartera/estado';

export { ESTADOS, NOMBRE_ESTADO, TONO_ESTADO, estadoDe, type EstadoCartera } from '@/core/cartera/estado';

const diaMes = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`;

/**
 * La cartera de convocatorias en una sola tabla: lo que el Excel de Mónica reunía en una hoja,
 * con las cuentas hechas (piso del 90 %, experiencia exigida, si los postores alcanzan).
 */

export interface FilaCartera {
  clave: string;
  id: string; // PRO-xxxx
  titulo: string;
  entidad: string | null;
  nomenclatura: string | null;
  linea: string | null;
  /** Qué clase de trabajo es: consultoría de obra, OXI, obra o servicio. */
  familia: string | null;
  /** Sobre qué: carretera, colegios, hospitales, saneamiento, suelos. */
  sector: string | null;
  presentacion: string | null;
  buenaPro: string | null;
  faltan: number | null;
  estado: EstadoCartera;
  /** Por qué se cerró: NO GO, el resultado, el registro o sin GBO. Null si sigue abierta. */
  motivo: string | null;
  /** La propuesta se presentó y nadie anotó en qué terminó: la única acción inmediata. */
  faltaResultado: boolean;
  postor: ResumenPostor | null;
  clientePostor: string | null;
  valorReferencial: number | null;
  incidencia: string | null;
  incidenciaTono: 'AVISO' | 'NOTA' | null;
  /**
   * Días desde que venció, mientras siga dentro de la semana de gracia.
   *
   * Una convocatoria que nadie tomó se queda a la vista unos días por si la fecha está mal —el
   * cronograma se movió y nadie leyó la ficha— y después pasa sola a Cerrada.
   */
  venciendo: number | null;
}

export function filasCartera(db: DB, hoy: string, feriados: ReadonlySet<string>): FilaCartera[] {
  const procesos = db
    .prepare(
      `SELECT p.id, p.nomenclatura, p.entidad, p.objeto, p.linea, p.familia, p.sector, p.decision, p.valor_referencial, p.observaciones,
              p.revision_pendiente, p.cambio_cronograma_en, p.cerrado_en, p.etapa, p.cliente,
              po.resultado, po.cliente_postor,
              (SELECT fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') AS presentacion,
              (SELECT fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'BUENA_PRO') AS buena_pro
       FROM procesos p LEFT JOIN postulaciones po ON po.proceso_id = p.id`,
    )
    .all() as {
    id: string;
    nomenclatura: string | null;
    entidad: string | null;
    objeto: string | null;
    linea: string | null;
    familia: string | null;
    sector: string | null;
    decision: string;
    valor_referencial: number | null;
    observaciones: string | null;
    revision_pendiente: number;
    cambio_cronograma_en: string | null;
    cerrado_en: string | null;
    etapa: string | null;
    cliente: string | null;
    resultado: string | null;
    cliente_postor: string | null;
    presentacion: string | null;
    buena_pro: string | null;
  }[];

  const elevados = procesosElevados(db);
  const filas: FilaCartera[] = procesos.map((p) => {
    const estado = estadoDe(p.decision, p.cerrado_en);
    const abierta = estado !== 'CERRADA';
    const sinGbo = estado === 'POR_REVISAR' || estado === 'EVALUANDO';
    const pasada = !!p.presentacion && p.presentacion.slice(0, 10) < hoy;
    const elevado = abierta && elevados.has(p.id) ? (elevados.get(p.id) ?? '') : null;
    const falta = faltaResultado({ decision: p.decision, resultado: p.resultado, buenaPro: p.buena_pro, cerradoEn: p.cerrado_en }, hoy);
    // Elevado al OECE: el cronograma queda en suspenso hasta el pronunciamiento, así que una
    // presentación pasada no lo vence ni lo da por presentado.
    const venciendo = abierta && sinGbo && elevado === null ? diasVencida(p.presentacion, hoy) : null;
    const hace = venciendo === 0 ? 'hoy' : venciendo === 1 ? 'ayer' : `hace ${venciendo} días`;
    const aviso = falta
      ? 'Falta el resultado'
      : !abierta
        ? null
        : elevado !== null
          ? `Elevado al OECE${elevado ? ` el ${diaMes(elevado)}` : ''}: espera pronunciamiento`
          : venciendo !== null
            ? `Venció ${hace} sin que GBO la tomara. Pasa sola a Cerradas ${p.presentacion ? `el ${diaMes(sumarDias(p.presentacion.slice(0, 10), GRACIA_DIAS + 1))}` : 'en unos días'}.`
            : sinGbo && pasada
              ? 'Pasó la presentación'
              : p.revision_pendiente
                ? 'Revisar fechas en el SEACE'
                : p.cambio_cronograma_en
                  ? 'El SEACE cambió el cronograma'
                  : null;
    return {
      clave: p.id,
      id: p.id,
      titulo: tituloConvocatoria(p.objeto, 110) ?? p.nomenclatura ?? p.id,
      entidad: p.entidad,
      nomenclatura: p.nomenclatura,
      linea: p.linea,
      familia: p.familia,
      sector: p.sector,
      presentacion: p.presentacion,
      buenaPro: p.buena_pro,
      faltan: p.presentacion && p.presentacion >= hoy ? diasHabiles(hoy, p.presentacion, feriados) : null,
      estado,
      motivo: abierta ? null : motivoCierre(p.decision, p.resultado, p.etapa),
      faltaResultado: falta,
      postor: resumenPostor(db, p.id),
      clientePostor: p.cliente_postor ?? (p.cliente && p.cliente !== 'POR CONFIRMAR' ? p.cliente : null),
      valorReferencial: p.valor_referencial,
      incidencia: aviso ?? (p.observaciones ? p.observaciones.replace(/^Nota del Excel:\s*/i, '') : null),
      incidenciaTono: aviso ? 'AVISO' : p.observaciones ? 'NOTA' : null,
      venciendo,
    };
  });

  const ORDEN: Record<EstadoCartera, number> = { PREPARANDO: 0, EVALUANDO: 1, POR_REVISAR: 2, PRESENTADA: 3, CERRADA: 4 };
  return filas.sort((a, b) => {
    const cerradaA = a.estado === 'CERRADA' ? 1 : 0;
    const cerradaB = b.estado === 'CERRADA' ? 1 : 0;
    if (cerradaA !== cerradaB) return cerradaA - cerradaB;
    // Las que se presentan pronto, arriba; las ya presentadas, de la más reciente a la más antigua.
    const fa = a.presentacion ?? '9999';
    const fb = b.presentacion ?? '9999';
    const futA = fa >= hoy ? 0 : 1;
    const futB = fb >= hoy ? 0 : 1;
    if (futA !== futB) return futA - futB;
    return futA === 0 ? fa.localeCompare(fb) || ORDEN[a.estado] - ORDEN[b.estado] : fb.localeCompare(fa);
  });
}

/**
 * Los procesos que el radar detectó hoy, ayer o en los últimos siete días (día de Lima).
 *
 * El día es el de la primera detección y no el del alta en la cartera: una convocatoria detectada
 * ayer que entró hoy sigue siendo de ayer. Es la misma cuenta del Centro de control (`detectadas`).
 */
export function procesosDetectados(db: DB, hoy: string, cual: 'hoy' | 'ayer' | '7d'): Set<string> {
  const dia = cual === 'hoy' ? hoy : sumarDias(hoy, cual === 'ayer' ? -1 : -6);
  const filas = db
    .prepare(
      `SELECT proceso_id FROM oportunidades WHERE proceso_id IS NOT NULL
       GROUP BY proceso_id HAVING date(MIN(detectada_en), '-5 hours') ${cual === '7d' ? '>=' : '='} ?`,
    )
    .all(dia) as { proceso_id: string }[];
  return new Set(filas.map((f) => f.proceso_id));
}

/** Filtros de la lista: lo que vence antes y lo que más puede generar. */
export interface FiltroCartera {
  /** Presentación desde / hasta (AAAA-MM-DD). */
  desde?: string | null;
  hasta?: string | null;
  /** Valor referencial mínimo y máximo, en soles. */
  min?: number | null;
  max?: number | null;
  orden?: 'fecha' | 'monto';
  /**
   * Con hoy, el orden por fecha pone primero lo que viene (lo más próximo arriba) y después lo
   * pasado (lo más reciente arriba). Sin él, una presentada de julio encabeza la lista abierta.
   */
  hoy?: string;
}

export function filtrarCartera(filas: FilaCartera[], f: FiltroCartera): FilaCartera[] {
  const r = filas.filter((x) => {
    if (f.desde && (!x.presentacion || x.presentacion < f.desde)) return false;
    if (f.hasta && (!x.presentacion || x.presentacion > f.hasta)) return false;
    if (f.min != null && (x.valorReferencial == null || x.valorReferencial < f.min)) return false;
    if (f.max != null && (x.valorReferencial == null || x.valorReferencial > f.max)) return false;
    return true;
  });
  // El orden que se elige es el que se ve, sin reagrupar después: lo que no tiene el dato va al final.
  const porMonto = (a: FilaCartera, b: FilaCartera) => (b.valorReferencial ?? -1) - (a.valorReferencial ?? -1);
  const hoy = f.hoy;
  const porFecha = (a: FilaCartera, b: FilaCartera) => {
    const fa = a.presentacion ?? '9999-99-99';
    const fb = b.presentacion ?? '9999-99-99';
    if (!hoy) return fa.localeCompare(fb);
    const pasadaA = fa < hoy ? 1 : 0;
    const pasadaB = fb < hoy ? 1 : 0;
    return pasadaA - pasadaB || (pasadaA ? fb.localeCompare(fa) : fa.localeCompare(fb));
  };
  if (f.orden === 'monto') return [...r].sort((a, b) => porMonto(a, b) || porFecha(a, b));
  return [...r].sort((a, b) => porFecha(a, b) || porMonto(a, b));
}
