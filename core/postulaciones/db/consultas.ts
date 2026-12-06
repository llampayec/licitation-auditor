import type { DB } from '@/lib/db';
import { diasHabiles, hoyLima } from '@/core/cartera/engine/deadlines';
import { diasEnCancha, pasoMasLento, periodo, tiempoTotal } from '../engine/tiempos';
import { catalogoPasos, puntosDelCatalogo } from './repo';
import type { Oportunidad, PasoCatalogo, PasoPostulacion, Postulacion } from './schema';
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

export interface FilaPostulacion {
  postulacion: Postulacion;
  proceso: {
    id: string;
    nomenclatura: string | null;
    entidad: string | null;
    objeto: string | null;
    linea: string | null;
    valor_referencial: number | null;
    moneda: string | null;
    decision: string;
  };
  presentacion: string | null;
  faltan: number | null;
  pasos: (PasoPostulacion & { dias: number | null })[];
  masLento: { numero: number; dias: number | null; nombre: string; responsable: string } | null;
  total: number | null;
  periodo: 'ANTES' | 'DESPUES' | 'SIN_DECIDIR';
}

export interface FiltrosPostulaciones {
  vista?: string; // 'marcha' (por defecto: en curso) | 'historial' (terminadas) | 'sin_decidir' | 'todas'
  responsable?: string;
  cliente?: string;
  paso?: string;
  periodo?: string;
}

/** Una postulación está en marcha desde que GBO decide postular; antes solo hay una evaluación. */
const CON_DECISION = `('EN_PREPARACION','PRESENTADA','GANADA','NO_GANADA')`;

/** Nombre a mostrar del responsable de un paso: la persona asignada o el rol propuesto. */
export function responsableDe(
  paso: PasoPostulacion,
  cat: PasoCatalogo,
  nombres: Map<string, string> = new Map(),
): string {
  return (
    paso.responsable_nombre ??
    (paso.responsable_id ? nombres.get(paso.responsable_id) : null) ??
    cat.responsable_propuesto ??
    'Por definir'
  );
}

export function listarPostulaciones(
  db: DB,
  f: FiltrosPostulaciones,
  hoy: string,
  feriados: ReadonlySet<string>,
  fechaCorte: string,
): FilaPostulacion[] {
  const cond: string[] = [];
  const params: Record<string, string> = {};
  // Por defecto, las postulaciones en las que GBO ya decidió participar: son las que tienen
  // preparación que seguir o resultado que medir (decisión 39).
  if (!f.vista || f.vista === 'marcha' || f.vista === 'historial') cond.push(`po.situacion IN ${CON_DECISION}`);
  else if (f.vista === 'sin_decidir') cond.push(`po.situacion NOT IN ${CON_DECISION}`);
  if (f.cliente) {
    cond.push('po.cliente_postor = @cliente');
    params.cliente = f.cliente;
  }
  const filas = db
    .prepare(
      `SELECT po.*, p.nomenclatura, p.entidad, p.objeto, p.linea, p.valor_referencial, p.moneda, p.decision,
              (SELECT h.fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') AS presentacion
       FROM postulaciones po JOIN procesos p ON p.id = po.proceso_id
       ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''}
       ORDER BY presentacion IS NULL, presentacion, p.nomenclatura`,
    )
    .all(params) as (Postulacion & Record<string, never>)[];

  const catalogo = new Map(catalogoPasos(db).map((c) => [c.numero, c]));
  const nombres = new Map(
    (db.prepare('SELECT id, nombre FROM users').all() as { id: string; nombre: string }[]).map((u) => [u.id, u.nombre]),
  );
  const todos = db.prepare('SELECT * FROM pasos_postulacion ORDER BY numero').all() as PasoPostulacion[];
  const porPost = new Map<string, PasoPostulacion[]>();
  for (const p of todos) porPost.set(p.postulacion_id, [...(porPost.get(p.postulacion_id) ?? []), p]);

  const salida: FilaPostulacion[] = [];
  for (const fila of filas) {
    const f2 = fila as unknown as Postulacion & {
      nomenclatura: string | null;
      entidad: string | null;
      objeto: string | null;
      linea: string | null;
      valor_referencial: number | null;
      moneda: string | null;
      decision: string;
      presentacion: string | null;
    };
    const pasos = (porPost.get(f2.id) ?? []).map((p) => ({ ...p, dias: diasEnCancha(p, hoy, feriados) }));
    // En curso: se prepara o se espera el resultado; si ganó, mientras quede un paso empezado sin terminar.
    // Terminada (historial): no ganó, o ganó y ya cerró todo lo que empezó.
    const enCurso =
      f2.situacion === 'EN_PREPARACION' ||
      f2.situacion === 'PRESENTADA' ||
      (f2.situacion === 'GANADA' && pasos.some((p) => p.estado === 'EN_CURSO'));
    if (!f.vista || f.vista === 'marcha') {
      if (!enCurso) continue;
    } else if (f.vista === 'historial' && enCurso) continue;
    if (
      f.responsable &&
      !pasos.some((p) => {
        const cat = catalogo.get(p.numero);
        return p.estado === 'EN_CURSO' && cat && responsableDe(p, cat, nombres) === f.responsable;
      })
    )
      continue;
    if (f.paso && !pasos.some((p) => p.estado === 'EN_CURSO' && String(p.numero) === f.paso)) continue;
    const per = periodo(f2, fechaCorte);
    if (f.periodo && per !== f.periodo) continue;
    const lento = pasoMasLento(pasos, hoy, feriados);
    const cat = lento ? catalogo.get(lento.numero) : undefined;
    salida.push({
      postulacion: f2,
      proceso: {
        id: f2.proceso_id,
        nomenclatura: f2.nomenclatura,
        entidad: f2.entidad,
        objeto: f2.objeto,
        linea: f2.linea,
        valor_referencial: f2.valor_referencial,
        moneda: f2.moneda,
        decision: f2.decision,
      },
      presentacion: f2.presentacion,
      faltan: f2.presentacion && f2.presentacion >= hoy ? diasHabiles(hoy, f2.presentacion, feriados) : null,
      pasos,
      masLento:
        lento && cat
          ? { numero: lento.numero, dias: lento.dias, nombre: cat.nombre, responsable: responsableDe(lento, cat, nombres) }
          : null,
      total: tiempoTotal(f2, pasos, hoy, feriados),
      periodo: per,
    });
  }
  return salida;
}

export interface DetallePaso {
  paso: PasoPostulacion;
  catalogo: PasoCatalogo;
  dias: number | null;
  responsable: string;
  puntos: { orden: number; nombre: string; marcado_en: string | null; marcado_por: string | null }[];
  actividades: {
    id: number;
    nombre: string;
    fecha_limite: string | null;
    hecha_en: string | null;
    hecha_por: string | null;
    delChecklist: boolean;
    opcional: boolean;
    no_aplica_en: string | null;
    /** Null en los títulos; el id del título en las tareas que cuelgan de él. */
    padreId: number | null;
    /** Un título es un encabezado: no se tilda, su avance es el de sus hijos. */
    esTitulo: boolean;
  }[];
}

export function detallePostulacion(db: DB, procesoId: string, hoy: string, feriados: ReadonlySet<string>) {
  const post = db.prepare('SELECT * FROM postulaciones WHERE proceso_id = ?').get(procesoId) as Postulacion | undefined;
  if (!post) return null;
  const nombres = new Map(
    (db.prepare('SELECT id, nombre FROM users').all() as { id: string; nombre: string }[]).map((u) => [u.id, u.nombre]),
  );
  const pasos = db
    .prepare('SELECT * FROM pasos_postulacion WHERE postulacion_id = ? ORDER BY numero')
    .all(post.id) as PasoPostulacion[];
  const marcas = db
    .prepare(
      `SELECT pc.paso_id, pc.orden, pc.marcado_en, u.nombre AS persona
       FROM puntos_control pc LEFT JOIN users u ON u.id = pc.marcado_por ORDER BY pc.orden`,
    )
    .all() as { paso_id: number; orden: number; marcado_en: string; persona: string | null }[];
  const acts = db
    .prepare(
      `SELECT a.id, a.paso_id, a.nombre, a.fecha_limite, a.hecha_en, a.opcional, a.no_aplica_en, a.padre_id, a.orden,
              a.catalogo_id IS NOT NULL AS del_checklist, u.nombre AS hecha_por,
              EXISTS (SELECT 1 FROM actividades h WHERE h.padre_id = a.id) AS es_titulo
       FROM actividades a
         LEFT JOIN users u ON u.id = a.hecha_por
       ORDER BY a.orden, a.id`,
    )
    .all() as {
    id: number;
    paso_id: number;
    nombre: string;
    fecha_limite: string | null;
    hecha_en: string | null;
    hecha_por: string | null;
    opcional: number;
    no_aplica_en: string | null;
    del_checklist: number;
    padre_id: number | null;
    orden: number;
    es_titulo: number;
  }[];
  const catalogo = new Map(catalogoPasos(db).map((c) => [c.numero, c]));
  const detalle: DetallePaso[] = pasos.map((p) => {
    const cat = catalogo.get(p.numero)!;
    const nombresPuntos = puntosDelCatalogo(cat);
    return {
      paso: p,
      catalogo: cat,
      dias: diasEnCancha(p, hoy, feriados),
      responsable: responsableDe(p, cat, nombres),
      // En árbol: cada título seguido de sus tareas, y las sueltas al final de su nivel.
      actividades: (() => {
        const del = acts.filter((a) => a.paso_id === p.id);
        const comun = (a: (typeof del)[number]) => ({
          ...a,
          delChecklist: !!a.del_checklist,
          opcional: !!a.opcional,
          padreId: a.padre_id,
          esTitulo: !!a.es_titulo,
        });
        return del
          .filter((a) => a.padre_id === null)
          .flatMap((t) => [comun(t), ...del.filter((h) => h.padre_id === t.id).map(comun)]);
      })(),
      puntos: nombresPuntos.map((nombre, i) => {
        const m = marcas.find((x) => x.paso_id === p.id && x.orden === i + 1);
        return { orden: i + 1, nombre, marcado_en: m?.marcado_en ?? null, marcado_por: m?.persona ?? null };
      }),
    };
  });
  return { postulacion: post, pasos: detalle, total: tiempoTotal(post, pasos, hoy, feriados) };
}

/** Datos para la exportación a Excel (R8). */
export function datosExportacion(db: DB, hoy: string, feriados: ReadonlySet<string>, fechaCorte: string) {
  const postulaciones = listarPostulaciones(db, { vista: 'todas' }, hoy, feriados, fechaCorte);
  const oportunidades = db
    .prepare(
      `SELECT o.*, c.nombre AS criterio_nombre, u.nombre AS decidida_por_nombre
       FROM oportunidades o LEFT JOIN criterios_busqueda c ON c.id = o.criterio_id
       LEFT JOIN users u ON u.id = o.decidida_por ORDER BY o.detectada_en, o.id`,
    )
    .all() as FilaOportunidad[];
  const puntos = db
    .prepare(
      `SELECT p.nomenclatura, pp.numero, pc.orden, pc.marcado_en, u.nombre AS persona
       FROM puntos_control pc
       JOIN pasos_postulacion pp ON pp.id = pc.paso_id
       JOIN postulaciones po ON po.id = pp.postulacion_id
       JOIN procesos p ON p.id = po.proceso_id
       LEFT JOIN users u ON u.id = pc.marcado_por
       ORDER BY p.nomenclatura, pp.numero, pc.orden`,
    )
    .all() as { nomenclatura: string | null; numero: number; orden: number; marcado_en: string; persona: string | null }[];
  return { postulaciones, oportunidades, puntos, catalogo: catalogoPasos(db) };
}

export function clientesPostores(db: DB): string[] {
  return (
    db.prepare('SELECT DISTINCT cliente_postor v FROM postulaciones WHERE cliente_postor IS NOT NULL ORDER BY 1').all() as {
      v: string;
    }[]
  ).map((r) => r.v);
}

// ---------------------------------------------------------------- contexto para decidir

const normalizarEntidad = (e: string | null) => (e ?? '').toUpperCase().replace(/\s+SEDE CENTRAL\s*$/, '').replace(/\s+/g, ' ').trim();

export interface AntecedenteEntidad {
  proceso_id: string;
  nomenclatura: string | null;
  objeto: string | null;
  situacion: string;
  resultado: string | null;
  monto_adjudicado: number | null;
  presentacion: string | null;
}

export interface CargaSemana {
  proceso_id: string;
  nomenclatura: string | null;
  objeto: string | null;
  fecha: string;
  dias_habiles: number;
}

/**
 * Lo que ya sabe el sistema para decidir si postular: cómo le fue a GBO con esa entidad y cuánto trabajo
 * tiene el equipo en las fechas de la convocatoria. No emite opinión; solo junta los datos.
 */
export function contextoDecision(db: DB, o: Oportunidad, hoy: string, feriados: ReadonlySet<string>) {
  const clave = normalizarEntidad(o.entidad);
  const antecedentes = (
    db
      .prepare(
        `SELECT pr.id AS proceso_id, pr.nomenclatura, pr.objeto, pr.entidad, po.situacion, po.resultado, po.monto_adjudicado,
                (SELECT fecha FROM hitos h WHERE h.proceso_id = pr.id AND h.tipo = 'PRESENTACION') AS presentacion
         FROM postulaciones po JOIN procesos pr ON pr.id = po.proceso_id
         WHERE po.situacion IN ('EN_PREPARACION','PRESENTADA','GANADA','NO_GANADA','CERRADA')
         ORDER BY presentacion DESC`,
      )
      .all() as (AntecedenteEntidad & { entidad: string | null })[]
  ).filter((a) => clave !== '' && normalizarEntidad(a.entidad) === clave && a.proceso_id !== o.proceso_id);
  const ganadas = antecedentes.filter((a) => a.situacion === 'GANADA' || a.resultado === 'GANO').length;
  const noGanadas = antecedentes.filter((a) => a.situacion === 'NO_GANADA' || (a.resultado && a.resultado !== 'GANO')).length;

  const enPreparacion = (db.prepare(`SELECT COUNT(*) AS n FROM postulaciones WHERE situacion = 'EN_PREPARACION'`).get() as { n: number }).n;

  // Presentaciones de procesos de la cartera dentro de la misma semana (lunes a domingo) que la de esta convocatoria.
  let semana: CargaSemana[] = [];
  if (o.presentacion) {
    const dow = (new Date(`${o.presentacion}T12:00:00Z`).getUTCDay() + 6) % 7;
    const mover = (f: string, n: number) => new Date(new Date(`${f}T12:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
    const lunes = mover(o.presentacion, -dow);
    const domingo = mover(lunes, 6);
    semana = (
      db
        .prepare(
          `SELECT pr.id AS proceso_id, pr.nomenclatura, pr.objeto, h.fecha FROM hitos h JOIN procesos pr ON pr.id = h.proceso_id
           JOIN postulaciones po ON po.proceso_id = pr.id
           WHERE h.tipo = 'PRESENTACION' AND h.fecha BETWEEN ? AND ? AND po.situacion IN ('EN_PREPARACION','EVALUANDO')
           ORDER BY h.fecha`,
        )
        .all(lunes, domingo) as Omit<CargaSemana, 'dias_habiles'>[]
    ).map((s) => ({ ...s, dias_habiles: s.fecha >= hoy ? diasHabiles(hoy, s.fecha, feriados) : -1 }));
  }
  return { antecedentes, ganadas, noGanadas, enPreparacion, semana };
}
