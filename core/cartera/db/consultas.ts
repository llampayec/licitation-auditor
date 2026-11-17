import type { DB } from '@/lib/db';
import type { Hito, Proceso } from './schema';

/** Consultas de solo lectura para el tablero. Todo el SQL del tablero vive aquí. */

export interface FilaCartera extends Proceso {
  responsable_nombre: string | null;
}

export interface Filtros {
  vista?: string; // 'abiertos' (por defecto) | 'evaluacion' | 'todos'
  linea?: string;
  semaforo?: string;
  etapa?: string;
  decision?: string;
  revision?: string; // 'si'
  q?: string;
  orden?: string; // 'fecha' (por defecto) | 'valor'
}

const URGENTE = `(p.revision_pendiente = 1 AND p.motivo_revision LIKE 'Plazo%')`;

/** Fecha AAAA-MM-DD validada para insertarla en SQL sin parámetros. */
function fecha(hoy: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hoy)) throw new Error(`Fecha no válida: ${hoy}`);
  return `'${hoy}'`;
}

/** Proceso ACTIVO: sin cerrar, no descartado y sin nulidad, deserción ni cancelación publicada en el OECE. */
export function sqlActivo(alias = 'p'): string {
  return `(${alias}.cerrado_en IS NULL AND ${alias}.decision != 'DESCARTADO' AND IFNULL(${alias}.semaforo, '') != 'GRIS'
    AND IFNULL(${alias}.etapa, '') NOT IN ('NULO', 'DESIERTO', 'CANCELADO'))`;
}

/**
 * Proceso ABIERTO A POSTULACIÓN (decisión 34): activo y con fecha de presentación de propuestas
 * igual o posterior a hoy. Es el foco del tablero.
 */
export function sqlAbierto(hoy: string, alias = 'p'): string {
  return `(${sqlActivo(alias)}
    AND EXISTS (SELECT 1 FROM hitos hp WHERE hp.proceso_id = ${alias}.id AND hp.tipo = 'PRESENTACION' AND hp.fecha >= ${fecha(hoy)}))`;
}

/** Proceso EN EVALUACIÓN: activo, ya pasó (o no tiene) su fecha de presentación. */
export function sqlEnEvaluacion(hoy: string, alias = 'p'): string {
  return `(${sqlActivo(alias)} AND NOT ${sqlAbierto(hoy, alias)})`;
}

export function contarTarjetas(db: DB, hoy: string) {
  const ab = sqlAbierto(hoy);
  const q = (where: string) => (db.prepare(`SELECT COUNT(*) n FROM procesos p WHERE ${where}`).get() as { n: number }).n;
  return {
    abiertos: q(ab),
    rojo: q(`${ab} AND p.semaforo = 'ROJO'`),
    ambar: q(`${ab} AND p.semaforo = 'AMBAR'`),
    verde: q(`${ab} AND p.semaforo = 'VERDE'`),
    revisarHoy: q(`${ab} AND p.revision_pendiente = 1`),
    enEvaluacion: q(sqlEnEvaluacion(hoy)),
    total: q('1 = 1'),
  };
}

/** Procesos abiertos a postulación marcados para revisar en el SEACE. */
export function bandejaRevision(db: DB, hoy: string): FilaCartera[] {
  return db
    .prepare(
      `SELECT p.*, u.nombre AS responsable_nombre FROM procesos p LEFT JOIN users u ON u.id = p.responsable_id
       WHERE p.revision_pendiente = 1 AND ${sqlAbierto(hoy)}
       ORDER BY ${URGENTE} DESC, p.dias_habiles IS NULL, p.dias_habiles, p.proximo_plazo, p.nomenclatura`,
    )
    .all() as FilaCartera[];
}

/** Presentaciones de propuestas próximas (fecha de presentación de cada proceso abierto). */
export function proximosPlazos(db: DB, hoy: string, limite = 25): (FilaCartera & { presentacion: string })[] {
  return db
    .prepare(
      `SELECT p.*, u.nombre AS responsable_nombre, hp.fecha AS presentacion FROM procesos p
       JOIN hitos hp ON hp.proceso_id = p.id AND hp.tipo = 'PRESENTACION'
       LEFT JOIN users u ON u.id = p.responsable_id
       WHERE ${sqlAbierto(hoy)}
       ORDER BY hp.fecha, p.nomenclatura LIMIT ?`,
    )
    .all(limite) as (FilaCartera & { presentacion: string })[];
}

export interface HitoCalendario {
  proceso_id: string;
  nomenclatura: string | null;
  tipo: Hito['tipo'];
  fecha: string;
  semaforo: Proceso['semaforo'];
  cambio_cronograma_en: string | null;
  objeto: string | null;
  revision_pendiente: number;
}

export interface HitoAgenda extends HitoCalendario {
  entidad: string | null;
  cliente: string | null;
}

/** Fechas de todos los procesos abiertos desde hoy hasta dentro de `dias` días, para la agenda. */
export function hitosProximos(db: DB, hoy: string, hasta: string): HitoAgenda[] {
  return db
    .prepare(
      `SELECT h.proceso_id, p.nomenclatura, h.tipo, h.fecha, p.semaforo, p.cambio_cronograma_en, p.objeto, p.entidad, p.cliente, p.revision_pendiente
       FROM hitos h JOIN procesos p ON p.id = h.proceso_id
       WHERE h.fecha >= ? AND h.fecha <= ? AND h.tipo IN ('CONSULTAS','INTEGRACION','PRESENTACION','BUENA_PRO')
         AND ${sqlAbierto(hoy)}
       ORDER BY h.fecha, CASE h.tipo WHEN 'PRESENTACION' THEN 0 WHEN 'BUENA_PRO' THEN 1 WHEN 'CONSULTAS' THEN 2 ELSE 3 END, p.nomenclatura`,
    )
    .all(hoy, hasta) as HitoAgenda[];
}

/**
 * Presentaciones VENCIDAS: la fecha pasó (hasta 14 días atrás) y GBO todavía no marcó la propuesta como presentada.
 */
export function hitosVencidos(db: DB, hoy: string, desde: string): HitoAgenda[] {
  return db
    .prepare(
      `SELECT h.proceso_id, p.nomenclatura, h.tipo, h.fecha, p.semaforo, p.cambio_cronograma_en, p.objeto, p.entidad, p.cliente, p.revision_pendiente
       FROM hitos h JOIN procesos p ON p.id = h.proceso_id
       JOIN postulaciones po ON po.proceso_id = p.id
       WHERE h.tipo = 'PRESENTACION' AND h.fecha < ? AND h.fecha >= ?
         AND po.situacion IN ('EVALUANDO', 'EN_PREPARACION')
         AND ${sqlActivo()}
       ORDER BY h.fecha DESC, p.nomenclatura`,
    )
    .all(hoy, desde) as HitoAgenda[];
}

export function hitosDelMes(db: DB, mes: string, hoy: string): HitoCalendario[] {
  return db
    .prepare(
      `SELECT h.proceso_id, p.nomenclatura, h.tipo, h.fecha, p.semaforo, p.cambio_cronograma_en, p.objeto, p.revision_pendiente
       FROM hitos h JOIN procesos p ON p.id = h.proceso_id
       WHERE h.fecha LIKE ? AND h.tipo IN ('CONSULTAS','INTEGRACION','PRESENTACION','BUENA_PRO')
         AND ${sqlAbierto(hoy)}
       ORDER BY h.fecha, h.tipo`,
    )
    .all(`${mes}-%`) as HitoCalendario[];
}

export function listarCartera(db: DB, f: Filtros, hoy: string): FilaCartera[] {
  const cond: string[] = [];
  if (!f.vista || f.vista === 'abiertos') cond.push(sqlAbierto(hoy));
  else if (f.vista === 'evaluacion') cond.push(sqlEnEvaluacion(hoy));
  const params: Record<string, string> = {};
  if (f.linea) { cond.push('p.linea = @linea'); params.linea = f.linea; }
  if (f.semaforo) { cond.push('p.semaforo = @semaforo'); params.semaforo = f.semaforo; }
  if (f.etapa) { cond.push('p.etapa = @etapa'); params.etapa = f.etapa; }
  if (f.decision) { cond.push('p.decision = @decision'); params.decision = f.decision; }
  if (f.revision === 'si') cond.push('p.revision_pendiente = 1');
  if (f.q) { cond.push('(p.nomenclatura LIKE @q OR p.entidad LIKE @q OR p.objeto LIKE @q)'); params.q = `%${f.q}%`; }
  return db
    .prepare(
      `SELECT p.*, u.nombre AS responsable_nombre FROM procesos p LEFT JOIN users u ON u.id = p.responsable_id
       ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''}
       ORDER BY ${
         f.orden === 'valor'
           ? 'IFNULL(p.valor_referencial, 0) DESC, p.proximo_plazo IS NULL, p.proximo_plazo, p.nomenclatura'
           : 'p.proximo_plazo IS NULL, p.proximo_plazo, p.nomenclatura'
       }`,
    )
    .all(params) as FilaCartera[];
}

export function valoresFiltro(db: DB) {
  const col = (c: string) => (db.prepare(`SELECT DISTINCT ${c} v FROM procesos WHERE ${c} IS NOT NULL ORDER BY 1`).all() as { v: string }[]).map((r) => r.v);
  return { lineas: col('linea'), etapas: col('etapa') };
}

export interface FilaHistorial {
  id: number;
  fecha: string;
  autor: string;
  autor_nombre: string | null;
  campo: string | null;
  valor_anterior: string | null;
  valor_nuevo: string | null;
  tipo: string;
}

export function historialProceso(db: DB, procesoId: string, limite = 40): FilaHistorial[] {
  return db
    .prepare(
      `SELECT h.*, u.nombre AS autor_nombre FROM historial h LEFT JOIN users u ON u.id = h.autor
       WHERE h.proceso_id = ? ORDER BY h.id DESC LIMIT ?`,
    )
    .all(procesoId, limite) as FilaHistorial[];
}

export function usuariosActivos(db: DB) {
  return db.prepare(`SELECT id, nombre FROM users WHERE activo = 1 ORDER BY nombre`).all() as { id: string; nombre: string }[];
}

export function ultimaEjecucion(db: DB) {
  return db.prepare(`SELECT * FROM ejecuciones WHERE resultado != 'EN_CURSO' ORDER BY inicio DESC LIMIT 1`).get() as
    | { inicio: string; resultado: string; consultados: number; cobertura: number | null; modo: string }
    | undefined;
}
