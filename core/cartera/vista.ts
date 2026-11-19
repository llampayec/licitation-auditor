import type { DB } from '@/lib/db';
import { diasHabiles } from '@/core/cartera/engine/deadlines';
import { resumenPostor, type ResumenPostor } from '@/core/repositorio/repo';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { procesosElevados } from '@/core/cartera/acciones_seace';

/**
 * La cartera de convocatorias en una sola tabla: lo que el Excel de Mónica reunía en una hoja,
 * con las cuentas hechas (piso del 90 %, experiencia exigida, si los postores alcanzan).
 */

export const ESTADOS = ['POR_REVISAR', 'EVALUANDO', 'PREPARANDO', 'PRESENTADA', 'GANADA', 'NO_GANADA', 'VENCIDA', 'DESCARTADA'] as const;
export type EstadoCartera = (typeof ESTADOS)[number];

export const NOMBRE_ESTADO: Record<EstadoCartera, string> = {
  POR_REVISAR: 'Por revisar',
  EVALUANDO: 'Evaluando',
  PREPARANDO: 'Preparando',
  PRESENTADA: 'Presentada',
  GANADA: 'Ganada',
  NO_GANADA: 'No ganada',
  VENCIDA: 'Plazo vencido',
  DESCARTADA: 'Descartada',
};

export const ACTIVOS: ReadonlySet<EstadoCartera> = new Set(['POR_REVISAR', 'EVALUANDO', 'PREPARANDO', 'PRESENTADA']);

export interface FilaCartera {
  clave: string;
  tipo: 'PROCESO' | 'OPORTUNIDAD';
  id: string; // PRO-xxxx u OPO-xxxx
  titulo: string;
  entidad: string | null;
  nomenclatura: string | null;
  linea: string | null;
  presentacion: string | null;
  buenaPro: string | null;
  faltan: number | null;
  estado: EstadoCartera;
  postor: ResumenPostor | null;
  clientePostor: string | null;
  valorReferencial: number | null;
  incidencia: string | null;
  incidenciaTono: 'AVISO' | 'NOTA' | null;
  conPostulacion: boolean;
  /** Fecha de la elevación al OECE, si está elevado y sin pronunciamiento. */
  elevado: string | null;
  /** Cuándo el SEACE movió el cronograma, mientras nadie confirme las fechas nuevas. */
  cronogramaCambio: string | null;
}

function estadoDe(decision: string, situacion: string | null, resultado: string | null): EstadoCartera {
  if (situacion === 'GANADA' || resultado === 'GANO') return 'GANADA';
  if (situacion === 'NO_GANADA' || (resultado && resultado !== 'GANO')) return 'NO_GANADA';
  if (situacion === 'PRESENTADA' || decision === 'PRESENTADO') return 'PRESENTADA';
  if (situacion === 'NO_POSTULADA' || situacion === 'CERRADA' || decision === 'DESCARTADO') return 'DESCARTADA';
  if (situacion === 'EN_PREPARACION' || decision === 'PARTICIPAR') return 'PREPARANDO';
  if (decision === 'EVALUANDO' || situacion === 'EVALUANDO') return 'EVALUANDO';
  return 'POR_REVISAR';
}

export function filasCartera(db: DB, hoy: string, feriados: ReadonlySet<string>): FilaCartera[] {
  const procesos = db
    .prepare(
      `SELECT p.id, p.nomenclatura, p.entidad, p.objeto, p.linea, p.decision, p.valor_referencial, p.observaciones,
              p.revision_pendiente, p.motivo_revision, p.cambio_cronograma_en, p.cerrado_en, p.etapa,
              po.situacion, po.resultado, po.cliente_postor, p.cliente,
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
    decision: string;
    valor_referencial: number | null;
    observaciones: string | null;
    revision_pendiente: number;
    motivo_revision: string | null;
    cambio_cronograma_en: string | null;
    cerrado_en: string | null;
    etapa: string | null;
    situacion: string | null;
    resultado: string | null;
    cliente_postor: string | null;
    cliente: string | null;
    presentacion: string | null;
    buena_pro: string | null;
  }[];

  const elevados = procesosElevados(db);
  const filas: FilaCartera[] = procesos.map((p) => {
    const base = estadoDe(p.decision, p.situacion, p.resultado);
    // Sin decisión y con la presentación ya pasada: la convocatoria se fue sin postular.
    // Elevado al OECE: el cronograma queda en suspenso hasta el pronunciamiento, así que una presentación pasada no lo vence.
    const enSuspenso = elevados.has(p.id);
    const estado: EstadoCartera = !enSuspenso && (base === 'EVALUANDO' || base === 'POR_REVISAR') && !!p.presentacion && p.presentacion < hoy ? 'VENCIDA' : base;
    // Sin ventana de días: una fecha que se movió queda marcada hasta que alguien confirme las
    // nuevas contra el SEACE. Que hayan pasado dos semanas no la vuelve menos cierta.
    const cronogramaCambio = ACTIVOS.has(base) ? p.cambio_cronograma_en : null;
    const cambio = cronogramaCambio ? 'El SEACE cambió el cronograma' : null;
    const vencida = !enSuspenso && (estado === 'PREPARANDO' || estado === 'EVALUANDO' || estado === 'POR_REVISAR') && !!p.presentacion && p.presentacion < hoy;
    const elevado = elevados.has(p.id) ? (elevados.get(p.id) ?? '') : null;
    const avisoElevado = elevado !== null && ACTIVOS.has(base)
      ? `Elevado al OECE${elevado ? ` el ${elevado.slice(8, 10)}/${elevado.slice(5, 7)}` : ''}: espera pronunciamiento`
      : null;
    const aviso = avisoElevado ?? (vencida
      ? estado === 'PREPARANDO'
        ? 'Pasó la presentación: confirmar si se presentó'
        : 'Pasó la presentación sin decidir'
      : ACTIVOS.has(estado)
        ? p.revision_pendiente
          ? 'Revisar fechas en el SEACE'
          : cambio
        : null);
    return {
      clave: p.id,
      tipo: 'PROCESO',
      id: p.id,
      titulo: tituloConvocatoria(p.objeto, 110) ?? p.nomenclatura ?? p.id,
      entidad: p.entidad,
      nomenclatura: p.nomenclatura,
      linea: p.linea,
      presentacion: p.presentacion,
      buenaPro: p.buena_pro,
      faltan: p.presentacion && p.presentacion >= hoy ? diasHabiles(hoy, p.presentacion, feriados) : null,
      estado,
      postor: resumenPostor(db, p.id),
      clientePostor: p.cliente_postor ?? (p.cliente && p.cliente !== 'POR CONFIRMAR' ? p.cliente : null),
      valorReferencial: p.valor_referencial,
      incidencia: aviso ?? (p.observaciones ? p.observaciones.replace(/^Nota del Excel:\s*/i, '') : null),
      incidenciaTono: aviso ? 'AVISO' : p.observaciones ? 'NOTA' : null,
      conPostulacion: p.situacion !== null,
      elevado,
      cronogramaCambio,
    };
  });

  const ops = db
    .prepare(
      `SELECT id, nomenclatura, entidad, objeto, valor_referencial, presentacion, linea_sugerida, estado, nota
       FROM oportunidades WHERE estado IN ('NUEVA', 'EVALUANDO') AND proceso_id IS NULL AND (presentacion IS NULL OR presentacion >= ?)`,
    )
    .all(hoy) as { id: string; nomenclatura: string | null; entidad: string | null; objeto: string | null; valor_referencial: number | null; presentacion: string | null; linea_sugerida: string | null; estado: string; nota: string | null }[];
  for (const o of ops) {
    const vr = o.valor_referencial && o.valor_referencial > 0 ? o.valor_referencial : null;
    filas.push({
      clave: o.id,
      tipo: 'OPORTUNIDAD',
      id: o.id,
      titulo: tituloConvocatoria(o.objeto, 110) ?? o.nomenclatura ?? o.id,
      entidad: o.entidad,
      nomenclatura: o.nomenclatura,
      linea: o.linea_sugerida,
      presentacion: o.presentacion,
      buenaPro: null,
      faltan: o.presentacion && o.presentacion >= hoy ? diasHabiles(hoy, o.presentacion, feriados) : null,
      estado: o.estado === 'EVALUANDO' ? 'EVALUANDO' : 'POR_REVISAR',
      postor: vr
        ? { valorReferencial: vr, moneda: 'PEN', piso: Math.round(vr * 90) / 100, exigida: vr, exigidaPorDefecto: true, candidatos: [], suma: 0, alcanza: false, falta: vr, cliente: null, sugerida: null }
        : null,
      clientePostor: null,
      valorReferencial: vr,
      incidencia: o.nota ?? 'Nueva desde el SEACE: decidir si se postula',
      incidenciaTono: 'NOTA',
      conPostulacion: false,
      elevado: null,
      cronogramaCambio: null,
    });
  }

  const ORDEN: Record<EstadoCartera, number> = { PREPARANDO: 0, EVALUANDO: 1, POR_REVISAR: 2, PRESENTADA: 3, GANADA: 4, NO_GANADA: 5, VENCIDA: 6, DESCARTADA: 7 };
  return filas.sort((a, b) => {
    const activoA = ACTIVOS.has(a.estado) ? 0 : 1;
    const activoB = ACTIVOS.has(b.estado) ? 0 : 1;
    if (activoA !== activoB) return activoA - activoB;
    // Las que se presentan pronto, arriba; las ya presentadas, de la más reciente a la más antigua.
    const fa = a.presentacion ?? '9999';
    const fb = b.presentacion ?? '9999';
    const futA = fa >= hoy ? 0 : 1;
    const futB = fb >= hoy ? 0 : 1;
    if (futA !== futB) return futA - futB;
    return futA === 0 ? fa.localeCompare(fb) || ORDEN[a.estado] - ORDEN[b.estado] : fb.localeCompare(fa);
  });
}

/** Criterios para postular: lo que vence antes y lo que más puede generar. */
export interface FiltroCartera {
  /** Presentación desde / hasta (AAAA-MM-DD). */
  desde?: string | null;
  hasta?: string | null;
  /** Valor referencial mínimo y máximo, en soles. */
  min?: number | null;
  max?: number | null;
  orden?: 'fecha' | 'monto';
}

export function filtrarCartera(filas: FilaCartera[], f: FiltroCartera): FilaCartera[] {
  const r = filas.filter((x) => {
    if (f.desde && (!x.presentacion || x.presentacion < f.desde)) return false;
    if (f.hasta && (!x.presentacion || x.presentacion > f.hasta)) return false;
    if (f.min != null && (x.valorReferencial == null || x.valorReferencial < f.min)) return false;
    if (f.max != null && (x.valorReferencial == null || x.valorReferencial > f.max)) return false;
    return true;
  });
  if (f.orden === 'monto') return [...r].sort((a, b) => (b.valorReferencial ?? -1) - (a.valorReferencial ?? -1));
  return r;
}
