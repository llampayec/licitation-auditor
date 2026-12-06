import type { DB } from '@/lib/db';
import { raizNomenclatura } from '@/core/cartera/engine/lifecycle';
import { CAMPOS_EQUIPO, CAMPOS_SEACE, CAMPOS_CALCULADOS, type Hito, type Proceso, type TipoHistorial } from './schema';
import type { FeriadoConfig } from './configuracion';

export const ahoraISO = (): string => new Date().toISOString();

/** Intento de escribir un campo que no pertenece a quien escribe. Las rutas lo traducen a 403. */
export class ErrorPropiedad extends Error {
  constructor(public readonly campos: string[]) {
    super(`Campos no editables: ${campos.join(', ')}`);
  }
}

export interface EntradaHistorial {
  ejecucion_id?: string | null;
  autor: string;
  proceso_id: string | null;
  campo?: string | null;
  valor_anterior?: unknown;
  valor_nuevo?: unknown;
  tipo: TipoHistorial;
}

const texto = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

export function registrarHistorial(db: DB, e: EntradaHistorial): void {
  db.prepare(
    `INSERT INTO historial (fecha, ejecucion_id, autor, proceso_id, campo, valor_anterior, valor_nuevo, tipo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(ahoraISO(), e.ejecucion_id ?? null, e.autor, e.proceso_id, e.campo ?? null, texto(e.valor_anterior), texto(e.valor_nuevo), e.tipo);
}

export function obtenerProceso(db: DB, id: string): Proceso | undefined {
  return db.prepare('SELECT * FROM procesos WHERE id = ?').get(id) as Proceso | undefined;
}

const plana = (t: string | null | undefined): string =>
  (t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

/** El buscador del SEACE y el OCDS escriben la misma entidad distinto («Sede Central» / «SEDE CENTRAL»). */
function entidadCoincide(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = plana(a);
  const y = plana(b);
  return !x || !y || x === y || x.includes(y) || y.includes(x);
}

export type BusquedaProceso =
  | { tipo: 'UNO'; proceso: Proceso }
  | { tipo: 'VARIOS'; entidades: string[] }
  | { tipo: 'NINGUNO' };

/**
 * El proceso de la cartera con esa nomenclatura.
 *
 * Desde que la cartera recibe todo el radar, dos municipalidades distintas pueden tener la misma
 * nomenclatura («AS-SM-1-2026-MDX-1»). La entidad, cuando se conoce, desempata; si aun así quedan
 * varios, no se elige uno: quien llama dice cuáles son y la persona decide.
 */
export function buscarProceso(db: DB, nomenclatura: string, entidad?: string | null): BusquedaProceso {
  const todos = db.prepare('SELECT * FROM procesos WHERE nomenclatura = ? ORDER BY id').all(nomenclatura.trim()) as Proceso[];
  const candidatos = todos.filter((p) => entidadCoincide(p.entidad, entidad));
  if (candidatos.length === 0) return { tipo: 'NINGUNO' };
  if (candidatos.length === 1) return { tipo: 'UNO', proceso: candidatos[0]! };
  return { tipo: 'VARIOS', entidades: [...new Set(candidatos.map((p) => p.entidad ?? '(sin entidad)'))] };
}

/** Atajo de buscarProceso: el proceso sólo cuando hay uno. Ante varios devuelve undefined. */
export function procesoPorNomenclatura(db: DB, nomenclatura: string, entidad?: string | null): Proceso | undefined {
  const r = buscarProceso(db, nomenclatura, entidad);
  return r.tipo === 'UNO' ? r.proceso : undefined;
}

/** Hay en la cartera algún proceso con esa nomenclatura, de la entidad que sea. */
export function hayProcesoConNomenclatura(db: DB, nomenclatura: string, entidad?: string | null): boolean {
  return buscarProceso(db, nomenclatura, entidad).tipo !== 'NINGUNO';
}

/**
 * El proceso de esa entidad cuya nomenclatura comparte raíz, sea cual sea el número de convocatoria.
 *
 * Una reconvocatoria tras un desierto cambia el sufijo -n por -n+1 y sigue siendo el mismo proceso.
 * Cruzar por nomenclatura exacta la trata como hallazgo nuevo; cruzar por raíz la reconoce.
 */
export function procesoPorRaiz(db: DB, raiz: string, entidad: string | null): Proceso | undefined {
  const candidatos = db
    .prepare('SELECT * FROM procesos WHERE nomenclatura IS NOT NULL')
    .all() as Proceso[];
  return candidatos.find(
    (p) => raizNomenclatura(String(p.nomenclatura)) === raiz && mismaEntidad(p.entidad, entidad),
  );
}

/**
 * Si dos registros son de la misma entidad.
 *
 * La entidad desambigua, pero sólo cuando las dos partes la traen: la nomenclatura no es única en
 * el país y sin entidad no se puede distinguir a cinco municipalidades que comparten código. Si
 * falta en alguno de los dos lados, decide la raíz sola. Es un caso degenerado —uno de 130 procesos
 * al 5/12/2026— y errar aquí hacia el cruce es preferible a dejar entrar como hallazgo nuevo algo
 * que GBO ya tiene en la cartera.
 */
export function mismaEntidad(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = (a ?? '').trim();
  const y = (b ?? '').trim();
  return !x || !y ? true : x === y;
}

export function hitosDe(db: DB, procesoId: string): Hito[] {
  return db.prepare('SELECT * FROM hitos WHERE proceso_id = ? ORDER BY id').all(procesoId) as Hito[];
}

export function historialDe(db: DB, procesoId: string) {
  return db.prepare('SELECT * FROM historial WHERE proceso_id = ? ORDER BY id DESC').all(procesoId);
}

function siguienteId(db: DB): string {
  const fila = db.prepare(`SELECT MAX(CAST(SUBSTR(id, 5) AS INTEGER)) AS n FROM procesos`).get() as { n: number | null };
  return `PRO-${String((fila.n ?? 0) + 1).padStart(4, '0')}`;
}

export interface NuevoProceso {
  nomenclatura?: string | null;
  origen: 'SEACE' | 'MANUAL';
  portal?: string | null;
  linea: string | null;
  cliente?: string | null;
  responsable_id?: string | null;
  experiencia_requerida?: string | null;
  observaciones?: string | null;
  enlace_bases?: string | null;
  decision?: Proceso['decision'];
  origen_migracion?: string | null;
  // Datos iniciales de la fuente (si se consultaron al registrar)
  entidad?: string | null;
  objeto?: string | null;
  tipo?: string | null;
  valor_referencial?: number | null;
  moneda?: string | null;
  ocid?: string | null;
}

/** Crea un proceso y registra el ALTA (o MIGRACION) en el historial. Debe llamarse dentro de una transacción. */
export function crearProceso(db: DB, p: NuevoProceso, autor: string, tipoHistorial: TipoHistorial = 'ALTA'): string {
  const id = siguienteId(db);
  const ahora = ahoraISO();
  db.prepare(
    `INSERT INTO procesos (id, nomenclatura, origen, portal, ocid, entidad, objeto, tipo, valor_referencial, moneda,
       linea, cliente, decision, responsable_id, experiencia_requerida, observaciones, enlace_bases,
       origen_migracion, verificado, creado_en, creado_por, actualizado_en)
     VALUES (@id, @nomenclatura, @origen, @portal, @ocid, @entidad, @objeto, @tipo, @valor_referencial, @moneda,
       @linea, @cliente, @decision, @responsable_id, @experiencia_requerida, @observaciones, @enlace_bases,
       @origen_migracion, @verificado, @ahora, @autor, @ahora)`,
  ).run({
    id,
    nomenclatura: p.nomenclatura?.trim() || null,
    origen: p.origen,
    portal: p.portal ?? null,
    ocid: p.ocid ?? null,
    entidad: p.entidad ?? null,
    objeto: p.objeto ?? null,
    tipo: p.tipo ?? null,
    valor_referencial: p.valor_referencial ?? null,
    moneda: p.moneda ?? null,
    linea: p.linea ?? null,
    cliente: p.cliente ?? null,
    decision: p.decision ?? 'POR_REVISAR',
    responsable_id: p.responsable_id ?? null,
    experiencia_requerida: p.experiencia_requerida ?? null,
    observaciones: p.observaciones ?? null,
    enlace_bases: p.enlace_bases ?? null,
    origen_migracion: p.origen_migracion ?? null,
    verificado: p.ocid ? 'SI' : 'NO',
    ahora,
    autor,
  });
  registrarHistorial(db, { autor, proceso_id: id, campo: 'nomenclatura', valor_nuevo: p.nomenclatura ?? p.portal, tipo: tipoHistorial });
  return id;
}

/**
 * Edición de campos del equipo desde el tablero. Rechaza, antes de escribir nada, cualquier campo
 * que no sea del equipo. Cada valor que cambia queda en el historial con el usuario.
 */
export function editarEquipo(db: DB, procesoId: string, cambios: Record<string, unknown>, usuarioId: string): number {
  const ajenos = Object.keys(cambios).filter((k) => !(CAMPOS_EQUIPO as readonly string[]).includes(k));
  if (ajenos.length) throw new ErrorPropiedad(ajenos);
  return db.transaction(() => {
    const actual = obtenerProceso(db, procesoId);
    if (!actual) throw new Error(`No existe el proceso ${procesoId}`);
    let n = 0;
    for (const [campo, valor] of Object.entries(cambios)) {
      const anterior = actual[campo as keyof Proceso];
      if (texto(anterior) === texto(valor)) continue;
      db.prepare(`UPDATE procesos SET ${campo} = ?, actualizado_en = ? WHERE id = ?`).run(valor ?? null, ahoraISO(), procesoId);
      registrarHistorial(db, { autor: usuarioId, proceso_id: procesoId, campo, valor_anterior: anterior, valor_nuevo: valor, tipo: 'EDICION' });
      n++;
    }
    return n;
  })();
}

/** Escritura interna del sistema sobre campos de la fuente o calculados. Nunca acepta campos del equipo. */
export function escribirSistema(db: DB, procesoId: string, valores: Record<string, unknown>): void {
  const permitidos = [...CAMPOS_SEACE, ...CAMPOS_CALCULADOS] as readonly string[];
  const ajenos = Object.keys(valores).filter((k) => !permitidos.includes(k));
  if (ajenos.length) throw new ErrorPropiedad(ajenos);
  const claves = Object.keys(valores);
  if (!claves.length) return;
  db.prepare(`UPDATE procesos SET ${claves.map((k) => `${k} = @${k}`).join(', ')}, actualizado_en = @_ahora WHERE id = @_id`).run({
    ...valores,
    _ahora: ahoraISO(),
    _id: procesoId,
  });
}

export type { FeriadoConfig };
