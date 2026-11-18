import type { DB } from '@/lib/db';

/**
 * El checklist estándar del expediente técnico.
 *
 * Es la lista que GBO repite en cada convocatoria, guardada una vez en `actividades_catalogo` y
 * copiada a la postulación cuando el paso se abre. Copiarla, en vez de leerla del catálogo cada
 * vez, deja que cada convocatoria marque, agregue y descarte lo suyo sin tocar el estándar; y que
 * cambiar el estándar más adelante no reescriba el historial de las que ya se presentaron.
 *
 * Los ítems marcados «si aplica» entran igual, pero no cuentan como pendientes mientras nadie los
 * haya tocado: no toda convocatoria pide ISO, metodología o MYPE.
 */

export interface ItemCatalogo {
  id: number;
  paso: number;
  orden: number;
  nombre: string;
  opcional: boolean;
  activo: boolean;
}

export interface AvancePaso {
  /** Ítems del checklist que hay en el paso, sin contar los descartados. */
  total: number;
  hechas: number;
  /** Pendientes que sí bloquean: los «si aplica» sin tocar no entran. */
  pendientes: number;
  opcionalesSinTocar: number;
}

const fila = (r: Record<string, unknown>): ItemCatalogo => ({
  id: r.id as number,
  paso: r.paso as number,
  orden: r.orden as number,
  nombre: r.nombre as string,
  opcional: !!r.opcional,
  activo: !!r.activo,
});

/** El catálogo completo, para administrarlo. */
export function catalogo(db: DB, soloActivos = false): ItemCatalogo[] {
  return (
    db
      .prepare(`SELECT id, paso, orden, nombre, opcional, activo FROM actividades_catalogo ${soloActivos ? 'WHERE activo = 1' : ''} ORDER BY paso, orden, id`)
      .all() as Record<string, unknown>[]
  ).map(fila);
}

/**
 * Copia a un paso recién abierto los ítems estándar que le tocan.
 *
 * No duplica: si el paso ya tiene un ítem de ese mismo renglón del catálogo, lo deja como está,
 * de modo que volver a llamar es inofensivo. Devuelve cuántos agregó.
 */
export function aplicarChecklist(db: DB, pasoId: number, numeroPaso: number, cuando: string, fechaLimite: string | null): number {
  const items = (
    db
      .prepare('SELECT id, paso, orden, nombre, opcional, activo FROM actividades_catalogo WHERE paso = ? AND activo = 1 ORDER BY orden, id')
      .all(numeroPaso) as Record<string, unknown>[]
  ).map(fila);
  if (items.length === 0) return 0;

  const ya = new Set(
    (db.prepare('SELECT catalogo_id FROM actividades WHERE paso_id = ? AND catalogo_id IS NOT NULL').all(pasoId) as { catalogo_id: number }[]).map(
      (r) => r.catalogo_id,
    ),
  );
  const insertar = db.prepare(
    'INSERT INTO actividades (paso_id, nombre, fecha_limite, creada_en, creada_por, catalogo_id, opcional) VALUES (?, ?, ?, ?, NULL, ?, ?)',
  );
  let n = 0;
  for (const i of items) {
    if (ya.has(i.id)) continue;
    insertar.run(pasoId, i.nombre, fechaLimite, cuando, i.id, i.opcional ? 1 : 0);
    n++;
  }
  return n;
}

/** Cómo va el checklist de un paso. */
export function avanceDe(db: DB, pasoId: number): AvancePaso {
  const r = db
    .prepare(
      `SELECT COUNT(*) total,
              SUM(hecha_en IS NOT NULL) hechas,
              SUM(hecha_en IS NULL AND opcional = 1) opcionales
       FROM actividades WHERE paso_id = ? AND no_aplica_en IS NULL`,
    )
    .get(pasoId) as { total: number; hechas: number | null; opcionales: number | null };
  const total = r.total ?? 0;
  const hechas = r.hechas ?? 0;
  const opcionalesSinTocar = r.opcionales ?? 0;
  return { total, hechas, pendientes: total - hechas - opcionalesSinTocar, opcionalesSinTocar };
}

/** Marca un ítem como que no corresponde en esta convocatoria, sin borrarlo del expediente. */
export function marcarNoAplica(db: DB, id: number, cuando: string | null): void {
  db.prepare('UPDATE actividades SET no_aplica_en = ?, hecha_en = NULL, hecha_por = NULL WHERE id = ?').run(cuando, id);
}

export function editarItemCatalogo(db: DB, id: number, cambios: { nombre?: string; opcional?: boolean; activo?: boolean }): void {
  const campos: string[] = [];
  const valores: unknown[] = [];
  if (cambios.nombre !== undefined) {
    campos.push('nombre = ?');
    valores.push(cambios.nombre.trim());
  }
  if (cambios.opcional !== undefined) {
    campos.push('opcional = ?');
    valores.push(cambios.opcional ? 1 : 0);
  }
  if (cambios.activo !== undefined) {
    campos.push('activo = ?');
    valores.push(cambios.activo ? 1 : 0);
  }
  if (campos.length === 0) return;
  valores.push(id);
  db.prepare(`UPDATE actividades_catalogo SET ${campos.join(', ')} WHERE id = ?`).run(...valores);
}

/** Agrega un renglón al estándar, al final del paso. */
export function agregarItemCatalogo(db: DB, paso: number, nombre: string, opcional = false): number {
  const ultimo = db.prepare('SELECT MAX(orden) o FROM actividades_catalogo WHERE paso = ?').get(paso) as { o: number | null };
  const r = db
    .prepare('INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo) VALUES (?, ?, ?, ?, 1)')
    .run(paso, (ultimo.o ?? 0) + 10, nombre.trim(), opcional ? 1 : 0);
  return Number(r.lastInsertRowid);
}
