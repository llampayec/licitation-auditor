import type { DB } from '@/lib/db';
import { registrarHistorial } from '@/core/cartera/db/repo';

/**
 * Datos de la ficha que escribe una persona y que no son ni la decisión (`decision.ts`) ni las
 * fechas (`cronograma.ts`): la experiencia que exigen las bases y los candidatos a postor.
 */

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
