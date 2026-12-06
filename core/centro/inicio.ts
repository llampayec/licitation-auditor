import type { DB } from '@/lib/db';
import { diasHabiles } from '@/core/cartera/engine/deadlines';
import { procesosElevados } from '@/core/cartera/acciones_seace';
import { GRACIA_DIAS } from '@/core/cartera/clasificacion';
import { colaDeFichas, type FichaPorLeer } from '@/core/postulaciones/engine/colaFichas';
import { condicionVista } from '@/core/postulaciones/engine/radar';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { dineroPostulado, grupoDe, type GrupoDinero } from './dinero';
import { enPalabras, type TonoNovedad } from './novedades';
import { tablero, type ClaveGrupo, type FilaTablero } from './tablero';

/**
 * El Centro de control, concebido de nuevo el 2026-12-06 (pedido y aprobado por Willy).
 *
 * La pantalla anterior era la superposición de tres versiones —el plan contrarreloj del 17/11, «lo
 * que cambió» del 19/11 y la «sala» del 26/11— y no respondía lo que importa. Ésta responde tres
 * preguntas y nada más, en este orden:
 *
 *   1. QUÉ VENCE PRONTO   las fechas de los próximos 14 días, una lista por fecha.
 *   2. QUÉ HAY QUE HACER  los pendientes, cada grupo con un solo verbo.
 *   3. QUÉ CAMBIÓ         lo que pasó desde que esta persona miró, sin el ruido.
 *
 * Tres reglas: cada lista tiene tope y dice cuántas quedaron fuera (nunca 2 000 tarjetas); lo que
 * no se sabe se dice con su cuenta en vez de omitirse (las activas sin fecha, las presentadas sin
 * buena pro); y «qué hay que hacer» sale de un solo motor, el veredicto de `faltantes.ts`.
 */

const sumarDias = (f: string, n: number): string => {
  const d = new Date(`${f}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
const ES_FECHA = /^\d{4}-\d{2}-\d{2}/;
/** '2026-11-25 10:30:00' → '25/11'. */
const corta = (f: string | null) => (f && ES_FECHA.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : 'fecha sin dato');

/** Abierta y sin resolver: lo que todavía puede pedir algo. */
const ABIERTA = `p.cerrado_en IS NULL AND COALESCE(p.decision, '') <> 'DESCARTADO'
  AND COALESCE(po.situacion, '') NOT IN ('GANADA', 'NO_GANADA', 'NO_POSTULADA', 'CERRADA')`;

// ---------------------------------------------------------------------------------------------
// 1 · Qué vence pronto
// ---------------------------------------------------------------------------------------------

export type TipoVence = 'PRESENTACION' | 'BUENA_PRO' | 'INTEGRACION' | 'CONSULTAS';
export type Tramo = 'HOY' | 'SEMANA' | 'PROXIMA';

export interface Vence {
  clave: string;
  tipo: TipoVence;
  fecha: string;
  hora: string | null;
  /** Días calendario desde hoy. La urgencia del prompt se mide así: 72 horas, 4 a 7 días. */
  dias: number;
  habiles: number;
  tramo: Tramo;
  titulo: string;
  nomenclatura: string | null;
  entidad: string | null;
  monto: number | null;
  moneda: string | null;
  /** Propuesta que GBO decidió presentar o ya presentó. Lo demás es una fecha para decidir. */
  nuestra: boolean;
  /** La fecha salió de la ficha del SEACE o de los datos abiertos; si no, viene del Excel y está por confirmar. */
  confirmada: boolean;
  /** Dónde se abre: una convocatoria de la cartera o una oportunidad del radar. */
  href: string;
  origen: 'CARTERA' | 'RADAR';
}

export interface VencePronto {
  filas: Vence[];
  /** Activas sin fecha de presentación: no pueden aparecer en la lista, así que se cuentan. */
  sinPresentacion: number;
  /** Presentadas sin fecha de buena pro: nadie sabrá cuándo mirar el resultado. */
  sinBuenaPro: number;
  /** Fichas del radar sin leer: de ésas no se sabe cuándo presentan. */
  radarSinFecha: number;
  /** Obras por Impuestos del radar sin fecha: no tienen ficha en el SEACE que la dé. */
  oxiSinFecha: number;
}

const tramoDe = (dias: number): Tramo => (dias <= 0 ? 'HOY' : dias <= 7 ? 'SEMANA' : 'PROXIMA');

export function vencePronto(db: DB, hoy: string, feriados: ReadonlySet<string>, dias = 14): VencePronto {
  const hasta = sumarDias(hoy, dias);
  const hitos = db
    .prepare(
      `SELECT h.tipo, substr(h.fecha, 1, 10) fecha, h.hora, h.fuente, h.estado_dato,
              p.id, p.nomenclatura, p.objeto, p.entidad, p.valor_referencial, p.moneda, p.decision, po.situacion
       FROM hitos h
         JOIN procesos p ON p.id = h.proceso_id
         LEFT JOIN postulaciones po ON po.proceso_id = p.id
       WHERE h.tipo IN ('PRESENTACION', 'BUENA_PRO', 'INTEGRACION', 'CONSULTAS')
         AND substr(h.fecha, 1, 10) BETWEEN ? AND ? AND ${ABIERTA}`,
    )
    .all(hoy, hasta) as {
    tipo: TipoVence; fecha: string; hora: string | null; fuente: string; estado_dato: string;
    id: string; nomenclatura: string | null; objeto: string | null; entidad: string | null;
    valor_referencial: number | null; moneda: string | null; decision: string | null; situacion: string | null;
  }[];

  const filas: Vence[] = [];
  for (const h of hitos) {
    if (!ES_FECHA.test(h.fecha)) continue;
    const presentada = h.situacion === 'PRESENTADA' || h.decision === 'PRESENTADO';
    const nuestra = presentada || h.decision === 'PARTICIPAR' || h.situacion === 'EN_PREPARACION';
    // Cada fecha importa a quien le toca: la presentación a todo lo que sigue abierto; la buena pro
    // sólo si se presentó; consultas e integración sólo a lo que se está preparando.
    if (h.tipo === 'PRESENTACION' && presentada) continue;
    if (h.tipo === 'BUENA_PRO' && !presentada) continue;
    if ((h.tipo === 'INTEGRACION' || h.tipo === 'CONSULTAS') && (!nuestra || presentada)) continue;
    const d = diasEntre(hoy, h.fecha);
    filas.push({
      clave: `${h.id}-${h.tipo}`,
      tipo: h.tipo,
      fecha: h.fecha,
      hora: h.hora,
      dias: d,
      habiles: diasHabiles(hoy, h.fecha, feriados),
      tramo: tramoDe(d),
      titulo: tituloConvocatoria(h.objeto, 100) ?? h.nomenclatura ?? h.id,
      nomenclatura: h.nomenclatura,
      entidad: h.entidad,
      monto: h.valor_referencial && h.valor_referencial > 0 ? h.valor_referencial : null,
      moneda: h.moneda,
      nuestra,
      confirmada: h.fuente === 'FICHA_SEACE' || h.fuente === 'SEACE' || h.estado_dato === 'CONFIRMADO',
      href: `/convocatorias/${h.id}`,
      origen: 'CARTERA',
    });
  }

  // El radar entra sólo con presentaciones leídas de la ficha: es la única fecha de presentación
  // que existe para lo detectado.
  const radar = db
    .prepare(
      `SELECT o.id, o.nomenclatura, o.objeto, o.entidad, o.valor_referencial, o.moneda, o.presentacion, o.presentacion_hora
       FROM oportunidades o
       WHERE ${condicionVista('radar')} AND o.proceso_id IS NULL AND o.presentacion BETWEEN ? AND ?`,
    )
    .all(hoy, hasta) as { id: string; nomenclatura: string | null; objeto: string | null; entidad: string | null; valor_referencial: number | null; moneda: string | null; presentacion: string; presentacion_hora: string | null }[];
  for (const o of radar) {
    const d = diasEntre(hoy, o.presentacion);
    filas.push({
      clave: `${o.id}-PRESENTACION`,
      tipo: 'PRESENTACION',
      fecha: o.presentacion,
      hora: o.presentacion_hora,
      dias: d,
      habiles: diasHabiles(hoy, o.presentacion, feriados),
      tramo: tramoDe(d),
      titulo: tituloConvocatoria(o.objeto, 100) ?? o.nomenclatura ?? o.id,
      nomenclatura: o.nomenclatura,
      entidad: o.entidad,
      monto: o.valor_referencial && o.valor_referencial > 0 ? o.valor_referencial : null,
      moneda: o.moneda,
      nuestra: false,
      confirmada: true,
      href: `/oportunidades?id=${o.id}`,
      origen: 'RADAR',
    });
  }

  // Por fecha; el mismo día, primero lo nuestro y después el monto mayor.
  const PESO: Record<TipoVence, number> = { PRESENTACION: 0, BUENA_PRO: 1, INTEGRACION: 2, CONSULTAS: 3 };
  filas.sort(
    (a, b) => a.fecha.localeCompare(b.fecha) || Number(b.nuestra) - Number(a.nuestra) || PESO[a.tipo] - PESO[b.tipo] || (b.monto ?? 0) - (a.monto ?? 0),
  );

  const n = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
  return {
    filas,
    sinPresentacion: n(
      `SELECT COUNT(*) n FROM procesos p LEFT JOIN postulaciones po ON po.proceso_id = p.id
       WHERE ${ABIERTA} AND COALESCE(po.situacion, '') <> 'PRESENTADA' AND COALESCE(p.decision, '') <> 'PRESENTADO'
         AND NOT EXISTS (SELECT 1 FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION' AND h.fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*')`,
    ),
    sinBuenaPro: n(
      `SELECT COUNT(*) n FROM postulaciones po JOIN procesos p ON p.id = po.proceso_id
       WHERE po.situacion = 'PRESENTADA' AND po.resultado IS NULL AND p.cerrado_en IS NULL
         AND NOT EXISTS (SELECT 1 FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'BUENA_PRO' AND h.fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*')`,
    ),
    radarSinFecha: n(`SELECT COUNT(*) n FROM oportunidades o WHERE ${condicionVista('radar', 'o', { soloSeace: true })} AND o.presentacion IS NULL`),
    oxiSinFecha: n(`SELECT COUNT(*) n FROM oportunidades o WHERE ${condicionVista('radar')} AND COALESCE(o.fuente, 'SEACE') <> 'SEACE' AND o.presentacion IS NULL`),
  };
}

// ---------------------------------------------------------------------------------------------
// 2 · Qué hay que hacer
// ---------------------------------------------------------------------------------------------

export type ClavePendiente = 'CONFIRMAR' | 'ANOTAR' | 'VERIFICAR' | 'PREPARACION' | 'DECIDIR' | 'FICHAS';

export interface FilaPendiente {
  clave: string;
  titulo: string;
  nomenclatura: string | null;
  /** La fecha que ordena el grupo: presentación o buena pro. */
  fecha: string | null;
  monto: number | null;
  moneda: string | null;
  /** Lo que le falta, en pocas palabras (sólo en preparación). */
  detalle: string | null;
  href: string;
  /** Si el pendiente se resuelve abriendo la ficha del SEACE, la nomenclatura para el enlace. */
  seace: boolean;
}

export interface Pendiente {
  clave: ClavePendiente;
  nombre: string;
  verbo: string;
  tono: 'ROJO' | 'AMBAR' | 'AZUL' | 'NEUTRO';
  total: number;
  filas: FilaPendiente[];
  /** Adónde lleva «ver todas». */
  href: string;
  /** Una aclaración bajo el título, si hace falta. */
  nota: string | null;
}

export interface HayQueHacer {
  grupos: Pendiente[];
  /** Elevadas al OECE sin pronunciamiento: el plazo está en suspenso. No piden nada, pero tampoco vencieron. */
  enSuspenso: FilaPendiente[];
  /** Vencieron hace más de una semana sin que nadie decidiera: ya no piden nada, pero se cuentan. */
  vencidasViejas: number;
}

const TOPE = 5;

const deTablero = (f: FilaTablero, conDetalle: boolean): FilaPendiente => ({
  clave: f.proceso,
  titulo: f.titulo,
  nomenclatura: f.nomenclatura,
  fecha: f.presentacion,
  monto: f.valorReferencial && f.valorReferencial > 0 ? f.valorReferencial : null,
  moneda: f.moneda,
  detalle: conDetalle
    ? [
        f.avance ? `${f.avance.hechas} de ${f.avance.total} tareas` : null,
        ...f.veredicto.faltantes.filter((x) => x.clave !== 'EXPEDIENTE').slice(0, 3).map((x) => x.token),
      ].filter(Boolean).join(' · ') || null
    : null,
  href: `/convocatorias/${f.proceso}`,
  seace: false,
});

const deFicha = (f: FichaPorLeer): FilaPendiente => ({
  clave: f.id,
  titulo: tituloConvocatoria(f.objeto, 100) ?? f.nomenclatura ?? f.id,
  nomenclatura: f.nomenclatura,
  fecha: f.presentacion,
  monto: f.valor_referencial && f.valor_referencial > 0 ? f.valor_referencial : null,
  moneda: f.moneda,
  detalle: null,
  href: `/oportunidades?id=${f.id}`,
  seace: true,
});

export function hayQueHacer(db: DB, hoy: string, feriados: ReadonlySet<string>): HayQueHacer {
  const t = tablero(db, hoy, feriados);
  const grupo = (c: ClaveGrupo) => t.grupos.find((g) => g.clave === c)?.filas ?? [];

  // Presentadas con la buena pro ya pasada y sin resultado: la más vieja primero.
  const anotar = db
    .prepare(
      `SELECT p.id, p.objeto, p.nomenclatura, p.valor_referencial, p.moneda,
              (SELECT substr(fecha, 1, 10) FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'BUENA_PRO') buena_pro
       FROM postulaciones po JOIN procesos p ON p.id = po.proceso_id
       WHERE po.situacion = 'PRESENTADA' AND po.resultado IS NULL`,
    )
    .all() as { id: string; objeto: string | null; nomenclatura: string | null; valor_referencial: number | null; moneda: string | null; buena_pro: string | null }[];
  const porAnotar = anotar.filter((a) => a.buena_pro && ES_FECHA.test(a.buena_pro) && a.buena_pro < hoy).sort((a, b) => a.buena_pro!.localeCompare(b.buena_pro!));

  // Decidir: primero el monto mayor, como el radar (decisión de Willy, 6/12).
  const decidir = [...grupo('DECIDIR')].sort((a, b) => (b.valorReferencial ?? 0) - (a.valorReferencial ?? 0));
  const cola = colaDeFichas(db, hoy).hoy;

  const armar = (clave: ClavePendiente, nombre: string, verbo: string, tono: Pendiente['tono'], filas: FilaPendiente[], href: string, nota: string | null = null): Pendiente => ({
    clave, nombre, verbo, tono, total: filas.length, filas: filas.slice(0, TOPE), href, nota,
  });

  const grupos = [
    armar('CONFIRMAR', 'Presentación sin confirmar', 'Decir si se presentó', 'ROJO', grupo('CONFIRMAR').map((f) => deTablero(f, false)), '/convocatorias?v=acciones&a=PRESENTO',
      'La fecha pasó y nadie dijo si la propuesta se envió.'),
    armar('ANOTAR', 'Sin resultado anotado', 'Anotar el resultado', 'AMBAR',
      porAnotar.map((a) => ({
        clave: a.id, titulo: tituloConvocatoria(a.objeto, 100) ?? a.nomenclatura ?? a.id, nomenclatura: a.nomenclatura, fecha: a.buena_pro,
        monto: a.valor_referencial && a.valor_referencial > 0 ? a.valor_referencial : null, moneda: a.moneda, detalle: null, href: `/convocatorias/${a.id}`, seace: true,
      })),
      '/convocatorias?v=acciones&a=RESULTADO', 'La buena pro ya pasó. Al abrir la ficha del SEACE, la extensión lee el resultado.'),
    armar('VERIFICAR', 'Vencieron sin decisión', 'Revisar en el SEACE', 'AMBAR', grupo('VERIFICAR').map((f) => ({ ...deTablero(f, false), seace: true })), '/convocatorias?v=acciones&a=VENCIO',
      'Vencieron esta semana. Si la fecha se movió, la ficha lo corrige.'),
    armar('PREPARACION', 'En preparación', 'Completar lo que falta', 'NEUTRO', grupo('PREPARACION').map((f) => deTablero(f, true)), '/convocatorias?v=todas&e=preparando'),
    armar('DECIDIR', 'Sin decidir', 'Decidir si se postula', 'AZUL', decidir.map((f) => deTablero(f, false)), '/fila/decidir', 'De la cartera, con la presentación por delante. Primero el monto mayor.'),
    armar('FICHAS', 'Fichas del radar por leer', 'Leer la ficha', 'AZUL', cola.map(deFicha), '/oportunidades/fichas',
      'Del radar principal no se sabe cuándo presentan hasta abrir la ficha. Consultoría primero, y el monto mayor.'),
  ].filter((g) => g.total > 0);

  const limite = sumarDias(hoy, -GRACIA_DIAS);
  // Una elevada al OECE no venció: su plazo está detenido hasta el pronunciamiento. El veredicto la
  // deja sin faltantes y por eso no entra en ningún grupo; se cuenta aparte para no callarla.
  const elevadasMapa = procesosElevados(db);
  const elevadas = [...elevadasMapa.keys()];
  const marcas = elevadas.map(() => '?').join(', ') || 'NULL';
  const noElevadas = elevadas.length ? `AND p.id NOT IN (${elevadas.map((e) => `'${e.replace(/'/g, "''")}'`).join(', ')})` : '';
  const vencidasViejas = (
    db
      .prepare(
        `SELECT COUNT(*) n FROM procesos p LEFT JOIN postulaciones po ON po.proceso_id = p.id
         WHERE ${ABIERTA} AND COALESCE(p.decision, '') NOT IN ('PARTICIPAR', 'PRESENTADO')
           AND COALESCE(po.situacion, '') <> 'PRESENTADA'
           AND (SELECT substr(fecha, 1, 10) FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') < ?
           ${noElevadas}`,
      )
      .get(limite) as { n: number }
  ).n;
  const enSuspenso = (
    db
      .prepare(
        `SELECT p.id, p.objeto, p.nomenclatura, p.valor_referencial, p.moneda,
                (SELECT substr(fecha, 1, 10) FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') presentacion
         FROM procesos p LEFT JOIN postulaciones po ON po.proceso_id = p.id
         WHERE ${ABIERTA} AND COALESCE(po.situacion, '') <> 'PRESENTADA' AND p.id IN (${marcas})
         ORDER BY COALESCE(p.valor_referencial, 0) DESC, p.id`,
      )
      .all(...elevadas) as { id: string; objeto: string | null; nomenclatura: string | null; valor_referencial: number | null; moneda: string | null; presentacion: string | null }[]
  ).map((e): FilaPendiente => ({
    clave: e.id, titulo: tituloConvocatoria(e.objeto, 100) ?? e.nomenclatura ?? e.id, nomenclatura: e.nomenclatura,
    fecha: e.presentacion && ES_FECHA.test(e.presentacion) ? e.presentacion : null,
    monto: e.valor_referencial && e.valor_referencial > 0 ? e.valor_referencial : null, moneda: e.moneda,
    detalle: `Elevada el ${corta(elevadasMapa.get(e.id) ?? null)}`, href: `/convocatorias/${e.id}`, seace: true,
  }));

  return { grupos, vencidasViejas, enSuspenso };
}

// ---------------------------------------------------------------------------------------------
// 3 · Qué cambió
// ---------------------------------------------------------------------------------------------

export interface LineaCambio {
  texto: string;
  tono: TonoNovedad;
  cuando: string;
}

export interface CambioConvocatoria {
  proceso: string;
  nomenclatura: string | null;
  titulo: string;
  lineas: LineaCambio[];
  /** Cambios que no entraron en las líneas visibles. */
  mas: number;
  /** Acciones del SEACE anteriores a la última, que la ficha trajo juntas. Se cuentan aparte para no mezclarlas con fechas. */
  accionesAnteriores: number;
  ultima: string;
}

export interface Cambio {
  desde: string;
  convocatorias: CambioConvocatoria[];
  /** Convocatorias con cambios que no entraron en la lista. */
  masConvocatorias: number;
  /** Lo nuevo del radar principal desde la marca: cuántas entraron y cuántas cerraron. */
  radarNuevas: { total: number; filas: { id: string; titulo: string; nomenclatura: string | null; monto: number | null; moneda: string | null }[] };
  radarCerradas: number;
  /** Fechas que sólo cambiaron porque se volvió a importar el Excel de GBO: las escribió GBO, así que se cuentan y no se listan. */
  desdeExcel: number;
  /** Convocatorias con alguna fecha movida, contadas sobre todas y no sólo las que se listan. */
  conFechas: number;
}

interface FilaHistorial {
  id: number;
  proceso_id: string;
  campo: string | null;
  valor_anterior: string | null;
  valor_nuevo: string | null;
  tipo: string;
  fecha: string;
  autor: string;
  nomenclatura: string | null;
  objeto: string | null;
}

/**
 * ¿Es un cambio real, de los que harían que alguien cambie lo que iba a hacer?
 *
 * El historial guarda todo y casi todo es ruido para esta pregunta. El 6/12, de 167 «fechas
 * movidas» en dos semanas, 49 eran la migración del Excel, 53 una reversión y 53 diferencias de
 * los datos abiertos que avisan pero no mueven nada. Lo que queda: lo que la ficha del SEACE o los
 * datos abiertos cambiaron de verdad, las acciones que publicó la entidad, y lo que decidió otra
 * persona. Lo que hizo uno mismo no es novedad.
 */
export function esCambioReal(h: Pick<FilaHistorial, 'tipo' | 'autor' | 'campo'>, usuario: string): boolean {
  const campo = h.campo ?? '';
  if (h.tipo === 'MIGRACION' || h.tipo === 'ALTA' || h.tipo === 'CONFIGURACION') return false;
  if (h.autor === 'reversion' || h.autor.startsWith('correccion-')) return false;
  const delSistema = h.autor === 'sistema';
  if (campo.startsWith('hito.')) {
    // DIFERENCIA del sistema: los datos abiertos dicen otra cosa y no pisan; es un aviso en la ficha.
    // DIFERENCIA de una persona: la extensión leyó la ficha con su clave y la fecha cambió.
    if (h.tipo === 'DIFERENCIA') return !delSistema;
    if (h.tipo === 'CAMBIO') return true;
    // Las fechas que el sistema mueve de verdad llegan como CAMBIO; sus EDICION fueron limpieza de pruebas.
    return h.tipo === 'EDICION' && h.autor !== usuario && !delSistema;
  }
  if (campo === 'accion_seace') return true;
  if (campo === 'decision' || campo === 'postor') return h.autor !== usuario && !delSistema;
  if (h.tipo === 'RECONVOCATORIA' || h.tipo === 'REACTIVACION') return true;
  // El reinicio lo anota quien leyó la ficha. Los del sistema fueron limpieza de pruebas.
  if (campo === 'reinicio') return !delSistema;
  if (campo === 'valor_referencial') return h.tipo === 'CAMBIO';
  return false;
}

const MONTO = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 });
const SOLO_FECHA = (f: string | null) => (f && ES_FECHA.test(f) ? f.slice(0, 10) : null);
/** La marca se guarda en UTC; las fechas del SEACE y de la corrida diaria son días de Lima. */
const diaLima = (iso: string) => new Date(Date.parse(iso) - 5 * 3600_000).toISOString().slice(0, 10);

export function queCambio(db: DB, usuario: string, desde: string, opciones: { convocatorias?: number; porConvocatoria?: number } = {}): Cambio {
  const { convocatorias = 8, porConvocatoria = 3 } = opciones;
  const filas = db
    .prepare(
      `SELECT h.id, h.proceso_id, h.campo, h.valor_anterior, h.valor_nuevo, h.tipo, h.fecha, h.autor, p.nomenclatura, p.objeto, p.valor_referencial vigente
       FROM historial h JOIN procesos p ON p.id = h.proceso_id
       WHERE h.fecha > ? AND p.cerrado_en IS NULL
         AND (h.campo LIKE 'hito.%' OR h.campo IN ('accion_seace', 'decision', 'postor', 'reinicio', 'valor_referencial')
              OR h.tipo IN ('RECONVOCATORIA', 'REACTIVACION'))
       ORDER BY h.id DESC LIMIT 2000`,
    )
    .all(desde) as (FilaHistorial & { vigente: number | null })[];

  // Una acción del SEACE que ya estaba anotada antes de la marca no es novedad aunque la ficha la
  // vuelva a traer. Una que el sistema ve por primera vez sí lo es, tenga la fecha que tenga.
  const yaAnotadas = new Set(
    (db.prepare(`SELECT proceso_id || '|' || valor_nuevo k FROM historial WHERE campo = 'accion_seace' AND fecha <= ?`).all(desde) as { k: string }[]).map((x) => x.k),
  );
  const hitoVigente = db.prepare(`SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = ? ORDER BY id DESC LIMIT 1`);

  type Linea = LineaCambio & { orden: number };
  const porProceso = new Map<string, CambioConvocatoria & { todas: Linea[] }>();
  const vistos = new Set<string>();
  const conAccion = new Set<string>();
  /**
   * Fechas y montos se dicen netos: del valor que la persona vio al que rige hoy. El historial
   * guarda cada paso, también los que después se deshicieron (una corrección del 5/12 devolvió
   * tres montos a su cifra), y contar el paso intermedio sería anunciar un cambio que no existe.
   */
  // `realEn` es la fecha de la última fila que cuenta como cambio. La fila más nueva puede ser una
  // reimportación o una edición propia; si diera la fecha, el aviso volvería sin nada nuevo.
  const netos = new Map<string, { fila: FilaHistorial; real: boolean; realEn: string; migrada: boolean; antes: string | null }>();

  const de = (f: FilaHistorial, cuando = f.fecha) => {
    let c = porProceso.get(f.proceso_id);
    if (!c) {
      c = { proceso: f.proceso_id, nomenclatura: f.nomenclatura, titulo: tituloConvocatoria(f.objeto, 100) ?? f.nomenclatura ?? f.proceso_id, lineas: [], todas: [], mas: 0, accionesAnteriores: 0, ultima: cuando };
      porProceso.set(f.proceso_id, c);
    }
    if (cuando > c.ultima) c.ultima = cuando;
    return c;
  };
  // Las líneas se juntan todas y se recortan al final, ya ordenadas: si el tope se aplicara al
  // llegar, un aviso podría dejar fuera una fecha movida.
  const PESO_TONO: Record<TonoNovedad, number> = { FECHA: 0, AVISO: 1, DATO: 2 };
  const ORDEN_HITO = ['PRESENTACION', 'BUENA_PRO', 'INTEGRACION', 'CONSULTAS'];
  const agrega = (f: FilaHistorial, dicho: { texto: string; tono: TonoNovedad }, dentro = 0, cuando = f.fecha) => {
    de(f, cuando).todas.push({ ...dicho, cuando, orden: PESO_TONO[dicho.tono] * 10 + dentro });
  };

  for (const f of filas) {
    const campo = f.campo ?? '';
    if (campo.startsWith('hito.') || campo === 'valor_referencial') {
      // Entran todas las filas, también las reversiones: el neto las necesita para saber de dónde se partió.
      const clave = `${f.proceso_id}|${campo}`;
      const n = netos.get(clave) ?? { fila: f, real: false, realEn: '', migrada: false, antes: null };
      if (esCambioReal(f, usuario)) {
        n.real = true;
        if (f.fecha > n.realEn) n.realEn = f.fecha;
      }
      if (f.tipo === 'MIGRACION') n.migrada = true;
      // Se recorre de lo más nuevo a lo más viejo: el «anterior» de la última fila que se lee es el
      // que regía en la marca. Si estaba vacío o era un texto, en la marca no había dato.
      n.antes = campo === 'valor_referencial' ? (Number(f.valor_anterior) > 0 ? f.valor_anterior : null) : SOLO_FECHA(f.valor_anterior);
      netos.set(clave, n);
      continue;
    }
    if (!esCambioReal(f, usuario)) continue;
    const dicho = enPalabras(f);
    if (!dicho) continue;
    const huella = `${f.proceso_id}|${dicho.texto}`;
    if (vistos.has(huella)) continue;
    vistos.add(huella);
    if (campo === 'accion_seace') {
      if (yaAnotadas.has(`${f.proceso_id}|${f.valor_nuevo}`)) continue;
      // La ficha trae la lista entera de acciones: se muestra la última y el resto se cuenta aparte.
      if (conAccion.has(f.proceso_id)) {
        de(f).accionesAnteriores++;
        continue;
      }
      conAccion.add(f.proceso_id);
    }
    agrega(f, dicho);
  }

  let desdeExcel = 0;
  for (const { fila, real, realEn, migrada, antes } of netos.values()) {
    const campo = fila.campo!;
    if (campo === 'valor_referencial') {
      // De un monto sólo se dice el que pasó de una cifra a otra, o el que se perdió. El que se
      // completó («sin dato → 1 571 000») está en la ficha y no cambia lo que nadie iba a hacer.
      if (!real || !antes) continue;
      const vigente = (fila as FilaHistorial & { vigente: number | null }).vigente;
      const hoyVale = vigente && vigente > 0 ? vigente : null;
      if (hoyVale && Math.round(hoyVale) === Math.round(Number(antes))) continue;
      agrega(fila, { texto: `Valor referencial: ${MONTO.format(Number(antes))} → ${hoyVale ? MONTO.format(hoyVale) : 'sin monto'}`, tono: 'DATO' }, 0, realEn);
      continue;
    }
    const tipo = campo.slice(5);
    const hoyRige = SOLO_FECHA((hitoVigente.get(fila.proceso_id, tipo) as { fecha: string | null } | undefined)?.fecha ?? null);
    if (hoyRige === antes) continue; // volvió a donde estaba, sólo cambió la hora, o nunca hubo fecha
    if (!real) {
      // Nadie fuera de GBO la movió: es el Excel reimportado. Se cuenta, no se lista.
      if (migrada) desdeExcel++;
      continue;
    }
    const dentro = Math.max(0, ORDEN_HITO.indexOf(tipo));
    if (antes) {
      const dicho = enPalabras({ ...fila, valor_anterior: antes, valor_nuevo: hoyRige });
      if (dicho) agrega(fila, dicho, dentro, realEn);
    } else {
      // No había fecha en la marca y ahora la hay: no se movió, apareció. Va después de las movidas.
      const dicho = enPalabras({ ...fila, valor_anterior: null, valor_nuevo: hoyRige });
      if (dicho) agrega(fila, { texto: `${dicho.texto} (antes sin fecha)`, tono: 'DATO' }, dentro, realEn);
    }
  }

  // Primero las convocatorias con fechas movidas, que son las que reordenan el trabajo; después
  // las que traen avisos del SEACE; al final lo demás. Dentro de cada grupo, lo más reciente.
  const todas = [...porProceso.values()]
    .filter((c) => c.todas.length > 0)
    .map(({ todas: lineas, ...c }) => {
      lineas.sort((a, b) => a.orden - b.orden);
      return {
        ...c,
        lineas: lineas.slice(0, porConvocatoria).map(({ orden: _orden, ...l }) => l),
        mas: Math.max(0, lineas.length - porConvocatoria),
        peso: Math.floor(lineas[0]!.orden / 10),
      };
    })
    .sort((a, b) => a.peso - b.peso || b.ultima.localeCompare(a.ultima))
    .map(({ peso: _peso, ...c }): CambioConvocatoria => c);

  const nuevas = db
    .prepare(
      `SELECT o.id, o.objeto, o.nomenclatura, o.valor_referencial, o.moneda FROM oportunidades o
       WHERE ${condicionVista('radar')} AND o.detectada_en > ?
       ORDER BY COALESCE(o.valor_referencial, 0) DESC, o.id`,
    )
    .all(desde) as { id: string; objeto: string | null; nomenclatura: string | null; valor_referencial: number | null; moneda: string | null }[];
  // Cerraron a la vista de esta persona: ya estaban detectadas cuando miró y la señal se anotó
  // después. `senal_cierre_en` no sirve para esto: es la fecha que publica el registro (la de la
  // buena pro), no cuándo se supo. Lo que dice cuándo se supo es la revisión del registro, que no
  // se repite una vez que hay señal. Es un día y no una hora, así que se cuenta desde el día
  // siguiente al de la marca: contar el mismo día haría reaparecer, al marcar, todo lo revisado
  // esa mañana. El costo es no ver un cierre anotado el mismo día después de marcar; para eso
  // haría falta guardar la hora en que se anotó la señal (pendiente de consultar).
  const cerradas = (
    db
      .prepare(
        `SELECT COUNT(*) n FROM oportunidades o
         WHERE o.estado = 'NUEVA' AND o.tramo = 'PRINCIPAL' AND o.senal_cierre IS NOT NULL
           AND o.detectada_en <= ? AND substr(o.registro_revisado_en, 1, 10) > ?`,
      )
      .get(desde, diaLima(desde)) as { n: number }
  ).n;

  return {
    desde,
    convocatorias: todas.slice(0, convocatorias),
    masConvocatorias: Math.max(0, todas.length - convocatorias),
    radarNuevas: {
      total: nuevas.length,
      filas: nuevas.slice(0, TOPE).map((o) => ({
        id: o.id, titulo: tituloConvocatoria(o.objeto, 100) ?? o.nomenclatura ?? o.id, nomenclatura: o.nomenclatura,
        monto: o.valor_referencial && o.valor_referencial > 0 ? o.valor_referencial : null, moneda: o.moneda,
      })),
    },
    radarCerradas: cerradas,
    desdeExcel,
    conFechas: todas.filter((c) => c.lineas.some((l) => l.tono === 'FECHA')).length,
  };
}

// ---------------------------------------------------------------------------------------------
// La línea de resumen
// ---------------------------------------------------------------------------------------------

export interface Resumen {
  enJuego: GrupoDinero;
  /** De las propuestas en juego, las que no tienen valor referencial: el total es un piso. */
  enJuegoSinMonto: number;
  /** Las que están en otra moneda: no entran ni en la cuenta ni en el total. */
  enJuegoOtraMoneda: number;
  moneda: string;
  radar: { total: number; consultoria: number };
}

export function resumen(db: DB, hoy: string): Resumen {
  const d = dineroPostulado(db, 'PEN', hoy);
  const r = db
    .prepare(`SELECT COUNT(*) total, COALESCE(SUM(o.rol = 'CONSULTORIA'), 0) consultoria FROM oportunidades o WHERE ${condicionVista('radar')}`)
    .get() as { total: number; consultoria: number };
  const enJuego = (
    db
      .prepare(
        `SELECT po.situacion, po.resultado, pr.valor_referencial, pr.moneda,
                (SELECT h.fecha FROM hitos h WHERE h.proceso_id = pr.id AND h.tipo = 'BUENA_PRO') AS buena_pro
         FROM postulaciones po JOIN procesos pr ON pr.id = po.proceso_id
         WHERE po.situacion IN ('EN_PREPARACION', 'PRESENTADA')`,
      )
      .all() as { situacion: string; resultado: string | null; valor_referencial: number | null; moneda: string | null; buena_pro: string | null }[]
  ).filter((f) => {
    const g = grupoDe(f, hoy);
    return g === 'enPreparacion' || g === 'esperando';
  });
  const otra = enJuego.filter((f) => (f.moneda ?? 'PEN') !== 'PEN');
  return {
    enJuego: d.enJuego,
    enJuegoSinMonto: enJuego.filter((f) => (f.moneda ?? 'PEN') === 'PEN' && !(f.valor_referencial && f.valor_referencial > 0)).length,
    enJuegoOtraMoneda: otra.length,
    moneda: d.moneda,
    radar: r,
  };
}
