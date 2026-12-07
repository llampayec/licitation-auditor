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
 *
 * El checklist tiene dos niveles. Un ítem con hijos es un título —el equipo, el armado, los
 * documentos del postor— y no se tilda: su avance es el de sus hijos. Eso evita la ambigüedad de
 * una cabecera marcada con tareas sin hacer debajo, y es lo que permite contar bien.
 */

/** Una tarea de la lista de una propuesta, como la dibuja la ficha. */
export interface ItemChecklist {
  id: number;
  nombre: string;
  hecha_en: string | null;
  hecha_por: string | null;
  delChecklist: boolean;
  opcional: boolean;
  no_aplica_en: string | null;
  padreId: number | null;
  esTitulo: boolean;
}

export interface ItemCatalogo {
  id: number;
  paso: number;
  orden: number;
  nombre: string;
  opcional: boolean;
  activo: boolean;
  padreId: number | null;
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
  padreId: (r.padre_id as number | null) ?? null,
});

const COLUMNAS = 'id, paso, orden, nombre, opcional, activo, padre_id';

/** El catálogo completo, para administrarlo. */
export function catalogo(db: DB, soloActivos = false): ItemCatalogo[] {
  return (
    db
      .prepare(`SELECT ${COLUMNAS} FROM actividades_catalogo ${soloActivos ? 'WHERE activo = 1' : ''} ORDER BY paso, orden, id`)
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
    db.prepare(`SELECT ${COLUMNAS} FROM actividades_catalogo WHERE paso = ? AND activo = 1 ORDER BY orden, id`).all(numeroPaso) as Record<string, unknown>[]
  ).map(fila);
  if (items.length === 0) return 0;

  const ya = new Map(
    (db.prepare('SELECT id, catalogo_id FROM actividades WHERE paso_id = ? AND catalogo_id IS NOT NULL').all(pasoId) as { id: number; catalogo_id: number }[]).map(
      (r) => [r.catalogo_id, r.id],
    ),
  );
  const insertar = db.prepare(
    'INSERT INTO actividades (paso_id, nombre, fecha_limite, creada_en, creada_por, catalogo_id, opcional, padre_id, orden) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?)',
  );
  // Los títulos van primero para que sus hijos encuentren el padre ya creado.
  const ordenados = [...items].sort((a, b) => Number(a.padreId !== null) - Number(b.padreId !== null) || a.orden - b.orden);
  let n = 0;
  for (const i of ordenados) {
    if (ya.has(i.id)) continue;
    const padre = i.padreId === null ? null : (ya.get(i.padreId) ?? null);
    const r = insertar.run(pasoId, i.nombre, fechaLimite, cuando, i.id, i.opcional ? 1 : 0, padre, i.orden);
    ya.set(i.id, Number(r.lastInsertRowid));
    n++;
  }
  return n;
}

/**
 * Cómo va el checklist de un paso.
 *
 * Los títulos no cuentan: un ítem con hijos es un encabezado, y sumarlo haría que el total creciera
 * sin que haya más trabajo.
 */
export const SIN_TITULOS = `AND NOT EXISTS (SELECT 1 FROM actividades h WHERE h.padre_id = actividades.id AND h.no_aplica_en IS NULL)`;

export function avanceDe(db: DB, pasoId: number): AvancePaso {
  const r = db
    .prepare(
      `SELECT COUNT(*) total,
              SUM(hecha_en IS NOT NULL) hechas,
              SUM(hecha_en IS NULL AND opcional = 1) opcionales
       FROM actividades WHERE paso_id = ? AND no_aplica_en IS NULL ${SIN_TITULOS}`,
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

/** Renombra un ítem del checklist de una convocatoria. */
export function renombrarActividad(db: DB, id: number, nombre: string): void {
  db.prepare('UPDATE actividades SET nombre = ? WHERE id = ?').run(nombre.trim(), id);
}

/** Los hermanos de un ítem, en orden: los que comparten paso y padre. */
function hermanos(db: DB, id: number): { id: number; orden: number }[] {
  const yo = db.prepare('SELECT paso_id, padre_id FROM actividades WHERE id = ?').get(id) as { paso_id: number; padre_id: number | null } | undefined;
  if (!yo) return [];
  return db
    .prepare(
      `SELECT id, orden FROM actividades WHERE paso_id = ? AND padre_id IS ${yo.padre_id === null ? 'NULL' : '?'} ORDER BY orden, id`,
    )
    .all(...(yo.padre_id === null ? [yo.paso_id] : [yo.paso_id, yo.padre_id])) as { id: number; orden: number }[];
}

/** Sube o baja un ítem entre sus hermanos. Devuelve si se movió. */
export function moverActividad(db: DB, id: number, direccion: 'ARRIBA' | 'ABAJO'): boolean {
  const lista = hermanos(db, id);
  const i = lista.findIndex((x) => x.id === id);
  const j = direccion === 'ARRIBA' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= lista.length) return false;
  const nuevo = [...lista];
  [nuevo[i], nuevo[j]] = [nuevo[j]!, nuevo[i]!];
  const set = db.prepare('UPDATE actividades SET orden = ? WHERE id = ?');
  db.transaction(() => nuevo.forEach((x, k) => set.run((k + 1) * 10, x.id)))();
  return true;
}

/**
 * Convierte un ítem en hijo del hermano que tiene arriba.
 *
 * Solo dos niveles: un ítem que ya tiene hijos no se puede sangrar, y tampoco se puede colgar de
 * otro que ya sea hijo. Más profundidad haría un árbol que nadie puede leer de un vistazo.
 */
export function sangrarActividad(db: DB, id: number): boolean {
  const lista = hermanos(db, id);
  const i = lista.findIndex((x) => x.id === id);
  if (i <= 0) return false;
  const tieneHijos = db.prepare('SELECT COUNT(*) c FROM actividades WHERE padre_id = ?').get(id) as { c: number };
  if (tieneHijos.c > 0) return false;
  const padre = lista[i - 1]!.id;
  const esHijo = db.prepare('SELECT padre_id FROM actividades WHERE id = ?').get(padre) as { padre_id: number | null };
  if (esHijo.padre_id !== null) return false;
  const ultimo = db.prepare('SELECT MAX(orden) o FROM actividades WHERE padre_id = ?').get(padre) as { o: number | null };
  db.prepare('UPDATE actividades SET padre_id = ?, orden = ? WHERE id = ?').run(padre, (ultimo.o ?? 0) + 10, id);
  return true;
}

/**
 * Reescribe el orden y la jerarquía completa del checklist de un paso, de una vez.
 *
 * Es lo que deja arrastrar: el navegador manda la lista entera ya acomodada y aquí se verifica que
 * sea una lista legítima —los mismos ítems, ninguno de otro paso, ninguno colgado de un hijo— antes
 * de tocar nada. Verificar el conjunto y no cada movimiento es lo que permite que un arrastre que
 * mueve un título con sus cinco tareas sea una sola operación y no seis.
 */
export function reordenarChecklist(db: DB, pasoId: number, lista: { id: number; padre: number | null }[]): void {
  const actuales = db.prepare('SELECT id FROM actividades WHERE paso_id = ?').all(pasoId) as { id: number }[];
  const esperados = new Set(actuales.map((x) => x.id));
  if (lista.length !== esperados.size) throw new Error('La lista mandada no coincide con la guardada. Conviene recargar la página.');
  const vistos = new Set<number>();
  for (const x of lista) {
    if (!esperados.has(x.id)) throw new Error('Esa tarea es de otro grupo de la lista. Conviene recargar la página.');
    if (vistos.has(x.id)) throw new Error('La lista repite una tarea.');
    vistos.add(x.id);
  }
  const padres = new Set(lista.filter((x) => x.padre === null).map((x) => x.id));
  for (const x of lista) {
    if (x.padre === null) continue;
    if (x.id === x.padre) throw new Error('Una tarea no puede colgar de sí misma.');
    if (!padres.has(x.padre)) throw new Error('La lista tiene dos niveles: no se puede colgar de una tarea que ya cuelga.');
  }
  const set = db.prepare('UPDATE actividades SET padre_id = ?, orden = ? WHERE id = ?');
  db.transaction(() => lista.forEach((x, i) => set.run(x.padre, (i + 1) * 10, x.id)))();
}

/** Saca un ítem de su título y lo deja al mismo nivel, justo después de él. */
export function desangrarActividad(db: DB, id: number): boolean {
  const yo = db.prepare('SELECT padre_id FROM actividades WHERE id = ?').get(id) as { padre_id: number | null } | undefined;
  if (!yo?.padre_id) return false;
  const padre = db.prepare('SELECT orden FROM actividades WHERE id = ?').get(yo.padre_id) as { orden: number };
  db.prepare('UPDATE actividades SET padre_id = NULL, orden = ? WHERE id = ?').run(padre.orden + 5, id);
  return true;
}

/** Agrega un ítem al checklist de una convocatoria, al final de su nivel. */
export function agregarItemChecklist(db: DB, pasoId: number, nombre: string, cuando: string, padreId: number | null, usuario: string | null): number {
  const ultimo = db
    .prepare(`SELECT MAX(orden) o FROM actividades WHERE paso_id = ? AND padre_id IS ${padreId === null ? 'NULL' : '?'}`)
    .get(...(padreId === null ? [pasoId] : [pasoId, padreId])) as { o: number | null };
  const r = db
    .prepare('INSERT INTO actividades (paso_id, nombre, creada_en, creada_por, padre_id, orden, opcional) VALUES (?, ?, ?, ?, ?, ?, 0)')
    .run(pasoId, nombre.trim(), cuando, usuario, padreId, (ultimo.o ?? 0) + 10);
  return Number(r.lastInsertRowid);
}
