import type { DB } from '@/lib/db';
import { procesosElevados, NOMBRE_CATEGORIA, type CategoriaAccion } from '@/core/cartera/acciones_seace';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { estadoDe, type EstadoCartera } from '@/core/cartera/estado';

/**
 * El Centro de control, según el boceto de Willy del 2026-12-06.
 *
 * Responde cuatro cosas y nada más:
 *
 *   1. CUÁNTO VENCE      las presentaciones de los próximos 7, 14 o 30 días: la cifra, el gráfico por
 *                        fecha y la tabla de procesos salen de la misma lista, con el mismo filtro.
 *   2. CUÁNTO PREPARAMOS las propuestas en preparación y la suma de sus montos.
 *   3. CUÁNTO ENTRÓ      lo que el radar principal trajo hoy a la cartera.
 *   4. QUÉ AVISÓ EL SEACE elevaciones, bases integradas, buena pro, lo que detiene un proceso y las
 *                        fechas que se movieron. Nada más: el resto era ruido.
 *
 * «Qué hay que hacer» salió del Centro a pedido de Willy (6/12): la plataforma va a pedir menos cosas,
 * y lo que pida no se anuncia acá. Lo que no se sabe se sigue diciendo con su cuenta: las activas
 * sin fecha de presentación no pueden estar en el gráfico, así que se cuentan debajo.
 */

const sumarDias = (f: string, n: number): string => {
  const d = new Date(`${f}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
const ES_FECHA = /^\d{4}-\d{2}-\d{2}/;
const SOLO_FECHA = (f: string | null) => (f && ES_FECHA.test(f) ? f.slice(0, 10) : null);
/** '2026-11-25 10:30:00' → '25/11'. */
export const corta = (f: string | null) => (f && ES_FECHA.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : 'sin fecha');
/** El comienzo de un día de Lima, en el ISO de UTC que guardan `historial` y `acciones_seace`. */
const inicioDelDia = (dia: string) => `${dia}T05:00:00.000Z`;
const montoDe = (v: number | null) => (v && v > 0 ? v : null);

/**
 * Abierta y todavía por presentar: Por evaluar o En preparación. Una presentada ya no vence y una
 * descartada se cierra al descartarla, así que basta con la decisión y la fecha de cierre.
 *
 * EVALUANDO, el REVISAR retirado (migración 050), sigue en la lista: si una fila vieja quedó así,
 * `estadoDe` la muestra como Por evaluar y el Centro tiene que contarla igual que la cartera.
 */
const ABIERTA = `p.cerrado_en IS NULL AND COALESCE(p.decision, 'POR_REVISAR') IN ('POR_REVISAR', 'EVALUANDO', 'PARTICIPAR')`;

// ---------------------------------------------------------------------------------------------
// 1 · Las presentaciones del período
// ---------------------------------------------------------------------------------------------

export type Rango = 7 | 14 | 30;
export const RANGOS: readonly { dias: Rango; nombre: string }[] = [
  { dias: 7, nombre: '7 días' },
  { dias: 14, nombre: '14 días' },
  { dias: 30, nombre: '1 mes' },
];
/** 14 días si no se pidió otra cosa: es lo que Willy marcó en el boceto. */
export const rangoDe = (v: string | undefined): Rango => (v === '7' ? 7 : v === '30' ? 30 : 14);

/** Los estados que puede tener algo que todavía vence: los nombres y colores son los de la cartera. */
export type EstadoProceso = Extract<EstadoCartera, 'PREPARANDO' | 'POR_REVISAR'>;

export interface FilaProceso {
  clave: string;
  titulo: string;
  nomenclatura: string | null;
  entidad: string | null;
  monto: number | null;
  moneda: string | null;
  estado: EstadoProceso;
  fecha: string;
  hora: string | null;
  /** Días calendario desde hoy. */
  dias: number;
  /** La fecha salió de la ficha del SEACE o de los datos abiertos; si no, es la del Excel y está por confirmar. */
  confirmada: boolean;
  /** La última vez que alguien leyó la ficha del SEACE con la extensión. Nunca, si es null. */
  revisadaEn: string | null;
  /** Elevada al OECE sin pronunciamiento: la fecha puede moverse. */
  elevadaEl: string | null;
  href: string;
}

export interface Presentaciones {
  rango: Rango;
  desde: string;
  hasta: string;
  filas: FilaProceso[];
  /** Lo que no puede estar en el gráfico porque no tiene fecha de presentación. */
  sinFecha: {
    /** Del SEACE: la fecha se sabe al leer la ficha. */
    seace: number;
    /** Manuales y de Obras por Impuestos: no tienen ficha en el SEACE que la dé. */
    otras: number;
  };
}

/**
 * Las presentaciones de hoy a `hoy + rango`: lo abierto de la cartera que todavía no se presentó,
 * con lo que el radar principal trajo solo. Una presentada ya no vence.
 */
export function presentaciones(db: DB, hoy: string, rango: Rango = 14): Presentaciones {
  const hasta = sumarDias(hoy, rango);
  const elevadas = procesosElevados(db);

  const cartera = db
    .prepare(
      `SELECT p.id, p.nomenclatura, p.objeto, p.entidad, p.valor_referencial, p.moneda, p.decision, p.ultima_revision_ficha,
              substr(h.fecha, 1, 10) fecha, h.hora, h.fuente, h.estado_dato
       FROM hitos h
         JOIN procesos p ON p.id = h.proceso_id
       WHERE h.tipo = 'PRESENTACION' AND substr(h.fecha, 1, 10) BETWEEN ? AND ? AND ${ABIERTA}`,
    )
    .all(hoy, hasta) as {
    id: string; nomenclatura: string | null; objeto: string | null; entidad: string | null; valor_referencial: number | null; moneda: string | null;
    decision: string | null; ultima_revision_ficha: string | null; fecha: string; hora: string | null; fuente: string; estado_dato: string;
  }[];

  const filas: FilaProceso[] = cartera
    .filter((p) => ES_FECHA.test(p.fecha))
    .map((p) => ({
      clave: p.id,
      titulo: tituloConvocatoria(p.objeto, 120) ?? p.nomenclatura ?? p.id,
      nomenclatura: p.nomenclatura,
      entidad: p.entidad,
      monto: montoDe(p.valor_referencial),
      moneda: p.moneda,
      estado: estadoDe(p.decision ?? 'POR_REVISAR', null) as EstadoProceso,
      fecha: p.fecha,
      hora: p.hora,
      dias: diasEntre(hoy, p.fecha),
      confirmada: p.fuente === 'FICHA_SEACE' || p.fuente === 'SEACE' || p.estado_dato === 'CONFIRMADO',
      revisadaEn: p.ultima_revision_ficha,
      elevadaEl: elevadas.get(p.id) ?? null,
      href: `/convocatorias/${p.id}`,
    }));

  // Por fecha; el mismo día, primero lo que se prepara y después el monto mayor.
  const PESO: Record<EstadoProceso, number> = { PREPARANDO: 0, POR_REVISAR: 1 };
  filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || PESO[a.estado] - PESO[b.estado] || (b.monto ?? 0) - (a.monto ?? 0));

  const n = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
  const sinFecha = `SELECT COUNT(*) n FROM procesos p
         WHERE ${ABIERTA}
           AND NOT EXISTS (SELECT 1 FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION' AND h.fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*')`;
  return {
    rango,
    desde: hoy,
    hasta,
    filas,
    sinFecha: {
      seace: n(`${sinFecha} AND p.origen = 'SEACE' AND p.nomenclatura IS NOT NULL AND COALESCE(p.canal, '') <> 'OXI'`),
      otras: n(`${sinFecha} AND NOT (p.origen = 'SEACE' AND p.nomenclatura IS NOT NULL AND COALESCE(p.canal, '') <> 'OXI')`),
    },
  };
}

// ---------------------------------------------------------------------------------------------
// 2 · En preparación
// ---------------------------------------------------------------------------------------------

export interface EnPreparacion {
  n: number;
  /** La suma en soles de las que tienen monto. */
  monto: number;
  /** Sin valor referencial: el total es un piso. */
  sinMonto: number;
  /** En otra moneda: se cuentan pero no se suman. */
  otraMoneda: number;
  /**
   * Con la presentación ya pasada. Pasan solas a Presentadas al día siguiente (`pasarAPresentadas`),
   * salvo las elevadas al OECE, que esperan el pronunciamiento. Se cuentan aparte porque dicen cosas
   * distintas: unas se mueven en el próximo cuarto de hora y las otras no se mueven.
   */
  fechaPasada: { elevadas: number; porPasar: number };
  /**
   * Cada propuesta en soles con monto, de mayor a menor: la barra del Centro muestra si la suma es
   * una propuesta grande o varias parejas.
   */
  partes: { id: string; nombre: string; monto: number }[];
}

export function enPreparacion(db: DB, hoy: string): EnPreparacion {
  const filas = db
    .prepare(
      `SELECT p.id, p.valor_referencial, p.moneda, COALESCE(p.nomenclatura, p.objeto, p.id) nombre,
              (SELECT substr(h.fecha, 1, 10) FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') presentacion
       FROM procesos p
       WHERE p.decision = 'PARTICIPAR' AND p.cerrado_en IS NULL`,
    )
    .all() as { id: string; valor_referencial: number | null; moneda: string | null; nombre: string; presentacion: string | null }[];
  const elevados = procesosElevados(db);
  const r: EnPreparacion = { n: filas.length, monto: 0, sinMonto: 0, otraMoneda: 0, fechaPasada: { elevadas: 0, porPasar: 0 }, partes: [] };
  for (const f of filas) {
    if (f.presentacion && ES_FECHA.test(f.presentacion) && f.presentacion < hoy) r.fechaPasada[elevados.has(f.id) ? 'elevadas' : 'porPasar']++;
    if ((f.moneda ?? 'PEN') !== 'PEN') r.otraMoneda++;
    else if (montoDe(f.valor_referencial) == null) r.sinMonto++;
    else {
      r.monto += f.valor_referencial!;
      r.partes.push({ id: f.id, nombre: f.nombre, monto: f.valor_referencial! });
    }
  }
  r.partes.sort((a, b) => b.monto - a.monto);
  return r;
}

// ---------------------------------------------------------------------------------------------
// 3 · Detectadas
// ---------------------------------------------------------------------------------------------

export interface Detectadas {
  hoy: number;
  ayer: number;
  semana: number;
  /** Los siete días, del más antiguo a hoy, también los que no trajeron nada. */
  porDia: { dia: string; n: number }[];
}

/**
 * Lo que el radar trajo a la cartera hoy, ayer y en los últimos siete días (hoy incluido).
 *
 * Cuenta procesos, no detecciones: la misma convocatoria vista dos veces es una. El día es el de su
 * primera detección (día de Lima), el mismo que usa la cartera al filtrar (`procesosDetectados`).
 */
export function detectadas(db: DB, hoy: string): Detectadas {
  const cuenta = new Map(
    (
      db
        .prepare(
          `SELECT d, COUNT(*) n
           FROM (SELECT date(MIN(o.detectada_en), '-5 hours') d FROM oportunidades o WHERE o.proceso_id IS NOT NULL GROUP BY o.proceso_id)
           WHERE d BETWEEN @semana AND @hoy GROUP BY d`,
        )
        .all({ hoy, semana: sumarDias(hoy, -6) }) as { d: string; n: number }[]
    ).map((f) => [f.d, f.n]),
  );
  const porDia = Array.from({ length: 7 }, (_, i) => sumarDias(hoy, i - 6)).map((dia) => ({ dia, n: cuenta.get(dia) ?? 0 }));
  return { hoy: cuenta.get(hoy) ?? 0, ayer: cuenta.get(sumarDias(hoy, -1)) ?? 0, semana: porDia.reduce((t, d) => t + d.n, 0), porDia };
}

export interface FilaDetectada {
  clave: string;
  titulo: string;
  nomenclatura: string | null;
  entidad: string | null;
  monto: number | null;
  moneda: string | null;
  /** Cualquiera de los cuatro: lo detectado esta semana pudo ya descartarse o cerrarse sin GBO. */
  estado: EstadoCartera;
  /** El día de Lima de su primera detección. */
  detectadaEl: string;
  presentacion: string | null;
  hora: string | null;
  href: string;
}

/**
 * Los procesos detectados por primera vez entre dos días de Lima, ambos incluidos (pantalla de «Ver
 * lista», Willy, 7/12). Del 7.º día atrás a hoy son los que cuenta `detectadas().semana`: la misma
 * consulta de día, para que la lista y la cifra no difieran nunca. Del día más reciente al más viejo
 * y, dentro de cada día, primero el monto mayor, como el radar.
 */
export function detectadasEntre(db: DB, desde: string, hasta: string): FilaDetectada[] {
  const filas = db
    .prepare(
      `SELECT p.id, p.nomenclatura, p.objeto, p.entidad, p.valor_referencial, p.moneda, p.decision, p.cerrado_en, d.dia,
              (SELECT h.fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') presentacion,
              (SELECT h.hora FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') hora
       FROM (SELECT o.proceso_id, date(MIN(o.detectada_en), '-5 hours') dia FROM oportunidades o WHERE o.proceso_id IS NOT NULL GROUP BY o.proceso_id) d
         JOIN procesos p ON p.id = d.proceso_id
       WHERE d.dia BETWEEN ? AND ?`,
    )
    .all(desde, hasta) as {
    id: string; nomenclatura: string | null; objeto: string | null; entidad: string | null; valor_referencial: number | null; moneda: string | null;
    decision: string | null; cerrado_en: string | null; dia: string; presentacion: string | null; hora: string | null;
  }[];
  return filas
    .map((p) => ({
      clave: p.id,
      titulo: tituloConvocatoria(p.objeto, 120) ?? p.nomenclatura ?? p.id,
      nomenclatura: p.nomenclatura,
      entidad: p.entidad,
      monto: montoDe(p.valor_referencial),
      moneda: p.moneda,
      estado: estadoDe(p.decision ?? 'POR_REVISAR', p.cerrado_en),
      detectadaEl: p.dia,
      presentacion: SOLO_FECHA(p.presentacion),
      hora: p.hora,
      href: `/convocatorias/${p.id}`,
    }))
    .sort((a, b) => b.detectadaEl.localeCompare(a.detectadaEl) || (b.monto ?? -1) - (a.monto ?? -1));
}

// ---------------------------------------------------------------------------------------------
// 4 · Notificaciones
// ---------------------------------------------------------------------------------------------

/**
 * Las acciones del SEACE que se notifican. La postergación no: lo que importa de ella es la fecha
 * nueva, y ésa llega como «fechas movidas». La publicación de rutina tampoco. Una acción que el
 * sistema no reconoce sí, porque callarla sería no decir lo que no se sabe.
 */
const NOTIFICAN: readonly CategoriaAccion[] = [
  'ELEVACION', 'PRONUNCIAMIENTO', 'INTEGRACION', 'BUENA_PRO', 'CONSENTIMIENTO',
  'SUSPENSION', 'REANUDACION', 'NULIDAD', 'CANCELACION', 'DESIERTO', 'RETROTRAER', 'OTRA',
];

export type TipoNotificacion = 'FECHAS' | CategoriaAccion;
export const NOMBRE_NOTIFICACION: Record<TipoNotificacion, string> = {
  ...NOMBRE_CATEGORIA,
  FECHAS: 'Fechas movidas',
  ELEVACION: 'Elevación al OECE',
  OTRA: 'Acción sin clasificar',
};

export interface Notificacion {
  clave: string;
  tipo: TipoNotificacion;
  /** Qué pasó: las fechas de antes y de ahora, o la acción con su motivo. */
  detalle: string;
  /** Cuándo lo supo la plataforma (ISO, UTC). Ordena la lista y decide si el aviso vuelve. */
  cuando: string;
  /** La fecha que publicó la entidad, si es una acción del SEACE. */
  publicada: string | null;
  proceso: string;
  titulo: string;
  nomenclatura: string | null;
  href: string;
}

/** Cuántos días mira hacia atrás la lista. */
export const DIAS_NOTIFICACIONES = 14;
/** Una acción publicada hace más de un mes no es noticia aunque la ficha se lea por primera vez hoy. */
const ACCION_VIGENTE_DIAS = 30;
const HITOS: readonly string[] = ['PRESENTACION', 'BUENA_PRO', 'INTEGRACION', 'CONSULTAS'];
const NOMBRE_HITO: Record<string, string> = { PRESENTACION: 'Presentación', BUENA_PRO: 'Buena pro', INTEGRACION: 'Integración', CONSULTAS: 'Consultas' };

interface FilaHistorial {
  proceso_id: string;
  campo: string | null;
  valor_anterior: string | null;
  tipo: string;
  fecha: string;
  autor: string;
}

/**
 * ¿Movió una fecha alguien que no es uno mismo, fuera de la reimportación del Excel?
 *
 * El historial guarda todo y casi todo es ruido para esta pregunta. El 6/12, de 167 «fechas
 * movidas» en dos semanas, 49 eran la migración del Excel, 53 una reversión y 53 diferencias de
 * los datos abiertos que avisan pero no mueven nada. Lo que queda: lo que la ficha del SEACE o los
 * datos abiertos cambiaron de verdad, y lo que cambió otra persona.
 */
export function esFechaMovida(h: Pick<FilaHistorial, 'tipo' | 'autor'>, usuario: string): boolean {
  if (h.autor === 'reversion' || h.autor.startsWith('correccion-')) return false;
  const delSistema = h.autor === 'sistema';
  // DIFERENCIA del sistema: los datos abiertos dicen otra cosa y no pisan; es un aviso en la ficha.
  // DIFERENCIA de una persona: la extensión leyó la ficha con su clave y la fecha cambió.
  if (h.tipo === 'DIFERENCIA') return !delSistema;
  if (h.tipo === 'CAMBIO') return true;
  // Las fechas que el sistema mueve de verdad llegan como CAMBIO; sus EDICION fueron limpieza de pruebas.
  return h.tipo === 'EDICION' && h.autor !== usuario && !delSistema;
}

const llano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/**
 * El motivo, si dice algo que la acción no dice. El SEACE suele repetir el nombre de la acción
 * («Integración de Bases», «Motivo Elevacion de Observaciones»), y repetirlo es ruido.
 */
export function motivoUtil(accion: string, motivo: string | null): string | null {
  const m = (motivo ?? '').trim().replace(/^motivo:?\s*/i, '');
  if (!m) return null;
  const a = llano(accion);
  const x = llano(m);
  return a.includes(x) || x.includes(a) ? null : m;
}

export interface Notificaciones {
  filas: Notificacion[];
  /** Desde cuándo cuenta (ISO, UTC). */
  desde: string;
}

export function notificaciones(db: DB, usuario: string, hoy: string, dias = DIAS_NOTIFICACIONES): Notificaciones {
  const desde = inicioDelDia(sumarDias(hoy, -dias));
  const filas: Notificacion[] = [];

  // Acciones del SEACE. `leida_en` es la primera vez que la plataforma la vio: la tabla no repite
  // una acción ya anotada, así que releer la ficha no la vuelve a anunciar. Los procesos cerrados
  // entran: la buena pro, el desierto o la cancelación son justo lo que los cierra.
  const acciones = db
    .prepare(
      `SELECT a.id, a.proceso_id, a.accion, a.fecha, a.motivo, a.categoria, a.leida_en, p.nomenclatura, p.objeto
       FROM acciones_seace a JOIN procesos p ON p.id = a.proceso_id
       WHERE a.leida_en >= ? AND a.categoria IN (${NOTIFICAN.map(() => '?').join(', ')})
         AND COALESCE(p.decision, '') <> 'DESCARTADO'
         AND (a.fecha IS NULL OR substr(a.fecha, 1, 10) >= ?)`,
    )
    .all(desde, ...NOTIFICAN, sumarDias(hoy, -ACCION_VIGENTE_DIAS)) as {
    id: number; proceso_id: string; accion: string; fecha: string | null; motivo: string | null; categoria: CategoriaAccion; leida_en: string;
    nomenclatura: string | null; objeto: string | null;
  }[];
  for (const a of acciones) {
    const motivo = motivoUtil(a.accion, a.motivo);
    filas.push({
      clave: `A${a.id}`,
      tipo: a.categoria,
      detalle: [a.accion.trim(), a.fecha ? `publicada el ${corta(a.fecha)}` : null].filter(Boolean).join(', ') + (motivo ? `. ${motivo}` : ''),
      cuando: a.leida_en,
      publicada: SOLO_FECHA(a.fecha),
      proceso: a.proceso_id,
      titulo: tituloConvocatoria(a.objeto, 120) ?? a.nomenclatura ?? a.proceso_id,
      nomenclatura: a.nomenclatura,
      href: `/convocatorias/${a.proceso_id}`,
    });
  }

  // Fechas movidas, netas: de la que regía al comienzo del período a la que rige hoy. El historial
  // guarda cada paso, también los que se deshicieron, y contar el intermedio sería anunciar un
  // cambio que no existe. Lo que sólo movió la reimportación del Excel no se anuncia: lo escribió GBO.
  const historial = db
    .prepare(
      `SELECT h.proceso_id, h.campo, h.valor_anterior, h.tipo, h.fecha, h.autor, p.nomenclatura, p.objeto
       FROM historial h JOIN procesos p ON p.id = h.proceso_id
       WHERE h.fecha >= ? AND h.campo IN (${HITOS.map((t) => `'hito.${t}'`).join(', ')})
         AND p.cerrado_en IS NULL AND COALESCE(p.decision, '') <> 'DESCARTADO'
       ORDER BY h.id DESC`,
    )
    .all(desde) as (FilaHistorial & { nomenclatura: string | null; objeto: string | null })[];
  const vigente = db.prepare(`SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = ? ORDER BY id DESC LIMIT 1`);

  const netos = new Map<string, { fila: (typeof historial)[number]; realEn: string; antes: string | null }>();
  for (const h of historial) {
    const clave = `${h.proceso_id}|${h.campo}`;
    const n = netos.get(clave) ?? { fila: h, realEn: '', antes: null };
    const movida = h.tipo !== 'MIGRACION' && esFechaMovida(h, usuario);
    if (movida && h.fecha > n.realEn) n.realEn = h.fecha;
    // Se recorre de lo más nuevo a lo más viejo: el «anterior» es el que regía antes del primer
    // movimiento que se anuncia. Lo que el Excel movió antes no es noticia; si se tomara, una lectura
    // revertida (el historial no se borra) anunciaría el cambio de la migración (PRO-0044, 7/12).
    if (movida) n.antes = SOLO_FECHA(h.valor_anterior);
    netos.set(clave, n);
  }
  const porProceso = new Map<string, { fila: (typeof historial)[number]; cuando: string; cambios: { tipo: string; antes: string; ahora: string | null }[] }>();
  for (const { fila, realEn, antes } of netos.values()) {
    if (!realEn || !antes) continue; // nadie de fuera la movió, o no había fecha: apareció, no se movió
    const tipo = fila.campo!.slice(5);
    const ahora = SOLO_FECHA((vigente.get(fila.proceso_id, tipo) as { fecha: string | null } | undefined)?.fecha ?? null);
    if (ahora === antes) continue; // volvió a donde estaba, o sólo cambió la hora
    const p = porProceso.get(fila.proceso_id) ?? { fila, cuando: realEn, cambios: [] };
    if (realEn > p.cuando) p.cuando = realEn;
    p.cambios.push({ tipo, antes, ahora });
    porProceso.set(fila.proceso_id, p);
  }
  for (const [proceso, { fila, cuando, cambios }] of porProceso) {
    cambios.sort((a, b) => HITOS.indexOf(a.tipo) - HITOS.indexOf(b.tipo));
    filas.push({
      clave: `F${proceso}`,
      tipo: 'FECHAS',
      detalle: cambios.map((c) => `${NOMBRE_HITO[c.tipo]}: ${corta(c.antes)} → ${c.ahora ? corta(c.ahora) : 'sin fecha'}`).join(' · '),
      cuando,
      publicada: null,
      proceso,
      titulo: tituloConvocatoria(fila.objeto, 120) ?? fila.nomenclatura ?? proceso,
      nomenclatura: fila.nomenclatura,
      href: `/convocatorias/${proceso}`,
    });
  }

  filas.sort((a, b) => b.cuando.localeCompare(a.cuando) || a.clave.localeCompare(b.clave));
  return { filas, desde };
}
