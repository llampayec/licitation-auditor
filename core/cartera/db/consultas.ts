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
