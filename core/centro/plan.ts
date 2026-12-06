import { condicionVista, ordenPorMonto } from '@/core/postulaciones/engine/radar';
import type { DB } from '@/lib/db';
import { avanceDe } from '@/core/postulaciones/checklist';
import { ahoraISO, editarEquipo, registrarHistorial } from '@/core/cartera/db/repo';
import { diasHabiles, esHabil, limitesDiaLima, sumarDias } from '@/core/cartera/engine/deadlines';
import type { ConfigCartera } from '@/core/cartera/db/configuracion';
import { sqlAbierto } from '@/core/cartera/db/consultas';
import {
  alternarActividad,
  catalogoPasos,
  iniciarPaso,
  obtenerPostulacion,
  paso as pasoDe,
  terminarPaso,
} from '@/core/postulaciones/db/repo';
import { responsableDe } from '@/core/postulaciones/db/consultas';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import type { PasoCatalogo, PasoPostulacion, Postulacion } from '@/core/postulaciones/db/schema';

/**
 * Centro de control: el plan contrarreloj de cada propuesta y lo que toca hacer hoy.
 *
 * Cada propuesta en preparación tiene una fecha de presentación. Desde ella se reparten hacia atrás,
 * en días hábiles, los hitos internos de cada paso (coordinación, técnica, económica, control de calidad).
 * Las acciones de cada paso son sus tareas pendientes (cada una con su fecha límite); un paso sin tareas
 * pendientes ofrece cerrarlo. El control de calidad se lee del módulo de calidad y el envío deja la propuesta
 * como presentada. Así el avance se registra haciendo el trabajo, no después.
 */

/** Días hábiles antes de la presentación en que debe quedar listo cada paso. */
export const PLAN_POR_DEFECTO: Record<number, number> = { 3: 5, 4: 3, 5: 2, 6: 1 };
export const PASOS_PLAN = [3, 4, 5, 6] as const;
const PASO_CALIDAD = 6;

/** Cómo se nombra el cierre de cada paso en la lista de hoy. */
const CIERRE: Record<number, string> = {
  3: 'Formalizar la coordinación con el cliente postor',
  4: 'Terminar la propuesta técnica',
  5: 'Terminar la propuesta económica',
};

export type Urgencia = 'ATRASADA' | 'HOY' | 'PRONTO' | 'LUEGO';

export interface AccionHoy {
  clave: string;
  postulacion: string;
  proceso: string;
  convocatoria: string;
  nomenclatura: string | null;
  paso: number;
  pasoNombre: string;
  texto: string;
  tipo: 'TERMINAR' | 'ACTIVIDAD' | 'CALIDAD' | 'ENVIAR' | 'BUENA_PRO';
  /** Fecha del plan para el paso: la que se propone al añadir una tarea. */
  limitePaso: string | null;
  actividad?: number;
  /** Cómo va el checklist del paso, cuando lo tiene. */
  avance?: { total: number; hechas: number; pendientes: number; opcionalesSinTocar: number };
  vence: string;
  urgencia: Urgencia;
  responsable: string;
  responsableDefinido: boolean;
  presentacion: string | null;
  fechaCambiada: boolean;
  revisionCalidad: string | null;
  /** Último día (Lima) en que se miró la buena pro en el SEACE sin encontrarla. */
  revisadaBuenaPro?: string | null;
}

export interface HitoPlan {
  paso: number;
  nombre: string;
  vence: string | null;
  estado: 'HECHO' | 'PENDIENTE' | 'ATRASADO' | 'NO_APLICA';
  /** true cuando el equipo fijó la fecha; si no, es la que propone el plan. */
  fechaFijada: boolean;
  responsable: string | null;
}

export interface PlanPropuesta {
  postulacion: string;
  proceso: string;
  convocatoria: string;
  nomenclatura: string | null;
  presentacion: string | null;
  faltan: number | null;
  hitos: HitoPlan[];
  hechos: number;
  total: number;
  /** La fecha de presentación ya pasó y nadie dijo si se presentó: la tarjeta solo pregunta eso. */
  vencida: boolean;
}

export interface HechoHoy {
  clave: string;
  tipo: 'PASO' | 'ACTIVIDAD' | 'ENVIO';
  postulacion: string;
  convocatoria: string;
  texto: string;
  paso: number;
  actividad?: number;
  en: string;
}

export interface EventoCalendario {
  fecha: string;
  proceso: string;
  convocatoria: string;
  tipo: 'PRESENTACION' | 'CONSULTAS' | 'INTEGRACION' | 'BUENA_PRO' | 'INTERNO';
  texto: string;
  fechaCambiada: boolean;
  /** true si GBO prepara o presentó propuesta; false si la convocatoria está en la cartera sin decidir. */
  participa?: boolean;
}

export interface FechaSeace {
  tipo: 'CONSULTAS' | 'INTEGRACION' | 'PRESENTACION' | 'BUENA_PRO';
  fecha: string | null;
  porConfirmar: boolean;
}

export interface Decision {
  clave: string;
  fechas?: FechaSeace[];
  tipo: 'OPORTUNIDAD' | 'SEACE';
  id: string; // OPO-xxxx o PRO-xxxx
  titulo: string;
  detalle: string;
  presentacion: string | null;
  lineaSugerida: string | null;
  nomenclatura: string | null;
  /** De dónde salió la oportunidad: SEACE u OXI (Obras por Impuestos). */
  fuente?: string;
  url?: string | null;
}

// ------------------------------------------------------------------------------------------- utilidades

/** Fecha en Lima (AAAA-MM-DD) de un instante ISO. */
const fechaLima = (iso: string) => new Date(new Date(iso).getTime() - 5 * 3600_000).toISOString().slice(0, 10);

/** Siguiente día hábil después de `fecha`. */
function siguienteHabil(fecha: string, feriados: ReadonlySet<string>): string {
  let d = sumarDias(fecha, 1);
  while (!esHabil(d, feriados)) d = sumarDias(d, 1);
  return d;
}

/** Lunes de la semana de `fecha` (o la misma fecha si es lunes). */
export function lunesDe(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number) as [number, number, number];
  const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return sumarDias(fecha, -((dow + 6) % 7));
}

/** Retrocede `n` días hábiles desde `fecha`. */
export function restarHabiles(fecha: string, n: number, feriados: ReadonlySet<string>): string {
  let f = fecha;
  let quedan = n;
  while (quedan > 0) {
    f = sumarDias(f, -1);
    if (esHabil(f, feriados)) quedan--;
  }
  return f;
}

export function urgenciaDe(vence: string, hoy: string, feriados: ReadonlySet<string>): Urgencia {
  if (vence < hoy) return 'ATRASADA';
  if (vence === hoy) return 'HOY';
  return diasHabiles(hoy, vence, feriados) <= 2 ? 'PRONTO' : 'LUEGO';
}

export function leerPlan(db: DB): Record<number, number> {
  const fila = db.prepare(`SELECT valor FROM configuracion WHERE clave = 'plan_dias_antes'`).get() as { valor: string } | undefined;
  if (!fila) return PLAN_POR_DEFECTO;
  try {
    return { ...PLAN_POR_DEFECTO, ...(JSON.parse(fila.valor) as Record<number, number>) };
  } catch {
    return PLAN_POR_DEFECTO;
  }
}

const ORDEN_URGENCIA: Record<Urgencia, number> = { ATRASADA: 0, HOY: 1, PRONTO: 2, LUEGO: 3 };

// ------------------------------------------------------------------------------------------- lectura

interface FilaActiva extends Postulacion {
  nomenclatura: string | null;
  objeto: string | null;
  entidad: string | null;
  presentacion: string | null;
  buena_pro: string | null;
  cambio_cronograma_en: string | null;
}

function propuestasActivas(db: DB): FilaActiva[] {
  return db
    .prepare(
      `SELECT po.*, p.nomenclatura, p.objeto, p.entidad, p.cambio_cronograma_en,
              (SELECT fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') AS presentacion,
              (SELECT fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'BUENA_PRO') AS buena_pro
       FROM postulaciones po JOIN procesos p ON p.id = po.proceso_id
       WHERE po.situacion IN ('EN_PREPARACION', 'PRESENTADA') AND p.cerrado_en IS NULL
       ORDER BY presentacion IS NULL, presentacion`,
    )
    .all() as FilaActiva[];
}

const titulo = (f: { objeto: string | null; nomenclatura: string | null }) =>
  tituloConvocatoria(f.objeto, 90) ?? f.nomenclatura ?? 'Convocatoria sin nombre';

/** Fecha cambiada en el SEACE durante los últimos 7 días. */
const cambioReciente = (iso: string | null, hoy: string) => !!iso && iso.slice(0, 10) >= sumarDias(hoy, -7);

export interface CentroDeControl {
  acciones: AccionHoy[];
  planes: PlanPropuesta[];
  hechos: HechoHoy[];
  decisiones: Decision[];
  decisionesOcultas: number;
  calendario: EventoCalendario[];
  /** Convocatorias cuya ficha toca revisar hoy en el SEACE (aviso diario o marcado por el sistema). */
  revisarHoy: string[];
  /** Convocatorias sin propuesta en curso con fechas del SEACE en las próximas dos semanas. */
  proximos: ProximoSinPropuesta[];
}

export interface ProximoSinPropuesta {
  proceso: string;
  convocatoria: string;
  nomenclatura: string | null;
  decision: string;
  /** Propuesta ya presentada: solo se espera la buena pro. */
  presentada: boolean;
  /** Fecha de presentación de ofertas en el SEACE. */
  presentacion: string | null;
  /** Fecha de otorgamiento de la buena pro en el SEACE. */
  buenaPro: string | null;
  /** La fecha más cercana del cronograma, desde hoy. */
  primera: string;
  fechas: { tipo: EventoCalendario['tipo']; fecha: string }[];
}

export function centroDeControl(db: DB, hoy: string, cfg: ConfigCartera, diasCalendario = 14): CentroDeControl {
  const feriados = cfg.feriadosSet;
  const diasAntes = leerPlan(db);
  const catalogo = new Map(catalogoPasos(db).map((c) => [c.numero, c]));
  const nombres = new Map((db.prepare('SELECT id, nombre FROM users').all() as { id: string; nombre: string }[]).map((u) => [u.id, u.nombre]));
  const revisiones = new Map(
    (db.prepare('SELECT postulacion_id, id FROM qc_revisiones WHERE postulacion_id IS NOT NULL ORDER BY creado_en').all() as { postulacion_id: string; id: string }[]).map(
      (r) => [r.postulacion_id, r.id],
    ),
  );

  const acciones: AccionHoy[] = [];
  const planes: PlanPropuesta[] = [];
  const calendario: EventoCalendario[] = [];
  const hasta = sumarDias(hoy, diasCalendario);
  const desde = lunesDe(hoy);

  for (const f of propuestasActivas(db)) {
    const conv = titulo(f);
    const cambiada = cambioReciente(f.cambio_cronograma_en, hoy);
    const pasos = db.prepare('SELECT * FROM pasos_postulacion WHERE postulacion_id = ? ORDER BY numero').all(f.id) as PasoPostulacion[];
    const comun = { postulacion: f.id, proceso: f.proceso_id, convocatoria: conv, nomenclatura: f.nomenclatura, presentacion: f.presentacion, fechaCambiada: cambiada };

    if (f.situacion === 'PRESENTADA') {
      // Presentada: solo queda estar atento a la buena pro.
      if (f.buena_pro && f.buena_pro <= hoy) {
        const p7 = pasos.find((p) => p.numero === 7);
        const cat = catalogo.get(7)!;
        // Si hoy ya se miró en el SEACE y aún no salía, el aviso vuelve el siguiente día hábil.
        const revisada = f.buena_pro_revisada_en ? fechaLima(f.buena_pro_revisada_en) : null;
        const vuelve = revisada && revisada >= f.buena_pro ? siguienteHabil(revisada, feriados) : null;
        acciones.push({
          revisadaBuenaPro: revisada,
          ...comun,
          clave: `BP-${f.id}`,
          paso: 7,
          pasoNombre: cat.nombre,
          texto: 'Revisar el resultado de la buena pro',
          tipo: 'BUENA_PRO',
          vence: vuelve ?? f.buena_pro,
          urgencia: vuelve ? (vuelve > hoy ? 'LUEGO' : 'HOY') : f.buena_pro < hoy ? 'ATRASADA' : 'HOY',
          responsable: p7 ? responsableDe(p7, cat, nombres) : 'Por definir',
          responsableDefinido: !!p7 && responsableDe(p7, cat, nombres) !== 'Por definir',
          revisionCalidad: null,
          limitePaso: null,
        });
      }
      continue;
    }

    // Presentación ya pasada: las tareas pierden sentido; solo queda saber si se presentó.
    if (f.presentacion && f.presentacion < hoy) {
      planes.push({ postulacion: f.id, proceso: f.proceso_id, convocatoria: conv, nomenclatura: f.nomenclatura, presentacion: f.presentacion, faltan: null, hitos: [], hechos: 0, total: 0, vencida: true });
      continue;
    }

    // Plan contrarreloj de la propuesta en preparación.
    const hitos: HitoPlan[] = [];
    for (const n of PASOS_PLAN) {
      const p = pasos.find((x) => x.numero === n);
      const cat = catalogo.get(n);
      if (!p || !cat) continue;
      const fijada = (p as PasoPostulacion & { fecha_objetivo?: string | null }).fecha_objetivo ?? null;
      const vence = fijada ?? (f.presentacion ? restarHabiles(f.presentacion, diasAntes[n] ?? 1, feriados) : null);
      const estado: HitoPlan['estado'] =
        p.estado === 'NO_APLICA' ? 'NO_APLICA' : p.estado === 'TERMINADO' ? 'HECHO' : vence && vence < hoy ? 'ATRASADO' : 'PENDIENTE';
      const quien = responsableDe(p, cat, nombres);
      hitos.push({ paso: n, nombre: cat.nombre, vence, estado, fechaFijada: !!fijada, responsable: quien === 'Por definir' ? null : quien });
      if (vence && vence >= hoy && vence <= hasta && estado !== 'HECHO' && estado !== 'NO_APLICA') {
        calendario.push({ fecha: vence, proceso: f.proceso_id, convocatoria: conv, tipo: 'INTERNO', texto: CORTO[n] ?? cat.nombre, fechaCambiada: false });
      }
      if (estado === 'HECHO' || estado === 'NO_APLICA') continue;

      // El checklist del paso no se desgrana aquí: el paso es una línea con su avance y los ítems se
      // tildan en la ficha. Si alguien le puso fecha propia a una tarea y es más próxima, esa manda.
      const avance = avanceDe(db, p.id);
      const proxima = (
        db
          .prepare('SELECT MIN(fecha_limite) f FROM actividades WHERE paso_id = ? AND hecha_en IS NULL AND no_aplica_en IS NULL AND fecha_limite IS NOT NULL')
          .get(p.id) as { f: string | null }
      ).f;
      const limite = proxima && (!vence || proxima < vence) ? proxima : vence;
      const responsable = responsableDe(p, cat, nombres);
      const base = {
        ...comun,
        paso: n,
        pasoNombre: cat.nombre,
        responsable,
        responsableDefinido: responsable !== 'Por definir',
        revisionCalidad: revisiones.get(f.id) ?? null,
        limitePaso: vence,
      };
      if (n === PASO_CALIDAD) {
        // Control de calidad: el análisis en el módulo de calidad, si aún no tiene resultado, y siempre el envío,
        // que vence el día de la presentación (se puede enviar aunque el control se haya hecho por fuera).
        const conResultado = !!db
          .prepare(`SELECT 1 FROM qc_corridas c JOIN qc_revisiones r ON r.id = c.revision_id WHERE r.postulacion_id = ? AND c.estado = 'terminada' LIMIT 1`)
          .get(f.id);
        if (!conResultado) {
          const v = vence ?? hoy;
          acciones.push({ ...base, clave: `C-${f.id}`, texto: 'Pasar el control de calidad', tipo: 'CALIDAD', vence: v, urgencia: urgenciaDe(v, hoy, feriados) });
        }
        const v = f.presentacion ?? vence ?? hoy;
        acciones.push({
          ...base,
          clave: `E-${f.id}`,
          texto: 'Presentar la propuesta',
          tipo: 'ENVIAR',
          vence: v,
          urgencia: urgenciaDe(v, hoy, feriados),
          ...(avance.total > 0 ? { avance } : {}),
        });
      } else {
        const v = limite ?? hoy;
        acciones.push({
          ...base,
          clave: `T-${f.id}-${n}`,
          texto: CIERRE[n] ?? `Terminar: ${cat.nombre}`,
          tipo: 'TERMINAR',
          vence: v,
          urgencia: urgenciaDe(v, hoy, feriados),
          ...(avance.total > 0 ? { avance } : {}),
        });
      }
    }

    const aplican = hitos.filter((h) => h.estado !== 'NO_APLICA');
    planes.push({
      postulacion: f.id,
      proceso: f.proceso_id,
      convocatoria: conv,
      nomenclatura: f.nomenclatura,
      presentacion: f.presentacion,
      faltan: f.presentacion && f.presentacion >= hoy ? diasHabiles(hoy, f.presentacion, feriados) : null,
      hitos,
      hechos: aplican.filter((h) => h.estado === 'HECHO').length,
      total: aplican.length,
      vencida: false,
    });
  }

  acciones.sort((a, b) => ORDEN_URGENCIA[a.urgencia] - ORDEN_URGENCIA[b.urgencia] || a.vence.localeCompare(b.vence) || (a.presentacion ?? '9').localeCompare(b.presentacion ?? '9') || a.paso - b.paso);

  // Fechas del SEACE de toda la cartera abierta: las convocatorias en las que GBO participa y las que aún se evalúan.
  const activas = new Set(propuestasActivas(db).map((f) => f.proceso_id));
  const hitosSeace = db
    .prepare(
      `SELECT h.proceso_id, h.tipo, h.fecha, p.objeto, p.nomenclatura, p.cambio_cronograma_en
       FROM hitos h JOIN procesos p ON p.id = h.proceso_id
       LEFT JOIN postulaciones po ON po.proceso_id = p.id
       WHERE h.fecha >= ? AND h.fecha <= ? AND h.tipo IN ('CONSULTAS','INTEGRACION','PRESENTACION','BUENA_PRO')
         AND p.cerrado_en IS NULL AND p.decision <> 'DESCARTADO'
         AND (po.situacion IS NULL OR po.situacion NOT IN ('GANADA','NO_GANADA','NO_POSTULADA','CERRADA'))`,
    )
    .all(desde, hasta) as { proceso_id: string; tipo: EventoCalendario['tipo']; fecha: string; objeto: string | null; nomenclatura: string | null; cambio_cronograma_en: string | null }[];
  const TEXTO: Record<string, string> = { PRESENTACION: 'Presentación', CONSULTAS: 'Consultas', INTEGRACION: 'Bases integradas', BUENA_PRO: 'Buena pro' };
  for (const h of hitosSeace) {
    // La buena pro solo importa en las convocatorias donde GBO presentó o presenta propuesta.
    if (h.tipo === 'BUENA_PRO' && !activas.has(h.proceso_id)) continue;
    calendario.push({
      fecha: h.fecha,
      proceso: h.proceso_id,
      convocatoria: titulo(h),
      tipo: h.tipo,
      texto: TEXTO[h.tipo] ?? h.tipo,
      fechaCambiada: cambioReciente(h.cambio_cronograma_en, hoy),
      participa: activas.has(h.proceso_id),
    });
  }
  const ORDEN_TIPO: Record<string, number> = { PRESENTACION: 0, BUENA_PRO: 1, INTERNO: 2, CONSULTAS: 3, INTEGRACION: 4 };
  calendario.sort((a, b) => a.fecha.localeCompare(b.fecha) || Number(!!b.participa) - Number(!!a.participa) || ORDEN_TIPO[a.tipo]! - ORDEN_TIPO[b.tipo]!);

  const { decisiones, ocultas } = decisionesPendientes(db, hoy);
  const revisarHoy = decisiones.filter((d) => d.tipo === 'SEACE').map((d) => d.id);

  // Convocatorias de la cartera sin propuesta en curso con alguna fecha del SEACE en las próximas dos semanas.
  const porVencer = new Map<string, ProximoSinPropuesta>();
  const presentadas = new Set(propuestasActivas(db).filter((f) => f.situacion === 'PRESENTADA').map((f) => f.proceso_id));
  for (const e of calendario) {
    if (e.tipo === 'INTERNO' || e.fecha < hoy) continue;
    // Las propuestas en preparación tienen su propia tarjeta; de las presentadas solo queda la buena pro.
    const presentada = presentadas.has(e.proceso);
    if (e.participa && !presentada) continue;
    if (presentada ? e.tipo !== 'BUENA_PRO' || e.fecha <= hoy : e.tipo === 'BUENA_PRO') continue;
    const x = porVencer.get(e.proceso);
    if (x) {
      x.fechas.push({ tipo: e.tipo, fecha: e.fecha });
      continue;
    }
    porVencer.set(e.proceso, {
      proceso: e.proceso,
      convocatoria: e.convocatoria,
      nomenclatura: null,
      decision: '',
      presentada: presentadas.has(e.proceso),
      presentacion: null,
      buenaPro: null,
      primera: e.fecha,
      fechas: [{ tipo: e.tipo, fecha: e.fecha }],
    });
  }
  const datos = db.prepare(`
    SELECT nomenclatura, decision,
           (SELECT fecha FROM hitos WHERE proceso_id = procesos.id AND tipo = 'PRESENTACION') AS presentacion,
           (SELECT fecha FROM hitos WHERE proceso_id = procesos.id AND tipo = 'BUENA_PRO') AS buena_pro
    FROM procesos WHERE id = ?
  `);
  for (const x of porVencer.values()) {
    const d = datos.get(x.proceso) as {
      nomenclatura: string | null;
      decision: string;
      presentacion: string | null;
      buena_pro: string | null;
    } | undefined;
    if (d) {
      x.nomenclatura = d.nomenclatura;
      x.decision = d.decision;
      x.presentacion = d.presentacion;
      x.buenaPro = d.buena_pro;
    }
  }
  // Se ordena por lo más urgente: fecha de presentación más próxima para empezar.
  // En las ya presentadas manda la buena pro. Si no hay fecha de presentación definida, van al final.
  const proximos = [...porVencer.values()].sort((a, b) => {
    const fechaA = a.presentada ? (a.buenaPro ?? a.primera) : (a.presentacion ?? '9999');
    const fechaB = b.presentada ? (b.buenaPro ?? b.primera) : (b.presentacion ?? '9999');
    return fechaA.localeCompare(fechaB) || a.primera.localeCompare(b.primera);
  });

  return { acciones, planes, hechos: hechosDeHoy(db, hoy, catalogo), decisiones, decisionesOcultas: ocultas, calendario, revisarHoy, proximos };
}

/** Nombre corto de cada paso para el calendario y el avance del plan. */
export const CORTO: Record<number, string> = { 3: 'Coordinación', 4: 'Técnica', 5: 'Económica', 6: 'Calidad' };

/** Lo cerrado hoy: es la recompensa visible del día y permite deshacer un toque equivocado. */
function hechosDeHoy(db: DB, hoy: string, catalogo: Map<number, PasoCatalogo>): HechoHoy[] {
  const { desde, hasta } = limitesDiaLima(hoy);
  const salida: HechoHoy[] = [];
  const pasos = db
    .prepare(
      `SELECT pp.numero, pp.fin, pp.postulacion_id, po.situacion, p.objeto, p.nomenclatura
       FROM pasos_postulacion pp JOIN postulaciones po ON po.id = pp.postulacion_id JOIN procesos p ON p.id = po.proceso_id
       WHERE pp.fin >= ? AND pp.fin < ? AND pp.origen_fin = 'EQUIPO' AND pp.numero BETWEEN 3 AND 6`,
    )
    .all(desde, hasta) as { numero: number; fin: string; postulacion_id: string; situacion: string; objeto: string | null; nomenclatura: string | null }[];
  for (const x of pasos) {
    const envio = x.numero === PASO_CALIDAD && x.situacion !== 'EN_PREPARACION';
    salida.push({
      clave: `HP-${x.postulacion_id}-${x.numero}`,
      tipo: envio ? 'ENVIO' : 'PASO',
      postulacion: x.postulacion_id,
      convocatoria: titulo(x),
      texto: envio ? 'Propuesta enviada' : (CIERRE[x.numero] ?? catalogo.get(x.numero)?.nombre ?? `Paso ${x.numero}`).replace(/^Terminar/, 'Terminada').replace(/^Cerrar la/, 'Cerrada la'),
      paso: x.numero,
      en: x.fin,
    });
  }
  const acts = db
    .prepare(
      `SELECT a.id, a.nombre, a.hecha_en, pp.numero, pp.postulacion_id, p.objeto, p.nomenclatura
       FROM actividades a JOIN pasos_postulacion pp ON pp.id = a.paso_id
       JOIN postulaciones po ON po.id = pp.postulacion_id JOIN procesos p ON p.id = po.proceso_id
       WHERE a.hecha_en >= ? AND a.hecha_en < ? ORDER BY a.hecha_en DESC`,
    )
    .all(desde, hasta) as { id: number; nombre: string; hecha_en: string; numero: number; postulacion_id: string; objeto: string | null; nomenclatura: string | null }[];
  for (const a of acts)
    salida.push({ clave: `HA-${a.id}`, tipo: 'ACTIVIDAD', postulacion: a.postulacion_id, convocatoria: titulo(a), texto: a.nombre, paso: a.numero, actividad: a.id, en: a.hecha_en });
  return salida.sort((a, b) => b.en.localeCompare(a.en));
}

/**
 * Lo que espera una respuesta: convocatorias del radar principal y fichas que hay que confirmar.
 * Sólo el radar y por monto, como la bandeja (radar.ts): antes leía las 2 245 detectadas.
 */
function decisionesPendientes(db: DB, hoy: string): { decisiones: Decision[]; ocultas: number } {
  const ops = db
    .prepare(
      `SELECT id, nomenclatura, objeto, entidad, valor_referencial, moneda, presentacion, linea_sugerida, estado, fuente, url
       FROM oportunidades WHERE ${condicionVista('radar', '')} AND proceso_id IS NULL
       ORDER BY ${ordenPorMonto('')}`,
    )
    .all() as { id: string; nomenclatura: string | null; objeto: string | null; entidad: string | null; valor_referencial: number | null; moneda: string | null; presentacion: string | null; linea_sugerida: string | null; estado: string; fuente: string; url: string | null }[];
  const decisiones: Decision[] = ops
    .filter((o) => !o.presentacion || o.presentacion >= hoy)
    .map((o) => ({
      clave: `O-${o.id}`,
      tipo: 'OPORTUNIDAD' as const,
      id: o.id,
      titulo: titulo(o),
      detalle: [o.entidad, o.valor_referencial ? `${o.moneda === 'USD' ? 'US$' : 'S/'} ${formatoMonto(o.valor_referencial)}` : null, 'nueva']
        .filter(Boolean)
        .join(' · '),
      presentacion: o.presentacion,
      lineaSugerida: o.linea_sugerida,
      nomenclatura: o.nomenclatura,
      fuente: o.fuente,
      url: o.url,
    }));
  // Fichas por revisar en el SEACE. Cada día se renueva el aviso de toda convocatoria abierta con una fecha del
  // cronograma en las próximas dos semanas, mientras nadie la haya revisado ese día; además, las que el sistema marcó.
  const hasta = sumarDias(hoy, 14);
  const { desde: inicioHoy } = limitesDiaLima(hoy);
  const revisar = db
    .prepare(
      `SELECT p.id, p.nomenclatura, p.objeto, p.motivo_revision, p.revision_pendiente,
              (SELECT fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') AS presentacion,
              (SELECT MIN(fecha) FROM hitos h WHERE h.proceso_id = p.id AND h.tipo IN ('CONSULTAS','INTEGRACION','PRESENTACION') AND h.fecha >= ?) AS proxima
       FROM procesos p LEFT JOIN postulaciones po ON po.proceso_id = p.id
       WHERE ${sqlAbierto(hoy)}
         AND (po.situacion IS NULL OR po.situacion IN ('EVALUANDO', 'EN_PREPARACION'))
         AND (p.revision_pendiente = 1
              OR (proxima IS NOT NULL AND proxima <= ? AND (p.ultima_revision_ficha IS NULL OR p.ultima_revision_ficha < ?)))
       ORDER BY presentacion IS NULL, presentacion`,
    )
    .all(hoy, hasta, inicioHoy) as { id: string; nomenclatura: string | null; objeto: string | null; motivo_revision: string | null; revision_pendiente: number; presentacion: string | null; proxima: string | null }[];
  const fechasDe = db.prepare(`SELECT tipo, fecha, estado_dato FROM hitos WHERE proceso_id = ? AND tipo IN ('CONSULTAS','INTEGRACION','PRESENTACION','BUENA_PRO')`);
  const ORDEN_F = ['CONSULTAS', 'INTEGRACION', 'PRESENTACION', 'BUENA_PRO'] as const;
  for (const r of revisar) {
    const filas = fechasDe.all(r.id) as { tipo: FechaSeace['tipo']; fecha: string | null; estado_dato: string }[];
    decisiones.push({
      clave: `S-${r.id}`,
      tipo: 'SEACE',
      id: r.id,
      titulo: titulo(r),
      fechas: ORDEN_F.map((t) => {
        const h = filas.find((x) => x.tipo === t);
        return { tipo: t, fecha: h?.fecha ?? null, porConfirmar: !h || h.estado_dato !== 'CONFIRMADO' };
      }),
      detalle: r.revision_pendiente ? motivoLlano(r.motivo_revision) : 'Revisión del día: confirmar que el cronograma sigue igual',
      presentacion: r.presentacion,
      lineaSugerida: null,
      nomenclatura: r.nomenclatura,
    });
  }
  decisiones.sort((a, b) => (a.presentacion ?? '9999').localeCompare(b.presentacion ?? '9999'));
  return { decisiones, ocultas: 0 };
}

/** El motivo técnico de la revisión, dicho como lo entendería alguien que recién llega al equipo. */
export function motivoLlano(m: string | null): string {
  if (!m) return 'Compare estas fechas con el cronograma del SEACE.';
  if (/nunca revisada/i.test(m)) return 'Nadie ha comparado todavía estas fechas con el SEACE.';
  if (/d[ií]as h[aá]biles|vence/i.test(m)) return 'Se acerca un plazo: confirme que las fechas del SEACE no cambiaron.';
  if (/Estado en la fuente/i.test(m)) return `El SEACE muestra un estado distinto (${m.replace(/Estado en la fuente:\s*/i, '')}). Revise si el proceso sigue en pie.`;
  return m;
}

function formatoMonto(v: number): string {
  return v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1).replace('.', ',')} M` : `${Math.round(v / 1000)} mil`;
}

// ------------------------------------------------------------------------------------------- escritura

export interface ContextoUsuario {
  usuario: string;
}

/**
 * Cierra un paso desde el Centro de control. Cerrar el control de calidad es enviar la propuesta:
 * la convocatoria pasa a «Presentado» y la propuesta a seguimiento de la buena pro.
 */
export function terminarDesdeCentro(db: DB, postulacionId: string, numero: number, u: ContextoUsuario): void {
  const post = obtenerPostulacion(db, postulacionId);
  if (!post) throw new Error('La propuesta no existe');
  const ahora = ahoraISO();
  db.transaction(() => {
    terminarPaso(db, post.id, numero, ahora, 'EQUIPO', { autor: u.usuario, procesoId: post.proceso_id });
    if (numero === PASO_CALIDAD) editarEquipo(db, post.proceso_id, { decision: 'PRESENTADO' }, u.usuario);
    sincronizarPostulacion(db, post.proceso_id, { autor: u.usuario, ahora });
  })();
}

export function actividadHecha(db: DB, actividadId: number, hecha: boolean, u: ContextoUsuario): void {
  const a = db
    .prepare('SELECT pp.postulacion_id, po.proceso_id FROM actividades a JOIN pasos_postulacion pp ON pp.id = a.paso_id JOIN postulaciones po ON po.id = pp.postulacion_id WHERE a.id = ?')
    .get(actividadId) as { postulacion_id: string; proceso_id: string } | undefined;
  if (!a) throw new Error('La tarea no existe');
  alternarActividad(db, actividadId, hecha, ahoraISO(), { autor: u.usuario, procesoId: a.proceso_id });
}

/**
 * Deshace el cierre de un paso hecho hoy. Si era el envío, la propuesta vuelve a preparación y se reabren
 * los pasos que la presentación cerró hoy. Todo queda en el historial.
 */
export function deshacerCierre(db: DB, postulacionId: string, numero: number, hoy: string, u: ContextoUsuario): void {
  const post = obtenerPostulacion(db, postulacionId);
  if (!post) throw new Error('La propuesta no existe');
  const ctx = { autor: u.usuario, procesoId: post.proceso_id };
  const { desde } = limitesDiaLima(hoy);
  db.transaction(() => {
    if (numero === PASO_CALIDAD && post.situacion === 'PRESENTADA') {
      editarEquipo(db, post.proceso_id, { decision: 'PARTICIPAR' }, u.usuario);
      for (const p of db.prepare('SELECT * FROM pasos_postulacion WHERE postulacion_id = ?').all(post.id) as PasoPostulacion[]) {
        if (p.numero >= 3 && p.numero <= 5 && p.fin && p.fin >= desde && p.origen_fin === 'SISTEMA') reabrir(db, p, ctx);
        if (p.numero === 7 && p.inicio && p.inicio >= desde && !p.fin) {
          db.prepare(`UPDATE pasos_postulacion SET estado = 'PENDIENTE', inicio = NULL, origen_inicio = NULL WHERE id = ?`).run(p.id);
          registrarHistorial(db, { autor: u.usuario, proceso_id: post.proceso_id, campo: 'paso.7.inicio', valor_anterior: p.inicio, valor_nuevo: null, tipo: 'EDICION' });
        }
      }
      db.prepare(`UPDATE postulaciones SET situacion = 'EN_PREPARACION', actualizado_en = ? WHERE id = ?`).run(ahoraISO(), post.id);
    }
    const p = pasoDe(db, post.id, numero);
    if (p && p.estado === 'TERMINADO' && p.fin && p.fin >= desde) reabrir(db, p, ctx);
  })();
}

function reabrir(db: DB, p: PasoPostulacion, ctx: { autor: string; procesoId: string }) {
  db.prepare(`UPDATE pasos_postulacion SET estado = 'EN_CURSO', fin = NULL, origen_fin = NULL WHERE id = ?`).run(p.id);
  registrarHistorial(db, { autor: ctx.autor, proceso_id: ctx.procesoId, campo: `paso.${p.numero}.fin`, valor_anterior: p.fin, valor_nuevo: null, tipo: 'EDICION' });
}

/** La ficha se revisó a mano en el SEACE: se quita el aviso y se anota la revisión. */
export function confirmarFichaSeace(db: DB, procesoId: string, u: ContextoUsuario): void {
  const ahora = ahoraISO();
  const antes = db.prepare('SELECT motivo_revision FROM procesos WHERE id = ?').get(procesoId) as { motivo_revision: string | null } | undefined;
  if (!antes) throw new Error('La convocatoria no existe');
  // Confirmar es decir «estas fechas ya las miré en el SEACE»: apaga también la marca de cronograma cambiado.
  db.prepare('UPDATE procesos SET revision_pendiente = 0, motivo_revision = NULL, cambio_cronograma_en = NULL, ultima_revision_ficha = ?, actualizado_en = ? WHERE id = ?').run(ahora, ahora, procesoId);
  registrarHistorial(db, { autor: u.usuario, proceso_id: procesoId, campo: 'revision_pendiente', valor_anterior: antes.motivo_revision, valor_nuevo: 'Confirmada manualmente en el SEACE', tipo: 'EDICION' });
}

/** Al cargar documentos en el control de calidad de una propuesta, su paso 6 queda en curso. */
export function iniciarCalidadDesdeRevision(db: DB, postulacionId: string, usuario: string): void {
  const post = obtenerPostulacion(db, postulacionId);
  if (!post || post.situacion !== 'EN_PREPARACION') return;
  iniciarPaso(db, post.id, PASO_CALIDAD, ahoraISO(), 'SISTEMA', { autor: usuario, procesoId: post.proceso_id });
}

/**
 * Responde «¿Se presentó?» de una propuesta cuya fecha pasó. Sí: queda presentada y pasa a seguimiento de la
 * buena pro. No: la convocatoria queda descartada y la propuesta sale de la lista. Ambas quedan en el historial.
 */
export function resolverVencida(db: DB, postulacionId: string, presentada: boolean, u: ContextoUsuario): void {
  const post = obtenerPostulacion(db, postulacionId);
  if (!post) throw new Error('La propuesta no existe');
  if (presentada) return terminarDesdeCentro(db, postulacionId, PASO_CALIDAD, u);
  const ahora = ahoraISO();
  db.transaction(() => {
    editarEquipo(db, post.proceso_id, { decision: 'DESCARTADO' }, u.usuario);
    sincronizarPostulacion(db, post.proceso_id, { autor: u.usuario, ahora });
  })();
}

/** Fecha objetivo de un paso, fijada por el equipo. Vacía vuelve a la que calcula el plan. */
export function fijarFechaPaso(db: DB, postulacionId: string, numero: number, fecha: string | null, u: ContextoUsuario): void {
  const p = pasoDe(db, postulacionId, numero) as (PasoPostulacion & { fecha_objetivo?: string | null }) | undefined;
  const post = obtenerPostulacion(db, postulacionId);
  if (!p || !post) throw new Error('El paso no existe');
  db.prepare('UPDATE pasos_postulacion SET fecha_objetivo = ? WHERE id = ?').run(fecha, p.id);
  registrarHistorial(db, { autor: u.usuario, proceso_id: post.proceso_id, campo: `paso.${numero}.fecha`, valor_anterior: p.fecha_objetivo ?? null, valor_nuevo: fecha ?? 'según el plan', tipo: 'EDICION' });
}

/** Corrige una fecha del cronograma con lo que se ve en el SEACE. */
export function corregirFechaSeace(db: DB, procesoId: string, tipo: FechaSeace['tipo'], fecha: string, u: ContextoUsuario): void {
  const ahora = ahoraISO();
  const antes = db.prepare('SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = ?').get(procesoId, tipo) as { fecha: string | null } | undefined;
  if (antes)
    db.prepare(`UPDATE hitos SET fecha = ?, fuente = 'MANUAL', estado_dato = 'CONFIRMADO', confirmado_en = ?, autor = ? WHERE proceso_id = ? AND tipo = ?`).run(fecha, ahora, u.usuario, procesoId, tipo);
  else
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, confirmado_en, autor) VALUES (?, ?, ?, 'MANUAL', 'CONFIRMADO', ?, ?)`).run(procesoId, tipo, fecha, ahora, u.usuario);
  registrarHistorial(db, { autor: u.usuario, proceso_id: procesoId, campo: `hito.${tipo}`, valor_anterior: antes?.fecha ?? null, valor_nuevo: fecha, tipo: 'EDICION' });
}

/** «Las fechas coinciden con el SEACE»: deja confirmadas las fechas y cierra la revisión. */
export function confirmarFechasSeace(db: DB, procesoId: string, u: ContextoUsuario): void {
  db.prepare(`UPDATE hitos SET estado_dato = 'CONFIRMADO', confirmado_en = ? WHERE proceso_id = ? AND fecha IS NOT NULL AND estado_dato <> 'CONFIRMADO'`).run(ahoraISO(), procesoId);
  confirmarFichaSeace(db, procesoId, u);
}

/** Fechas del cronograma de una convocatoria y si falta compararlas con el SEACE, para mostrarlas en su tarjeta. */
export function fechasSeaceDe(db: DB, procesoId: string): { fechas: FechaSeace[]; pendiente: boolean; motivo: string | null } {
  const p = db.prepare('SELECT revision_pendiente, motivo_revision FROM procesos WHERE id = ?').get(procesoId) as { revision_pendiente: number; motivo_revision: string | null } | undefined;
  const filas = db.prepare(`SELECT tipo, fecha, estado_dato FROM hitos WHERE proceso_id = ? AND tipo IN ('CONSULTAS','INTEGRACION','PRESENTACION','BUENA_PRO')`).all(procesoId) as { tipo: FechaSeace['tipo']; fecha: string | null; estado_dato: string }[];
  const fechas = (['CONSULTAS', 'INTEGRACION', 'PRESENTACION', 'BUENA_PRO'] as const).map((t) => {
    const h = filas.find((x) => x.tipo === t);
    return { tipo: t, fecha: h?.fecha ?? null, porConfirmar: !h || h.estado_dato !== 'CONFIRMADO' };
  });
  const pendiente = !!p?.revision_pendiente;
  return { fechas, pendiente, motivo: pendiente ? motivoLlano(p?.motivo_revision ?? null) : null };
}

export interface EstadoRevision {
  /** AZUL: revisada hoy. AMARILLO: la última revisión fue el día hábil anterior. ROJO: más de un día hábil o nunca. */
  tono: 'AZUL' | 'AMARILLO' | 'ROJO';
  ultima: string | null;
  quien: string | null;
}

/** Cuándo se revisó por última vez la ficha en el SEACE y qué color le toca hoy. */
export function estadoRevision(db: DB, procesoId: string, hoy: string, feriados: ReadonlySet<string>): EstadoRevision {
  const p = db.prepare('SELECT ultima_revision_ficha, revision_pendiente FROM procesos WHERE id = ?').get(procesoId) as
    | { ultima_revision_ficha: string | null; revision_pendiente: number }
    | undefined;
  const ultima = p?.ultima_revision_ficha ?? null;
  const quien = ultima
    ? ((
        db
          .prepare(
            `SELECT COALESCE(u.nombre, h.autor) AS nombre FROM historial h LEFT JOIN users u ON u.id = h.autor
             WHERE h.proceso_id = ? AND h.campo IN ('captura_ficha', 'revision_pendiente') AND h.autor <> 'sistema' ORDER BY h.id DESC LIMIT 1`,
          )
          .get(procesoId) as { nombre: string } | undefined
      )?.nombre ?? null)
    : null;
  if (!ultima) return { tono: 'ROJO', ultima, quien };
  const dia = fechaLima(ultima);
  if (dia >= hoy && !p?.revision_pendiente) return { tono: 'AZUL', ultima, quien };
  if (dia >= hoy) return { tono: 'AMARILLO', ultima, quien };
  return { tono: diasHabiles(dia, hoy, feriados) <= 1 ? 'AMARILLO' : 'ROJO', ultima, quien };
}
