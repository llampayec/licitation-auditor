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
  /**
   * Lo que la ficha mostraba cuando se dibujó. Sin esto, guardar escribe todo el formulario y una
   * pestaña abierta desde antes pisa lo que la extensión leyó del SEACE entretanto. Con esto, se
   * escribe solo lo que la persona tocó, y lo que cambió por detrás se deja como está.
   */
  previo?: Record<string, unknown>;
}

export interface ResultadoFicha {
  guardados: number;
  /** Campos que la persona no tocó y que alguien más cambió desde que abrió la ficha. */
  desactualizados: number;
}

/** Guarda solo lo que la persona cambió. */
export function editarDatosProceso(db: DB, procesoId: string, cambios: CambiosFicha, usuario: string): ResultadoFicha {
  return db.transaction(() => {
    const actual = obtenerProceso(db, procesoId);
    if (!actual) throw new Error(`No existe el proceso ${procesoId}`);
    const previo = cambios.previo;
    let n = 0;
    let desactualizados = 0;
    for (const campo of CAMPOS_FICHA) {
      if (!(campo in cambios.campos)) continue;
      const nuevo = cambios.campos[campo] ?? null;
      const anterior = actual[campo as keyof Proceso] as unknown;
      if (texto(anterior) === texto(nuevo)) continue;
      // La persona no tocó este campo: lo que llega es lo que la ficha tenía al abrirse, ya viejo.
      if (previo && campo in previo && texto(previo[campo]) === texto(nuevo)) {
        desactualizados++;
        continue;
      }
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
      if (previo && tipo in previo && texto(previo[tipo]) === texto(nueva)) {
        desactualizados++;
        continue;
      }
      corregirFechaSeace(db, procesoId, tipo, nueva, { usuario });
      n++;
    }
    return { guardados: n, desactualizados };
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

/**
 * Quién lleva la convocatoria, cambiado desde donde se la esté mirando.
 *
 * Es su propia función y no un caso de `editarDatosProceso` porque se usa desde la tabla del centro,
 * donde se asignan seis seguidas sin abrir nada: ahí no hay formulario entero del que comparar campos.
 */
export function asignarResponsableConvocatoria(db: DB, procesoId: string, responsableId: string | null, usuario: string): boolean {
  const antes = db.prepare('SELECT responsable_id FROM procesos WHERE id = ?').get(procesoId) as { responsable_id: string | null } | undefined;
  if (!antes) throw new Error('La convocatoria no existe');
  const nuevo = responsableId || null;
  if ((antes.responsable_id ?? null) === nuevo) return false;
  db.prepare('UPDATE procesos SET responsable_id = ?, actualizado_en = ? WHERE id = ?').run(nuevo, ahoraISO(), procesoId);
  const nombre = (id: string | null) => (id ? ((db.prepare('SELECT nombre FROM users WHERE id = ?').get(id) as { nombre: string } | undefined)?.nombre ?? id) : 'sin asignar');
  registrarHistorial(db, {
    autor: usuario,
    proceso_id: procesoId,
    campo: 'responsable_id',
    valor_anterior: nombre(antes.responsable_id),
    valor_nuevo: nombre(nuevo),
    tipo: 'EDICION',
  });
  return true;
}
