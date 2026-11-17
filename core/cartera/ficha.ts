import type { DB } from '@/lib/db';
import { ahoraISO, obtenerProceso, registrarHistorial } from '@/core/cartera/db/repo';
import type { Proceso } from '@/core/cartera/db/schema';
import { corregirFechaSeace, leerPlan, PASOS_PLAN, restarHabiles } from '@/core/centro/plan';

/**
 * La ficha de una convocatoria reemplaza a la fila del Excel de cartera: cualquier persona del equipo corrige
 * sus datos y cada cambio queda en el historial con quién lo hizo y el valor anterior.
 */

export const CAMPOS_FICHA = [
  'nomenclatura', 'entidad', 'objeto', 'linea', 'valor_referencial', 'comite', 'cliente', 'decision', 'responsable_id', 'observaciones',
] as const;
export type CampoFicha = (typeof CAMPOS_FICHA)[number];

export const FECHAS_FICHA = ['CONSULTAS', 'INTEGRACION', 'PRESENTACION', 'BUENA_PRO'] as const;
export type FechaFicha = (typeof FECHAS_FICHA)[number];

const texto = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));

export interface CambiosFicha {
  campos: Partial<Record<CampoFicha, string | number | null>>;
  fechas: Partial<Record<FechaFicha, string | null>>;
}

/** Guarda solo lo que cambió. Devuelve cuántos datos cambiaron. */
export function editarDatosProceso(db: DB, procesoId: string, cambios: CambiosFicha, usuario: string): number {
  return db.transaction(() => {
    const actual = obtenerProceso(db, procesoId);
    if (!actual) throw new Error(`No existe el proceso ${procesoId}`);
    let n = 0;
    for (const campo of CAMPOS_FICHA) {
      if (!(campo in cambios.campos)) continue;
      const nuevo = cambios.campos[campo] ?? null;
      const anterior = actual[campo as keyof Proceso] as unknown;
      if (texto(anterior) === texto(nuevo)) continue;
      if (campo === 'nomenclatura' && nuevo) {
        const otro = db.prepare('SELECT id FROM procesos WHERE nomenclatura = ? AND id <> ?').get(nuevo, procesoId) as { id: string } | undefined;
        if (otro) throw new Error(`La nomenclatura ${nuevo} ya es de ${otro.id}`);
      }
      db.prepare(`UPDATE procesos SET ${campo} = ?, actualizado_en = ? WHERE id = ?`).run(nuevo, ahoraISO(), procesoId);
      registrarHistorial(db, { autor: usuario, proceso_id: procesoId, campo, valor_anterior: anterior, valor_nuevo: nuevo, tipo: 'EDICION' });
      n++;
    }
    const hitos = new Map(
      (db.prepare('SELECT tipo, fecha FROM hitos WHERE proceso_id = ?').all(procesoId) as { tipo: string; fecha: string | null }[]).map((h) => [h.tipo, h.fecha]),
    );
    for (const tipo of FECHAS_FICHA) {
      const nueva = cambios.fechas[tipo];
      if (nueva === undefined || !nueva) continue; // una fecha no se borra desde la ficha: se corrige
      if ((hitos.get(tipo) ?? null) === nueva) continue;
      corregirFechaSeace(db, procesoId, tipo, nueva, { usuario });
      n++;
    }
    return n;
  })();
}

/** Experiencia exigida por las bases, con historial. */
export function cambiarExperienciaExigida(db: DB, procesoId: string, monto: number | null, usuario: string): void {
  const antes = (db.prepare('SELECT experiencia_exigida AS v FROM procesos WHERE id = ?').get(procesoId) as { v: number | null } | undefined)?.v ?? null;
  if (antes === monto) return;
  db.prepare('UPDATE procesos SET experiencia_exigida = ? WHERE id = ?').run(monto, procesoId);
  registrarHistorial(db, { autor: usuario, proceso_id: procesoId, campo: 'experiencia_exigida', valor_anterior: antes, valor_nuevo: monto, tipo: 'EDICION' });
}

/** Deja en el historial un cambio de los candidatos a postor. */
export function registrarCambioPostor(db: DB, procesoId: string, empresaId: string, accion: string, usuario: string): void {
  const nombre = (db.prepare('SELECT nombre FROM rep_empresas WHERE id = ?').get(empresaId) as { nombre: string } | undefined)?.nombre ?? empresaId;
  registrarHistorial(db, { autor: usuario, proceso_id: procesoId, campo: 'postor', valor_nuevo: `${nombre}: ${accion}`, tipo: 'EDICION' });
}

/** Fecha objetivo de cada paso del plan (3 a 6): la fijada por el equipo o la que reparte el plan desde la presentación. */
export function fechasDelPlan(db: DB, postulacionId: string, presentacion: string | null, feriados: ReadonlySet<string>): Map<number, string> {
  const dias = leerPlan(db);
  const filas = db.prepare('SELECT numero, fecha_objetivo FROM pasos_postulacion WHERE postulacion_id = ?').all(postulacionId) as { numero: number; fecha_objetivo: string | null }[];
  const r = new Map<number, string>();
  for (const n of PASOS_PLAN) {
    const fijada = filas.find((f) => f.numero === n)?.fecha_objetivo ?? null;
    const v = fijada ?? (presentacion ? restarHabiles(presentacion, dias[n] ?? 1, feriados) : null);
    if (v) r.set(n, v);
  }
  return r;
}
