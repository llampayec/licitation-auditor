import type { DB } from '@/lib/db';
import { normalizar } from '@/core/postulaciones/engine/busqueda';

/**
 * Los cargos de un plantel, con sus variantes de escritura.
 *
 * El histórico de GBO trae el mismo puesto escrito de varias formas —«Especialista de estructuras» y
 * «Especialista en estructuras», «Responsable de calidad» e «Ingeniera de calidad»— y cada variante
 * abría su propio grupo en pantalla. Aquí cada cargo tiene un nombre y sus alias, y todo lo que entra
 * se resuelve contra esa lista antes de agruparse.
 */

export interface Cargo {
  id: string;
  nombre: string;
  alias: string[];
  orden: number;
  activo: number;
}

const leer = (f: { id: string; nombre: string; alias: string; orden: number; activo: number }): Cargo => ({
  ...f,
  alias: ((): string[] => {
    try {
      return JSON.parse(f.alias) as string[];
    } catch {
      return [];
    }
  })(),
});

export function cargos(db: DB, incluirInactivos = false): Cargo[] {
  const filas = db
    .prepare(`SELECT id, nombre, alias, orden, activo FROM cargos ${incluirInactivos ? '' : 'WHERE activo = 1'} ORDER BY orden, nombre`)
    .all() as { id: string; nombre: string; alias: string; orden: number; activo: number }[];
  return filas.map(leer);
}

/**
 * El nombre canónico de un cargo escrito de cualquier forma. Si no se parece a ninguno conocido,
 * devuelve el texto tal como vino: inventar un cargo es peor que mostrar el que alguien escribió.
 */
export function canonico(lista: Cargo[], escrito: string | null | undefined): string | null {
  const t = normalizar(escrito ?? '');
  if (!t) return null;
  for (const c of lista) {
    if (normalizar(c.nombre) === t) return c.nombre;
    if (c.alias.some((a) => normalizar(a) === t)) return c.nombre;
  }
  // Sin coincidencia exacta: el cargo cuyo nombre esté contenido en lo escrito, o al revés.
  const parcial = lista.find((c) => {
    const n = normalizar(c.nombre);
    return n.length >= 8 && (t.includes(n) || n.includes(t));
  });
  return parcial?.nombre ?? escrito!.trim();
}

/** Agrupa cualquier lista por su cargo canónico, en el orden en que se arma un plantel. */
export function porCargo<T>(lista: Cargo[], items: T[], cargoDe: (x: T) => string | null | undefined): Map<string, T[]> {
  const orden = new Map(lista.map((c, i) => [c.nombre, i]));
  const grupos = new Map<string, T[]>();
  for (const x of items) {
    const c = canonico(lista, cargoDe(x));
    if (!c) continue;
    (grupos.get(c) ?? grupos.set(c, []).get(c)!).push(x);
  }
  return new Map([...grupos].sort((a, b) => (orden.get(a[0]) ?? 999) - (orden.get(b[0]) ?? 999) || a[0].localeCompare(b[0], 'es')));
}

export function crearCargo(db: DB, nombre: string): string {
  const n = (db.prepare('SELECT COUNT(*) c FROM cargos').get() as { c: number }).c;
  const id = `CAR-${String(n + 1).padStart(4, '0')}`;
  db.prepare(`INSERT INTO cargos (id, nombre, alias, orden, creado_en) VALUES (?, ?, '[]', ?, ?)`).run(id, nombre.trim(), (n + 1) * 10, new Date().toISOString());
  return id;
}

export function editarCargo(db: DB, id: string, d: { nombre?: string; alias?: string[]; activo?: boolean }) {
  db.prepare('UPDATE cargos SET nombre = COALESCE(?, nombre), alias = COALESCE(?, alias), activo = COALESCE(?, activo) WHERE id = ?').run(
    d.nombre?.trim() ?? null,
    d.alias ? JSON.stringify(d.alias) : null,
    d.activo === undefined ? null : d.activo ? 1 : 0,
    id,
  );
}
