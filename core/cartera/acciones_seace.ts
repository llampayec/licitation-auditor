import type { DB } from '@/lib/db';
import { ahoraISO, registrarHistorial } from '@/core/cartera/db/repo';

/**
 * «Ver acciones generales al procedimiento» del SEACE: lo que la entidad publicó sobre el proceso después de convocarlo.
 * El nombre de la acción es fijo del SEACE y decide la categoría; el motivo es texto libre y se guarda tal cual.
 * Formas comprobadas en el SEACE el 16/11/2026: «Elevacion de observaciones ante el OSCE», «Pronunciamiento de la Entidad»,
 * «Integracion de bases», «Postergación», «Publicación de convocatoria», «Publicación de Presupuesto»,
 * «Nueva publicación de documentos de Rectificación de Expediente».
 */

export const CATEGORIAS = [
  'ELEVACION',
  'PRONUNCIAMIENTO',
  'INTEGRACION',
  'POSTERGACION',
  'SUSPENSION',
  'REANUDACION',
  'NULIDAD',
  'CANCELACION',
  'DESIERTO',
  'RETROTRAER',
  'BUENA_PRO',
  'CONSENTIMIENTO',
  'RUTINA',
  'OTRA',
] as const;
export type CategoriaAccion = (typeof CATEGORIAS)[number];

export const NOMBRE_CATEGORIA: Record<CategoriaAccion, string> = {
  ELEVACION: 'Elevado',
  PRONUNCIAMIENTO: 'Pronunciamiento',
  INTEGRACION: 'Bases integradas',
  POSTERGACION: 'Postergación',
  SUSPENSION: 'Suspendido',
  REANUDACION: 'Reanudado',
  NULIDAD: 'Nulidad',
  CANCELACION: 'Cancelado',
  DESIERTO: 'Desierto',
  RETROTRAER: 'Retrotraído',
  BUENA_PRO: 'Buena pro',
  CONSENTIMIENTO: 'Consentimiento',
  RUTINA: 'Publicación',
  OTRA: 'Acción nueva',
};

/** Acciones que pueden mover el cronograma o detener el proceso: piden revisar la ficha. */
const PIDEN_REVISION: ReadonlySet<CategoriaAccion> = new Set(['ELEVACION', 'POSTERGACION', 'SUSPENSION', 'REANUDACION', 'NULIDAD', 'CANCELACION', 'DESIERTO', 'RETROTRAER', 'OTRA']);

const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');

/**
 * Palabras que reconocen cada acción. Se comparan sin tildes ni mayúsculas, como parte del texto.
 * Una línea que empieza con «excepto:» descarta la categoría si aparece esa palabra (por ejemplo, la solicitud de
 * pronunciamiento es una elevación, no un pronunciamiento). El orden importa: gana la primera categoría que coincide.
 * Se editan en Configuración; estas son las de partida.
 */
export const ORDEN_RECONOCIMIENTO = [
  'PRONUNCIAMIENTO', 'ELEVACION', 'INTEGRACION', 'REANUDACION', 'SUSPENSION', 'NULIDAD', 'CANCELACION',
  'DESIERTO', 'RETROTRAER', 'POSTERGACION', 'CONSENTIMIENTO', 'BUENA_PRO', 'RUTINA',
] as const satisfies readonly CategoriaAccion[];
export type CategoriaReconocible = (typeof ORDEN_RECONOCIMIENTO)[number];

export const PALABRAS_INICIALES: Record<CategoriaReconocible, string[]> = {
  PRONUNCIAMIENTO: ['pronunciamiento', 'excepto: solicitud', 'excepto: elevacion'],
  ELEVACION: ['elevacion', 'elevad', 'se eleva', 'cuestionamiento', 'solicitud de pronunciamiento', 'solicitud de emision de pronunciamiento'],
  INTEGRACION: ['integracion de bases', 'integracion de las bases', 'bases integradas'],
  REANUDACION: ['reanudacion', 'reanuda'],
  SUSPENSION: ['suspension', 'suspende'],
  NULIDAD: ['nulidad', 'declara nulo'],
  CANCELACION: ['cancelacion', 'cancelado'],
  DESIERTO: ['desierto', 'desierta'],
  RETROTRAER: ['retrotra'],
  POSTERGACION: ['postergacion', 'prorroga', 'reprogramacion'],
  CONSENTIMIENTO: ['consentimiento'],
  BUENA_PRO: ['buena pro', 'otorgamiento'],
  RUTINA: ['publicacion de convocatoria', 'publicacion de la convocatoria', 'presupuesto', 'rectificacion', 'nueva publicacion', 'publicacion de documentos'],
};

export type PalabrasAcciones = Record<CategoriaReconocible, string[]>;

export function leerPalabras(db: DB): PalabrasAcciones {
  const fila = db.prepare(`SELECT valor FROM configuracion WHERE clave = 'acciones_palabras'`).get() as { valor: string } | undefined;
  if (!fila) return PALABRAS_INICIALES;
  try {
    const guardadas = JSON.parse(fila.valor) as Partial<PalabrasAcciones>;
    return Object.fromEntries(ORDEN_RECONOCIMIENTO.map((c) => [c, guardadas[c] ?? PALABRAS_INICIALES[c]])) as PalabrasAcciones;
  } catch {
    return PALABRAS_INICIALES;
  }
}

function coincide(texto: string, palabras: string[]): boolean {
  const t = sinTildes(texto);
  const excepto = palabras.filter((p) => /^excepto:/i.test(p.trim())).map((p) => sinTildes(p.replace(/^\s*excepto:/i, '')).trim()).filter(Boolean);
  const si = palabras.filter((p) => !/^excepto:/i.test(p.trim())).map((p) => sinTildes(p)).filter((p) => p.trim());
  return si.some((p) => t.includes(p)) && !excepto.some((p) => t.includes(p));
}

/** Categoría de una acción: primero por su nombre (fijo del SEACE); si no se reconoce, por el motivo. */
export function categoriaDe(accion: string, motivo: string | null = null, palabras: PalabrasAcciones = PALABRAS_INICIALES): CategoriaAccion {
  for (const texto of [accion, motivo]) {
    if (!texto) continue;
    const c = ORDEN_RECONOCIMIENTO.find((cat) => coincide(texto, palabras[cat]));
    if (c) return c;
  }
  return 'OTRA';
}

/** Vuelve a clasificar todas las acciones guardadas con las palabras vigentes. Devuelve cuántas cambiaron. */
export function reclasificarAcciones(db: DB): number {
  const palabras = leerPalabras(db);
  const filas = db.prepare('SELECT id, accion, motivo, categoria FROM acciones_seace').all() as { id: number; accion: string; motivo: string | null; categoria: string }[];
  const actualizar = db.prepare('UPDATE acciones_seace SET categoria = ? WHERE id = ?');
  let n = 0;
  db.transaction(() => {
    for (const f of filas) {
      const c = categoriaDe(f.accion, f.motivo, palabras);
      if (c !== f.categoria) {
        actualizar.run(c, f.id);
        n++;
      }
    }
  })();
  return n;
}

/** Acciones que ninguna palabra reconoce, agrupadas por nombre: sirven para agregar palabras nuevas. */
export function accionesSinReconocer(db: DB): { accion: string; veces: number; motivo: string | null; nomenclatura: string | null }[] {
  return db
    .prepare(
      `SELECT a.accion, COUNT(*) AS veces, MAX(a.motivo) AS motivo, MAX(p.nomenclatura) AS nomenclatura
       FROM acciones_seace a JOIN procesos p ON p.id = a.proceso_id WHERE a.categoria = 'OTRA' GROUP BY a.accion ORDER BY veces DESC LIMIT 30`,
    )
    .all() as { accion: string; veces: number; motivo: string | null; nomenclatura: string | null }[];
}

/** «2026-07-15 11:22:13.0» o «15/07/2026 11:22» → «2026-07-15 11:22:13». */
export function fechaAccion(t: string | null | undefined): string | null {
  if (!t) return null;
  const iso = t.match(/(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}${iso[4] ? ` ${iso[4]}:${iso[5]}:${iso[6] ?? '00'}` : ''}`;
  const pe = t.match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (pe) return `${pe[3]}-${pe[2]}-${pe[1]}${pe[4] ? ` ${pe[4]}:${pe[5]}:${pe[6] ?? '00'}` : ''}`;
  return null;
}

export interface AccionLeida {
  nro?: number | null;
  accion: string;
  fecha?: string | null;
  motivo?: string | null;
}

export interface AccionSeace {
  nro: number | null;
  accion: string;
  fecha: string | null;
  motivo: string | null;
  categoria: CategoriaAccion;
}

/** Guarda las acciones leídas. Las nuevas quedan en el historial y, si pueden mover el cronograma, marcan la ficha para revisar. */
export function registrarAcciones(db: DB, procesoId: string, leidas: AccionLeida[], usuario: string): { nuevas: AccionSeace[]; total: number } {
  const ahora = ahoraISO();
  const nuevas: AccionSeace[] = [];
  const palabras = leerPalabras(db);
  db.transaction(() => {
    const insertar = db.prepare(
      `INSERT OR IGNORE INTO acciones_seace (proceso_id, nro, accion, fecha, motivo, categoria, leida_en, autor) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const l of leidas) {
      const accion = l.accion.replace(/\s+/g, ' ').trim();
      if (!accion) continue;
      const motivo = l.motivo?.replace(/\s+/g, ' ').trim() || null;
      const a: AccionSeace = { nro: l.nro ?? null, accion, fecha: fechaAccion(l.fecha), motivo, categoria: categoriaDe(accion, motivo, palabras) };
      // El índice único no distingue nulos: se compara a mano para no duplicar acciones sin fecha o sin motivo.
      const ya = db.prepare('SELECT 1 FROM acciones_seace WHERE proceso_id = ? AND accion = ? AND fecha IS ? AND motivo IS ?').get(procesoId, a.accion, a.fecha, a.motivo);
      if (ya) continue;
      if (insertar.run(procesoId, a.nro, a.accion, a.fecha, a.motivo, a.categoria, ahora, usuario).changes) nuevas.push(a);
    }
    db.prepare('UPDATE procesos SET acciones_leidas_en = ? WHERE id = ?').run(ahora, procesoId);
    const yaHabia = (db.prepare('SELECT COUNT(*) AS n FROM acciones_seace WHERE proceso_id = ?').get(procesoId) as { n: number }).n > nuevas.length;
    for (const a of nuevas) {
      // La primera lectura carga la historia completa: solo se anotan las acciones relevantes, no las publicaciones de rutina.
      if (!yaHabia && a.categoria === 'RUTINA') continue;
      registrarHistorial(db, {
        autor: usuario,
        proceso_id: procesoId,
        campo: 'accion_seace',
        valor_nuevo: `${a.accion}${a.fecha ? ` (${a.fecha.slice(0, 10)})` : ''}${a.motivo && a.motivo !== a.accion ? `: ${a.motivo}` : ''}`.slice(0, 400),
        tipo: 'AVISO',
      });
    }
    // Una acción nueva que puede mover el cronograma pide revisar la ficha. En la primera lectura solo cuenta si es reciente.
    const limite = new Date(Date.now() - 14 * 86400_000).toISOString().slice(0, 10);
    const alarma = nuevas.filter((a) => PIDEN_REVISION.has(a.categoria) && (yaHabia || (a.fecha ?? '') >= limite)).at(-1);
    if (alarma)
      db.prepare('UPDATE procesos SET revision_pendiente = 1, motivo_revision = ? WHERE id = ?').run(
        `${NOMBRE_CATEGORIA[alarma.categoria]} en el SEACE${alarma.fecha ? ` el ${alarma.fecha.slice(8, 10)}/${alarma.fecha.slice(5, 7)}` : ''}${alarma.motivo && alarma.motivo !== alarma.accion ? `: ${alarma.motivo}` : ''}. Conviene revisar si el cronograma cambió.`.slice(0, 300),
        procesoId,
      );
  })();
  const total = (db.prepare('SELECT COUNT(*) AS n FROM acciones_seace WHERE proceso_id = ?').get(procesoId) as { n: number }).n;
  return { nuevas, total };
}

export function accionesDe(db: DB, procesoId: string): AccionSeace[] {
  return db
    .prepare('SELECT nro, accion, fecha, motivo, categoria FROM acciones_seace WHERE proceso_id = ? ORDER BY fecha IS NULL, fecha, nro')
    .all(procesoId) as AccionSeace[];
}

export interface EstadoSeace {
  /** Elevado al OECE y sin pronunciamiento publicado después. */
  elevado: { fecha: string | null; motivo: string | null } | null;
  pronunciamiento: string | null;
  integradas: string | null;
  postergacion: { fecha: string | null; motivo: string | null } | null;
  /** Suspensión, nulidad, cancelación, desierto o retrotraer vigente (la última acción fuerte, si no hubo reanudación después). */
  alerta: { categoria: CategoriaAccion; fecha: string | null; motivo: string | null } | null;
  leidasEn: string | null;
}

export function estadoSeace(db: DB, procesoId: string): EstadoSeace {
  const acciones = accionesDe(db, procesoId);
  const leidasEn = (db.prepare('SELECT acciones_leidas_en AS v FROM procesos WHERE id = ?').get(procesoId) as { v: string | null } | undefined)?.v ?? null;
  const ultima = (c: CategoriaAccion) => acciones.filter((a) => a.categoria === c).at(-1) ?? null;
  const elev = ultima('ELEVACION');
  const pron = ultima('PRONUNCIAMIENTO');
  const elevado = elev && !(pron && (pron.fecha ?? '') >= (elev.fecha ?? '')) ? { fecha: elev.fecha, motivo: elev.motivo } : null;
  const fuertes = acciones.filter((a) => ['SUSPENSION', 'NULIDAD', 'CANCELACION', 'DESIERTO', 'RETROTRAER', 'REANUDACION'].includes(a.categoria));
  const fuerte = fuertes.at(-1);
  const post = ultima('POSTERGACION');
  return {
    elevado,
    pronunciamiento: pron?.fecha ?? null,
    integradas: ultima('INTEGRACION')?.fecha ?? null,
    postergacion: post ? { fecha: post.fecha, motivo: post.motivo } : null,
    alerta: fuerte && fuerte.categoria !== 'REANUDACION' ? { categoria: fuerte.categoria, fecha: fuerte.fecha, motivo: fuerte.motivo } : null,
    leidasEn,
  };
}

/** Procesos elevados (sin pronunciamiento posterior), para la cartera. */
export function procesosElevados(db: DB): Map<string, string | null> {
  const filas = db
    .prepare(
      `SELECT e.proceso_id, MAX(e.fecha) AS fecha FROM acciones_seace e
       WHERE e.categoria = 'ELEVACION'
       GROUP BY e.proceso_id
       HAVING MAX(e.fecha) > COALESCE((SELECT MAX(p.fecha) FROM acciones_seace p WHERE p.proceso_id = e.proceso_id AND p.categoria = 'PRONUNCIAMIENTO'), '')`,
    )
    .all() as { proceso_id: string; fecha: string | null }[];
  return new Map(filas.map((f) => [f.proceso_id, f.fecha]));
}
