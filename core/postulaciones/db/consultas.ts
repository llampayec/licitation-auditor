import type { DB } from '@/lib/db';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import type { ItemChecklist } from '@/core/postulaciones/checklist';
import { PASOS_CHECKLIST, type Oportunidad, type Postulacion } from './schema';
import { condicionVista, esVista, ordenPorMonto, POR_PAGINA, VISTAS, type VistaRadar } from '../engine/radar';

/** Consultas de solo lectura del módulo de postulaciones. Todo el SQL de las pantallas vive aquí. */

export interface FilaOportunidad extends Oportunidad {
  criterio_nombre: string | null;
  decidida_por_nombre: string | null;
}

export interface FiltrosBandeja {
  estado?: string; // 'pendientes' (por defecto) | 'decididas'
  /** Vista del radar (engine/radar.ts); por defecto, el radar principal. */
  vista?: string;
  /** CONSULTORIA | EJECUCION | OTRO, el rol guardado por el clasificador. */
  rol?: string;
  /** Sector guardado, con el nombre del prompt (SECTORES_RADAR). */
  sector?: string;
  criterio?: string;
  /** Cuándo entró: hoy, ayer o en los últimos 7 días (hoy incluido). Es el «ver lista» del Centro. */
  detectada?: string;
  pagina?: string;
}

export const DETECTADAS = [
  { clave: 'hoy', nombre: 'Detectadas hoy' },
  { clave: 'ayer', nombre: 'Detectadas ayer' },
  { clave: '7d', nombre: 'Detectadas en 7 días' },
] as const;
export type Detectada = (typeof DETECTADAS)[number]['clave'];
export const esDetectada = (v: unknown): v is Detectada => DETECTADAS.some((d) => d.clave === v);

const menosDias = (f: string, n: number) => {
  const d = new Date(`${f}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

/** La condición de los filtros, sin el rol: el rol se cuenta aparte para las pestañas. */
function condicionBandeja(f: FiltrosBandeja, conRol: boolean): { where: string; params: Record<string, string> } {
  const cond = [
    f.estado === 'decididas' ? `o.estado IN ('EN_CARTERA','DESCARTADA')` : condicionVista(esVista(f.vista) ? f.vista : 'radar'),
  ];
  const params: Record<string, string> = {};
  if (f.sector) {
    cond.push(f.sector === 'SIN_SECTOR' ? 'o.sector IS NULL' : 'o.sector = @sector');
    if (f.sector !== 'SIN_SECTOR') params.sector = f.sector;
  }
  if (f.criterio) {
    cond.push('o.criterio_id = @criterio');
    params.criterio = f.criterio;
  }
  if (esDetectada(f.detectada)) {
    // `detectada_en` está en UTC; el día que cuenta es el de Lima.
    const hoy = hoyLima();
    cond.push(`date(o.detectada_en, '-5 hours') ${f.detectada === '7d' ? '>=' : '='} @detectada`);
    params.detectada = f.detectada === 'hoy' ? hoy : f.detectada === 'ayer' ? menosDias(hoy, 1) : menosDias(hoy, 6);
  }
  if (conRol && f.rol) {
    cond.push("COALESCE(o.rol, 'OTRO') = @rol");
    params.rol = f.rol;
  }
  return { where: cond.join(' AND '), params };
}

export function paginaDe(f: FiltrosBandeja): number {
  const n = Number(f.pagina);
  return Number.isInteger(n) && n > 1 ? n : 1;
}

/**
 * Una página de la bandeja. Lo pendiente va por monto, de mayor a menor (decisión de Willy, ver
 * engine/radar.ts); lo decidido, de lo más reciente a lo más antiguo, porque es un registro.
 */
export function bandejaOportunidades(db: DB, f: FiltrosBandeja = {}): FilaOportunidad[] {
  const { where, params } = condicionBandeja(f, true);
  const orden = f.estado === 'decididas' ? 'o.decidida_en DESC, o.id' : ordenPorMonto('o');
  return db
    .prepare(
      `SELECT o.*, c.nombre AS criterio_nombre, u.nombre AS decidida_por_nombre
       FROM oportunidades o
       LEFT JOIN criterios_busqueda c ON c.id = o.criterio_id
       LEFT JOIN users u ON u.id = o.decidida_por
       WHERE ${where}
       ORDER BY ${orden}
       LIMIT ${POR_PAGINA} OFFSET ${(paginaDe(f) - 1) * POR_PAGINA}`,
    )
    .all(params) as FilaOportunidad[];
}

export interface CuentaBandeja {
  nuevas: number;
  enCartera: number;
  descartadas: number;
  /** Filas sin decidir en cada vista del radar; suman `nuevas`. */
  vistas: Record<VistaRadar, number>;
  /** Por rol, dentro de la vista y el sector elegidos. */
  roles: Record<'CONSULTORIA' | 'EJECUCION' | 'OTRO', number>;
  /** Lo que cumple todos los filtros: lo que se pagina. */
  total: number;
}

export function contarBandeja(db: DB, f: FiltrosBandeja = {}): CuentaBandeja {
  const q = (estado: string) =>
    (db.prepare('SELECT COUNT(*) n FROM oportunidades WHERE estado = ?').get(estado) as { n: number }).n;
  const vistas = Object.fromEntries(
    VISTAS.map((v) => [v.clave, (db.prepare(`SELECT COUNT(*) n FROM oportunidades o WHERE ${condicionVista(v.clave)}`).get() as { n: number }).n]),
  ) as Record<VistaRadar, number>;
  const { where, params } = condicionBandeja(f, false);
  const roles = { CONSULTORIA: 0, EJECUCION: 0, OTRO: 0 };
  for (const r of db.prepare(`SELECT COALESCE(o.rol, 'OTRO') rol, COUNT(*) n FROM oportunidades o WHERE ${where} GROUP BY 1`).all(params) as { rol: keyof typeof roles; n: number }[])
    roles[r.rol] = (roles[r.rol] ?? 0) + r.n;
  const total = f.rol ? (roles[f.rol as keyof typeof roles] ?? 0) : roles.CONSULTORIA + roles.EJECUCION + roles.OTRO;
  return { nuevas: q('NUEVA'), enCartera: q('EN_CARTERA'), descartadas: q('DESCARTADA'), vistas, roles, total };
}

// ---------------------------------------------------------------- lista de tareas de una propuesta

export interface ParteLista {
  /** El paso donde cuelgan estas tareas; no se muestra. */
  numero: number;
  items: ItemChecklist[];
}

/**
 * La lista de tareas de la propuesta de una convocatoria, en árbol (cada título seguido de sus
 * tareas), repartida en las partes donde se guarda. Null si la convocatoria no tiene propuesta.
 */
export function listaDeTareas(db: DB, procesoId: string): { postulacion: Postulacion; partes: ParteLista[] } | null {
  const post = db.prepare('SELECT * FROM postulaciones WHERE proceso_id = ?').get(procesoId) as Postulacion | undefined;
  if (!post) return null;
  const filas = db
    .prepare(
      `SELECT a.id, pp.numero, a.nombre, a.hecha_en, a.opcional, a.no_aplica_en, a.padre_id,
              a.catalogo_id IS NOT NULL AS del_checklist, u.nombre AS hecha_por,
              EXISTS (SELECT 1 FROM actividades h WHERE h.padre_id = a.id) AS es_titulo
       FROM actividades a
         JOIN pasos_postulacion pp ON pp.id = a.paso_id
         LEFT JOIN users u ON u.id = a.hecha_por
       WHERE pp.postulacion_id = ? AND pp.numero IN (${PASOS_CHECKLIST.join(', ')})
       ORDER BY pp.numero, a.orden, a.id`,
    )
    .all(post.id) as {
    id: number;
    numero: number;
    nombre: string;
    hecha_en: string | null;
    hecha_por: string | null;
    opcional: number;
    no_aplica_en: string | null;
    del_checklist: number;
    padre_id: number | null;
    es_titulo: number;
  }[];
  const item = (a: (typeof filas)[number]): ItemChecklist => ({
    id: a.id,
    nombre: a.nombre,
    hecha_en: a.hecha_en,
    hecha_por: a.hecha_por,
    delChecklist: !!a.del_checklist,
    opcional: !!a.opcional,
    no_aplica_en: a.no_aplica_en,
    padreId: a.padre_id,
    esTitulo: !!a.es_titulo,
  });
  const partes = PASOS_CHECKLIST.map((numero) => {
    const del = filas.filter((a) => a.numero === numero);
    return {
      numero,
      items: del.filter((a) => a.padre_id === null).flatMap((t) => [item(t), ...del.filter((h) => h.padre_id === t.id).map(item)]),
    };
  });
  return { postulacion: post, partes };
}

/** Cuántas tareas hay y cuántas están hechas, sin contar títulos, las que no aplican ni las «si aplica» sin tocar. */
export function avanceDeLaLista(partes: ParteLista[]): { total: number; hechas: number } {
  const vivas = partes.flatMap((p) => p.items).filter((a) => !a.esTitulo && !a.no_aplica_en && !(a.opcional && !a.hecha_en));
  return { total: vivas.length, hechas: vivas.filter((a) => a.hecha_en).length };
}

// ---------------------------------------------------------------- antecedentes con la entidad

const normalizarEntidad = (e: string | null) => (e ?? '').toUpperCase().replace(/\s+SEDE CENTRAL\s*$/, '').replace(/\s+/g, ' ').trim();

export interface AntecedenteEntidad {
  proceso_id: string;
  nomenclatura: string | null;
  objeto: string | null;
  decision: string;
  cerrado_en: string | null;
  resultado: string | null;
  monto_adjudicado: number | null;
  presentacion: string | null;
}

/**
 * Cómo le fue a GBO con esa entidad: las convocatorias suyas para las que GBO preparó propuesta, en
 * preparación o ya presentadas. Junta los datos; no opina sobre si conviene presentarse.
 */
export function antecedentesEntidad(db: DB, o: Oportunidad) {
  const clave = normalizarEntidad(o.entidad);
  const antecedentes = (
    db
      .prepare(
        `SELECT pr.id AS proceso_id, pr.nomenclatura, pr.objeto, pr.entidad, pr.decision, pr.cerrado_en, po.resultado, po.monto_adjudicado,
                (SELECT fecha FROM hitos h WHERE h.proceso_id = pr.id AND h.tipo = 'PRESENTACION') AS presentacion
         FROM procesos pr LEFT JOIN postulaciones po ON po.proceso_id = pr.id
         WHERE pr.decision IN ('PARTICIPAR', 'PRESENTADO')
         ORDER BY presentacion DESC`,
      )
      .all() as (AntecedenteEntidad & { entidad: string | null })[]
  ).filter((a) => clave !== '' && normalizarEntidad(a.entidad) === clave && a.proceso_id !== o.proceso_id);
  const ganadas = antecedentes.filter((a) => a.resultado === 'GANO').length;
  const noGanadas = antecedentes.filter((a) => a.resultado && a.resultado !== 'GANO').length;
  return { antecedentes, ganadas, noGanadas };
}
