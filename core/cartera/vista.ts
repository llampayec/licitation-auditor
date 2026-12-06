import { condicionVista } from '@/core/postulaciones/engine/radar';
import type { DB } from '@/lib/db';
import { diasHabiles, sumarDias } from '@/core/cartera/engine/deadlines';
import { resumenPostor, type ResumenPostor } from '@/core/repositorio/repo';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { procesosElevados } from '@/core/cartera/acciones_seace';
import { clasificar, diasVencida, type ClaveAccion } from '@/core/cartera/clasificacion';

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

/**
 * Qué le pasa a una convocatoria que no puede esperar, y qué hay que hacer al respecto.
 *
 * Son hechos verificables, no decisiones tomadas por la plataforma: que el SEACE movió el
 * cronograma, que la fecha pasó sin que nadie decidiera, que la buena pro ya salió. Ninguno de
 * ellos implica que haya que postular ni descartar —esa sigue siendo una decisión de personas—;
 * lo único que dicen es que algo quedó sin mirar.
 *
 * Qué le pasa y en qué orden lo decide `clasificar`, en `clasificacion.ts`. Acá solo se le ponen
 * las palabras.
 */
export type { ClaveAccion };

export interface AccionInmediata {
  clave: ClaveAccion;
  /** Lo que pasó, en una frase. */
  que: string;
  /** Qué conviene hacer, sin dar por hecho el desenlace. */
  siguiente: string;
}

/** Las palabras de cada caso. El criterio no vive acá. */
const PALABRAS: Record<ClaveAccion, (f: FilaCartera) => { que: string; siguiente: string }> = {
  PRESENTO: () => ({ que: 'La fecha de presentación pasó', siguiente: 'Diga si la propuesta llegó a entrarse' }),
  VENCIO: (f) => ({
    que:
      f.venciendo === 0
        ? 'La fecha de presentación es hoy y no hay decisión'
        : `La fecha pasó hace ${f.venciendo} ${f.venciendo === 1 ? 'día' : 'días'} y no hay decisión`,
    siguiente: 'Mire la ficha: puede que la hayan movido',
  }),
  RESULTADO: () => ({ que: 'La buena pro ya pasó', siguiente: 'Anote en qué terminó' }),
  CRONOGRAMA: () => ({ que: 'El SEACE movió el cronograma', siguiente: 'Compare las fechas con la ficha y confírmelas' }),
  ELEVADO: () => ({ que: 'Elevada al OECE', siguiente: 'Espere el pronunciamiento' }),
  REVISAR: () => ({ que: 'La ficha no se miró hoy', siguiente: 'Al abrirla, la extensión lee el cronograma y la deja revisada' }),
};

export function accionInmediata(f: FilaCartera, hoy: string): AccionInmediata | null {
  const clave = clasificar(
    {
      estado: f.estado,
      activa: ACTIVOS.has(f.estado),
      presentacion: f.presentacion,
      buenaPro: f.buenaPro,
      cronogramaCambio: f.cronogramaCambio,
      elevado: f.elevado,
      revisadaHoy: f.revisadaHoy,
    },
    hoy,
  );
  return clave ? { clave, ...PALABRAS[clave]!(f) } : null;
}

export interface FilaCartera {
  clave: string;
  tipo: 'PROCESO' | 'OPORTUNIDAD';
  id: string; // PRO-xxxx u OPO-xxxx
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
  /** Si alguien abrió hoy su ficha del SEACE: el cronograma vigente solo vive ahí. */
  revisadaHoy: boolean;
  /**
   * Días desde que venció, mientras siga dentro de la semana de gracia.
   *
   * Una convocatoria que acaba de vencer se queda a la vista por si la fecha está mal —el
   * cronograma se movió y nadie leyó la ficha—. Pasada la semana sale de la lista principal: es
   * archivo, no trabajo.
   */
  venciendo: number | null;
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
      `SELECT p.id, p.nomenclatura, p.entidad, p.objeto, p.linea, p.familia, p.sector, p.decision, p.valor_referencial, p.observaciones, p.ultima_revision_ficha,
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
    familia: string | null;
    sector: string | null;
    ultima_revision_ficha: string | null;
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
    const venciendo = estado === 'VENCIDA' ? diasVencida(p.presentacion, hoy) : null;
    const elevado = elevados.has(p.id) ? (elevados.get(p.id) ?? '') : null;
    const avisoElevado = elevado !== null && ACTIVOS.has(base)
      ? `Elevado al OECE${elevado ? ` el ${elevado.slice(8, 10)}/${elevado.slice(5, 7)}` : ''}: espera pronunciamiento`
      : null;
    const avisoGracia =
      venciendo !== null
        ? `Venció ${venciendo === 0 ? 'hoy' : venciendo === 1 ? 'ayer' : `hace ${venciendo} días`} sin decidirse. Si la fecha está mal, revísela en el SEACE.`
        : null;
    const aviso = avisoElevado ?? avisoGracia ?? (vencida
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
      familia: p.familia,
      sector: p.sector,
      revisadaHoy: p.ultima_revision_ficha !== null && p.ultima_revision_ficha.slice(0, 10) >= hoy,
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
      venciendo,
    };
  });

  const ops = db
    .prepare(
      // Sólo el radar principal abierto (radar.ts), lo mismo que la bandeja: lo de menor monto y lo
      // cerrado sigue guardado y consultable en la bandeja; meterlo acá convertiría la cartera en un
      // volcadero.
      `SELECT id, nomenclatura, entidad, objeto, valor_referencial, presentacion, linea_sugerida, estado, nota,
              categoria, fuente, rol
       FROM oportunidades
        WHERE ${condicionVista('radar', '')} AND proceso_id IS NULL
          AND (presentacion IS NULL OR presentacion >= ?)`,
    )
    .all(hoy) as { id: string; nomenclatura: string | null; entidad: string | null; objeto: string | null; valor_referencial: number | null; presentacion: string | null; linea_sugerida: string | null; estado: string; nota: string | null; categoria: string | null; fuente: string; rol: string | null }[];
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
      // La familia es lo que separa el negocio de GBO de lo que no lo es. Sale del rol guardado por
      // el clasificador único (una supervisión mal categorizada como obra sigue siendo consultoría);
      // la categoría OCDS queda de respaldo para filas de antes de la clasificación.
      familia: o.fuente === 'OXI' ? 'OXI' : o.rol === 'EJECUCION' ? 'OBRA' : o.rol === 'CONSULTORIA' ? 'CONSULTORIA'
        : o.categoria === 'works' ? 'OBRA' : o.categoria === 'services' ? 'CONSULTORIA' : null,
      sector: null, // lo detectado trae `linea` sugerida por las palabras del objeto; el sector se fija al entrar a la cartera
      revisadaHoy: false,
      presentacion: o.presentacion,
      buenaPro: null,
      faltan: o.presentacion && o.presentacion >= hoy ? diasHabiles(hoy, o.presentacion, feriados) : null,
      estado: 'POR_REVISAR', // la consulta sólo trae las que aún no tienen proceso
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
      venciendo: null,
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
  // El orden que se elige es el que se ve, sin reagrupar después: lo que no tiene el dato va al final.
  const porMonto = (a: FilaCartera, b: FilaCartera) => (b.valorReferencial ?? -1) - (a.valorReferencial ?? -1);
  const porFecha = (a: FilaCartera, b: FilaCartera) => (a.presentacion ?? '9999-99-99').localeCompare(b.presentacion ?? '9999-99-99');
  if (f.orden === 'monto') return [...r].sort((a, b) => porMonto(a, b) || porFecha(a, b));
  return [...r].sort((a, b) => porFecha(a, b) || porMonto(a, b));
}
