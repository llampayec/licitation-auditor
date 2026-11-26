import type { DB } from '@/lib/db';
import { dineroPostulado, type DineroPostulado } from '@/core/centro/dinero';
import { queHacerHoy, type TareaDeHoy } from '@/core/centro/hoy';

/**
 * El tablero del centro de control, agrupado por lo que hay que hacer con cada convocatoria.
 *
 * La versión anterior era una lista ordenada por fecha donde cada renglón traía un verbo distinto
 * —decidir, abrir, revisar, confirmar— y para saber qué hacer había que leer la fila entera. Acá el
 * verbo es del grupo: todas las convocatorias de un montón se resuelven igual, así que se aprende
 * una vez y sirve siempre.
 *
 * El orden de los grupos es el de la importancia real del trabajo, no el de la urgencia del reloj:
 * primero lo que ya se está preparando, que son los compromisos tomados y semanas de trabajo en
 * juego; después lo que hay que cerrar; al final lo que falta decidir, que es un juicio de minutos.
 */

export type ClaveGrupo = 'PREPARACION' | 'CONFIRMAR' | 'VERIFICAR' | 'DECIDIR';

export interface Avance {
  hechas: number;
  total: number;
  /** El paso del expediente que está abierto ahora, para saber en qué anda sin entrar. */
  pasoAbierto: string | null;
}

export interface FilaTablero extends TareaDeHoy {
  avance: Avance | null;
}

export interface GrupoTablero {
  clave: ClaveGrupo;
  nombre: string;
  /** Lo que se hace con todas las de este montón. Va en la cabecera, no en cada fila. */
  verbo: string;
  tono: 'ROJO' | 'AMBAR' | 'AZUL' | 'NEUTRO';
  filas: FilaTablero[];
  total: number;
}

export interface Tablero {
  grupos: GrupoTablero[];
  dinero: DineroPostulado;
  /**
   * Cierres por día de los próximos catorce, separando lo nuestro de lo que falta decidir.
   *
   * Contarlos juntos decía «16 presentaciones» cuando una sola era de GBO: las otras quince eran
   * convocatorias que nadie miró todavía y cuyo plazo vence igual. Son dos cosas distintas —una es
   * trabajo comprometido, la otra una fecha para decidir— y la pared que forman se ve mejor
   * separada.
   */
  calendario: { dia: string; n: number; nuestras: number }[];
  /** Fechas que movió el SEACE cada uno de los últimos catorce días. */
  movimientos: { dia: string; n: number }[];
}

const DEFINICION: Record<ClaveGrupo, { nombre: string; verbo: string; tono: GrupoTablero['tono'] }> = {
  PREPARACION: { nombre: 'En preparación', verbo: 'Abrir el expediente', tono: 'NEUTRO' },
  CONFIRMAR: { nombre: 'Presentación sin confirmar', verbo: 'Confirmar', tono: 'ROJO' },
  VERIFICAR: { nombre: 'Vencidas sin decisión', verbo: 'Revisar en el SEACE', tono: 'AMBAR' },
  DECIDIR: { nombre: 'Sin decidir', verbo: 'Decidir', tono: 'AZUL' },
};

const ORDEN: ClaveGrupo[] = ['PREPARACION', 'CONFIRMAR', 'VERIFICAR', 'DECIDIR'];

/** En qué montón cae una convocatoria, según lo primero que le falta. */
function grupoDe(t: TareaDeHoy): ClaveGrupo | null {
  const c = t.veredicto.siguiente?.clave;
  if (c === 'CONFIRMAR_PRESENTACION') return 'CONFIRMAR';
  if (c === 'VERIFICAR_VENCIDA') return 'VERIFICAR';
  if (c === 'DECIDIR') return 'DECIDIR';
  // Todo lo demás que falta —postor, plantel, tareas, fechas— es una propuesta ya en marcha.
  return t.veredicto.enSuspenso ? null : 'PREPARACION';
}

/** Cuánto lleva el expediente y en qué paso está parado. */
function avanceDe(db: DB, procesoId: string): Avance | null {
  const r = db
    .prepare(
      `SELECT COUNT(*) total, SUM(a.hecha_en IS NOT NULL) hechas
       FROM actividades a
         JOIN pasos_postulacion pp ON pp.id = a.paso_id
         JOIN postulaciones po ON po.id = pp.postulacion_id
       WHERE po.proceso_id = ? AND a.no_aplica_en IS NULL
         AND NOT EXISTS (SELECT 1 FROM actividades h WHERE h.padre_id = a.id AND h.no_aplica_en IS NULL)`,
    )
    .get(procesoId) as { total: number; hechas: number | null };
  if (!r.total) return null;
  const paso = db
    .prepare(
      `SELECT c.nombre FROM pasos_postulacion pp
         JOIN postulaciones po ON po.id = pp.postulacion_id
         JOIN pasos_catalogo c ON c.numero = pp.numero
       WHERE po.proceso_id = ? AND pp.estado = 'EN_CURSO'
       ORDER BY pp.numero LIMIT 1`,
    )
    .get(procesoId) as { nombre: string } | undefined;
  return { hechas: r.hechas ?? 0, total: r.total, pasoAbierto: paso?.nombre ?? null };
}

const sumarDias = (f: string, n: number): string => {
  const d = new Date(`${f}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Presentaciones por día, de hoy en adelante. Muestra dónde se junta el trabajo. */
function calendario(db: DB, hoy: string, dias = 14): { dia: string; n: number; nuestras: number }[] {
  const hasta = sumarDias(hoy, dias);
  const filas = db
    .prepare(
      `SELECT substr(h.fecha, 1, 10) dia, COUNT(*) n,
              SUM(p.decision IN ('PARTICIPAR', 'PRESENTADO')) nuestras
       FROM hitos h
         JOIN procesos p ON p.id = h.proceso_id
         LEFT JOIN postulaciones po ON po.proceso_id = p.id
       WHERE h.tipo = 'PRESENTACION' AND substr(h.fecha, 1, 10) BETWEEN ? AND ?
         AND p.cerrado_en IS NULL AND COALESCE(p.decision, '') <> 'DESCARTADO'
         AND COALESCE(po.situacion, '') NOT IN ('GANADA', 'NO_GANADA', 'NO_POSTULADA', 'CERRADA')
       GROUP BY dia`,
    )
    .all(hoy, hasta) as { dia: string; n: number; nuestras: number | null }[];
  const porDia = new Map(filas.map((f) => [f.dia, f]));
  return Array.from({ length: dias }, (_, i) => sumarDias(hoy, i)).map((dia) => {
    const f = porDia.get(dia);
    return { dia, n: f?.n ?? 0, nuestras: f?.nuestras ?? 0 };
  });
}

/** Cuántas fechas movió el SEACE cada día de las últimas dos semanas. */
function movimientos(db: DB, hoy: string, dias = 14): { dia: string; n: number }[] {
  const desde = sumarDias(hoy, -(dias - 1));
  const filas = db
    .prepare(
      `SELECT substr(fecha, 1, 10) dia, COUNT(*) n FROM historial
       WHERE campo LIKE 'hito.%' AND valor_anterior IS NOT NULL AND tipo <> 'EDICION'
         AND substr(fecha, 1, 10) >= ?
       GROUP BY dia`,
    )
    .all(desde) as { dia: string; n: number }[];
  const porDia = new Map(filas.map((f) => [f.dia, f.n]));
  return Array.from({ length: dias }, (_, i) => sumarDias(desde, i)).map((dia) => ({ dia, n: porDia.get(dia) ?? 0 }));
}

export function tablero(db: DB, hoy: string, feriados: ReadonlySet<string>): Tablero {
  // Sin límite: el recorte lo hace cada grupo al mostrarse, no la consulta.
  const { tareas } = queHacerHoy(db, hoy, feriados, { limite: 500 });
  const porGrupo = new Map<ClaveGrupo, FilaTablero[]>(ORDEN.map((c) => [c, []]));
  for (const t of tareas) {
    const g = grupoDe(t);
    if (!g) continue;
    porGrupo.get(g)!.push({ ...t, avance: g === 'PREPARACION' ? avanceDe(db, t.proceso) : null });
  }

  const grupos = ORDEN.map((clave) => {
    const filas = porGrupo.get(clave)!;
    return { clave, ...DEFINICION[clave], filas, total: filas.length };
  }).filter((g) => g.total > 0);

  return { grupos, dinero: dineroPostulado(db, 'PEN', hoy), calendario: calendario(db, hoy), movimientos: movimientos(db, hoy) };
}
