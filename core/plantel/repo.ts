import type { DB } from '@/lib/db';
import { normalizar } from '@/core/postulaciones/engine/busqueda';
import { aniosDe } from '@/core/repositorio/repo';
import { canonico, cargos, type Cargo } from './cargos';

/**
 * El plantel de un concurso: qué cargos pide y quién los ocupa.
 *
 * Se arma antes de decidir si se postula, que es cuando sirve saber de quién falta. Arranca de una
 * plantilla —para cada tipo de convocatoria el plantel se repite— y los especialistas, que son lo que
 * varía, se agregan pegando los requisitos de personal de las bases o a mano.
 */

export const ESTADOS_FILA = ['por_cubrir', 'propuesto', 'confirmado', 'descartado'] as const;
export type EstadoFila = (typeof ESTADOS_FILA)[number];
export const NOMBRE_ESTADO: Record<EstadoFila, string> = {
  por_cubrir: 'Por cubrir',
  propuesto: 'Propuesto',
  confirmado: 'Confirmado',
  descartado: 'Descartado',
};

export interface Fila {
  id: string;
  plantel_id: string;
  orden: number;
  cargo: string;
  perfil: string | null;
  anios_min: number | null;
  profesional_id: string | null;
  estado: EstadoFila;
  origen: 'plantilla' | 'requisitos' | 'manual';
  notas: string | null;
}

export interface Persona {
  id: string;
  nombres: string;
  profesion: string | null;
  colegiatura: string | null;
  dni: string | null;
  correo: string | null;
  telefono: string | null;
  cargo_habitual: string | null;
  anios: number;
}

export interface FilaConPersona extends Fila {
  persona: Persona | null;
  /** Lo que le falta a esa persona para el perfil pedido, dicho para leerlo. */
  reparos: string[];
}

export interface Plantel {
  id: string;
  proceso_id: string | null;
  nombre: string;
  plantilla_id: string | null;
  requisitos: string | null;
  creado_en: string;
}

const ahora = () => new Date().toISOString();
const vacio = (v: string | null | undefined) => (v ?? '').trim() || null;

function siguiente(db: DB, tabla: string, prefijo: string): string {
  const f = db.prepare(`SELECT id FROM ${tabla} ORDER BY id DESC LIMIT 1`).get() as { id: string } | undefined;
  const n = f ? Number(f.id.slice(prefijo.length + 1)) + 1 : 1;
  return `${prefijo}-${String(n).padStart(4, '0')}`;
}

// ------------------------------------------------------------------ personas

export function persona(db: DB, id: string): Persona | null {
  const p = db
    .prepare('SELECT id, nombres, profesion, colegiatura, dni, correo, telefono, cargo_habitual FROM rep_profesionales WHERE id = ?')
    .get(id) as Omit<Persona, 'anios'> | undefined;
  return p ? { ...p, anios: aniosDe(db, id) } : null;
}

/**
 * Las personas que podrían ocupar un cargo.
 *
 * Primero las que ya ocuparon ese cargo en una propuesta, después las que trabajan en la tipología
 * de la obra —quien armó carreteras antes de quien armó colegios—, y dentro de cada grupo las de más
 * años. Es una sugerencia de orden: nadie queda fuera de la lista.
 */
export function candidatos(db: DB, cargo: string, q = '', sector?: string | null): Persona[] {
  const lista = cargos(db);
  const todas = db
    .prepare('SELECT id, nombres, profesion, colegiatura, dni, correo, telefono, cargo_habitual, sectores FROM rep_profesionales WHERE disponible = 1 ORDER BY nombres')
    .all() as (Omit<Persona, 'anios'> & { sectores: string | null })[];
  const t = normalizar(q);
  const canon = canonico(lista, cargo);
  const mismoCargo = (p: { cargo_habitual: string | null }) => (canonico(lista, p.cargo_habitual) === canon ? 0 : 1);
  const mismaObra = (sectores: string | null) => (sector && (sectores ?? '').split(',').includes(sector) ? 0 : 1);
  return todas
    .filter((p) => !t || normalizar(`${p.nombres} ${p.profesion ?? ''} ${p.cargo_habitual ?? ''}`).includes(t))
    .map(({ sectores, ...p }) => ({ p: { ...p, anios: aniosDe(db, p.id) }, sectores }))
    .sort(
      (a, b) =>
        mismoCargo(a.p) - mismoCargo(b.p) ||
        mismaObra(a.sectores) - mismaObra(b.sectores) ||
        b.p.anios - a.p.anios ||
        a.p.nombres.localeCompare(b.p.nombres, 'es'),
    )
    .map((x) => x.p);
}

/**
 * Las personas que ya ocuparon este cargo: las que se propusieron para él o que tienen una obra
 * certificada en él. Es la lista corta que se ofrece al cubrir un puesto; el resto del repositorio
 * sigue a mano, pero aparte, para que elegir no sea recorrer a todos.
 */
export function sugeridosParaCargo(db: DB, cargo: string, sector?: string | null): Persona[] {
  const lista = cargos(db);
  const canon = canonico(lista, cargo);
  const conObra = new Set(
    (db.prepare('SELECT profesional_id, cargo FROM rep_experiencias WHERE profesional_id IS NOT NULL AND cargo IS NOT NULL').all() as {
      profesional_id: string;
      cargo: string;
    }[])
      .filter((e) => canonico(lista, e.cargo) === canon)
      .map((e) => e.profesional_id),
  );
  return candidatos(db, cargo, '', sector).filter((p) => canonico(lista, p.cargo_habitual) === canon || conObra.has(p.id));
}

/** La plantilla tipo de una tipología de obra, si la hay. Si hay varias, la más reciente. */
export function plantillaDeSector(db: DB, sector: string | null | undefined): string | null {
  if (!sector) return null;
  const r = db
    .prepare('SELECT id FROM plantel_plantillas WHERE sector = ? ORDER BY creado_en DESC LIMIT 1')
    .get(sector) as { id: string } | undefined;
  return r?.id ?? null;
}

/** Qué le falta a una persona para el perfil que pide la fila. Solo lo comprobable con lo registrado. */
export function reparos(lista: Cargo[], f: Fila, p: Persona | null): string[] {
  if (!p) return [];
  const r: string[] = [];
  if (f.anios_min != null && p.anios < f.anios_min) {
    r.push(`${p.anios.toLocaleString('es-PE')} de los ${f.anios_min.toLocaleString('es-PE')} años exigidos`);
  }
  if (!p.colegiatura) r.push('sin colegiatura registrada');
  if (!p.correo && !p.telefono) r.push('sin datos de contacto');
  if (p.cargo_habitual && canonico(lista, p.cargo_habitual) !== canonico(lista, f.cargo)) {
    r.push(`su cargo habitual es ${p.cargo_habitual.toLowerCase()}`);
  }
  return r;
}

// ------------------------------------------------------------------ planteles

export function plantelDe(db: DB, procesoId: string): Plantel | null {
  return (db.prepare('SELECT * FROM planteles WHERE proceso_id = ? ORDER BY creado_en DESC LIMIT 1').get(procesoId) as Plantel | undefined) ?? null;
}

export function filas(db: DB, plantelId: string): FilaConPersona[] {
  const lista = cargos(db);
  const fs = db.prepare('SELECT * FROM plantel_filas WHERE plantel_id = ? ORDER BY orden, id').all(plantelId) as Fila[];
  return fs.map((f) => {
    const p = f.profesional_id ? persona(db, f.profesional_id) : null;
    return { ...f, persona: p, reparos: reparos(lista, f, p) };
  });
}

export function crearPlantel(db: DB, d: { proceso_id?: string | null; nombre: string; plantilla_id?: string | null }, usuario: string | null): string {
  const id = siguiente(db, 'planteles', 'PLA');
  db.prepare('INSERT INTO planteles (id, proceso_id, nombre, plantilla_id, creado_en, creado_por) VALUES (?, ?, ?, ?, ?, ?)').run(
    id,
    d.proceso_id ?? null,
    d.nombre.trim(),
    d.plantilla_id ?? null,
    ahora(),
    usuario,
  );
  if (d.plantilla_id) aplicarPlantilla(db, id, d.plantilla_id);
  return id;
}

/** Trae los cargos fijos de una plantilla, con la persona que suele ocuparlos. */
export function aplicarPlantilla(db: DB, plantelId: string, plantillaId: string): number {
  const cs = db.prepare('SELECT cargo, profesional_id, notas FROM plantel_plantilla_cargos WHERE plantilla_id = ? ORDER BY orden').all(plantillaId) as {
    cargo: string;
    profesional_id: string | null;
    notas: string | null;
  }[];
  let n = 0;
  for (const c of cs) {
    agregarFila(db, plantelId, { cargo: c.cargo, profesional_id: c.profesional_id, notas: c.notas, origen: 'plantilla' });
    n++;
  }
  return n;
}

export function agregarFila(
  db: DB,
  plantelId: string,
  d: { cargo: string; perfil?: string | null; anios_min?: number | null; profesional_id?: string | null; notas?: string | null; origen?: Fila['origen'] },
): string {
  const id = siguiente(db, 'plantel_filas', 'PLF');
  const max = (db.prepare('SELECT IFNULL(MAX(orden), 0) m FROM plantel_filas WHERE plantel_id = ?').get(plantelId) as { m: number }).m;
  db.prepare(
    `INSERT INTO plantel_filas (id, plantel_id, orden, cargo, perfil, anios_min, profesional_id, estado, origen, notas)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    plantelId,
    max + 10,
    canonico(cargos(db), d.cargo) ?? d.cargo.trim(),
    vacio(d.perfil),
    d.anios_min ?? null,
    d.profesional_id ?? null,
    d.profesional_id ? 'propuesto' : 'por_cubrir',
    d.origen ?? 'manual',
    vacio(d.notas),
  );
  return id;
}

export function asignar(db: DB, filaId: string, profesionalId: string | null) {
  db.prepare('UPDATE plantel_filas SET profesional_id = ?, estado = ? WHERE id = ?').run(profesionalId, profesionalId ? 'propuesto' : 'por_cubrir', filaId);
}

export function cambiarEstado(db: DB, filaId: string, estado: EstadoFila) {
  db.prepare('UPDATE plantel_filas SET estado = ? WHERE id = ?').run(estado, filaId);
}

export function editarFila(db: DB, filaId: string, d: { cargo?: string; perfil?: string | null; anios_min?: number | null; notas?: string | null }) {
  db.prepare('UPDATE plantel_filas SET cargo = COALESCE(?, cargo), perfil = ?, anios_min = ?, notas = ? WHERE id = ?').run(
    d.cargo ? (canonico(cargos(db), d.cargo) ?? d.cargo.trim()) : null,
    vacio(d.perfil),
    d.anios_min ?? null,
    vacio(d.notas),
    filaId,
  );
}

export const quitarFila = (db: DB, filaId: string) => db.prepare('DELETE FROM plantel_filas WHERE id = ?').run(filaId);

// ------------------------------------------------------------------ plantillas

export interface Plantilla {
  id: string;
  nombre: string;
  notas: string | null;
  cargos: number;
}

export function plantillas(db: DB): Plantilla[] {
  return db
    .prepare(
      `SELECT p.id, p.nombre, p.notas, (SELECT COUNT(*) FROM plantel_plantilla_cargos c WHERE c.plantilla_id = p.id) AS cargos
       FROM plantel_plantillas p ORDER BY p.nombre`,
    )
    .all() as Plantilla[];
}

/**
 * Guarda la parte fija de un plantel ya armado como plantilla. Nace de un plantel real, no de un
 * formulario de configuración: así existe de verdad en vez de quedar vacía esperando que alguien la llene.
 */
export function guardarComoPlantilla(db: DB, plantelId: string, nombre: string, usuario: string | null): string {
  const id = siguiente(db, 'plantel_plantillas', 'PLT');
  db.prepare('INSERT INTO plantel_plantillas (id, nombre, creado_en, creado_por) VALUES (?, ?, ?, ?)').run(id, nombre.trim(), ahora(), usuario);
  const fs = db.prepare(`SELECT cargo, profesional_id, notas FROM plantel_filas WHERE plantel_id = ? AND estado <> 'descartado' ORDER BY orden`).all(plantelId) as {
    cargo: string;
    profesional_id: string | null;
    notas: string | null;
  }[];
  const ins = db.prepare('INSERT INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES (?, ?, ?, ?, ?, ?)');
  fs.forEach((f, i) => ins.run(`${id.replace('PLT', 'PTC')}-${i}`, id, (i + 1) * 10, f.cargo, f.profesional_id, f.notas));
  return id;
}
