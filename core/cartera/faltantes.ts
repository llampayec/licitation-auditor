import type { DB } from '@/lib/db';
import { GRACIA_DIAS } from '@/core/cartera/clasificacion';
import { procesosElevados } from '@/core/cartera/acciones_seace';
import { resumenPostor } from '@/core/repositorio/repo';
import { filas as filasDelPlantel, plantelDe } from '@/core/plantel/repo';

/**
 * Qué le falta a una convocatoria para poder presentarse, en una frase.
 *
 * La plataforma ya sabía las piezas sueltas —si tiene responsable, si hay candidato a postor, si el
 * plantel está armado, cuántas tareas del expediente están hechas, si las fechas se verificaron—
 * repartidas en cinco pantallas distintas. Nunca las sumaba. Esto las suma.
 *
 * Es la misma frase en el inicio y en la página de la convocatoria, calculada una sola vez acá: si
 * cada pantalla la arma a su manera, dicen cosas distintas de lo mismo y ninguna se vuelve confiable.
 *
 * El orden de la lista es el orden del trabajo, no el de la urgencia: primero se decide, después se
 * ve con quién, después quién la lleva, después el equipo y recién entonces el expediente. Así la
 * frase se lee como se trabaja.
 */

export type ClaveFaltante =
  | 'DECIDIR'
  | 'POSTOR'
  | 'RESPONSABLE'
  | 'PLANTEL'
  | 'EXPEDIENTE'
  | 'REVISAR_SEACE'
  | 'CONFIRMAR_FECHAS'
  | 'CONFIRMAR_PRESENTACION'
  | 'VERIFICAR_VENCIDA';

export interface Faltante {
  clave: ClaveFaltante;
  /** En infinitivo y en minúscula, para encadenarse en la frase: «elegir con quién se presenta». */
  frase: string;
  /** El texto del botón. */
  accion: string;
  /** Una o dos palabras para la tabla densa del centro, donde no se lee: se reconoce. */
  token: string;
  /** Si impide presentar la propuesta, o solo conviene resolverlo. */
  bloquea: boolean;
}

export interface Veredicto {
  proceso: string;
  faltantes: Faltante[];
  /**
   * Nada de lo que falta impide presentar.
   *
   * Es la distinción que hace la lista de verificaciones de un cambio de código: unas cosas
   * bloquean y otras solo conviene resolverlas. Sin ella, «le faltan tres cosas» no dice si la
   * propuesta se puede presentar mañana o no, que es la única pregunta que importa el día anterior.
   */
  listo: boolean;
  /** Lo que impide presentar, de lo que falta. */
  bloqueantes: Faltante[];
  /** La frase lista para mostrar, o null cuando no le falta nada. */
  texto: string | null;
  /** Lo primero que conviene hacer, que es el botón principal de la pantalla. */
  siguiente: Faltante | null;
  /**
   * Hechos que explican el estado y no son tareas de nadie: una elevación al OECE, por ejemplo,
   * deja el cronograma en suspenso y no hay nada que hacer hasta el pronunciamiento.
   */
  advertencias: string[];
  /** Nada que hacer porque la convocatoria está cerrada, resuelta o en suspenso. */
  enSuspenso: boolean;
}

interface Fila {
  id: string;
  decision: string | null;
  responsable_id: string | null;
  cerrado_en: string | null;
  cambio_cronograma_en: string | null;
  ultima_revision_ficha: string | null;
  situacion: string | null;
  resultado: string | null;
  presentacion: string | null;
}

const DECIDIDAS = new Set(['PARTICIPAR', 'PRESENTADO']);

/**
 * Días que una convocatoria recién vencida sigue a la vista.
 *
 * Una fecha de presentación puede estar mal: el cronograma se movió y nadie leyó la ficha, o el
 * dato vino torcido del Excel. Durante una semana la convocatoria sigue apareciendo con el aviso,
 * para que se corrija si fue un error administrativo. Pasada esa semana, venció de verdad.
 */


/** Días corridos desde una fecha. La ventana de gracia la define `clasificacion.ts`. */
const diasDesde = (f: string, hoy: string): number => {
  const a = Date.parse(`${f.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${hoy}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) ? 0 : Math.round((b - a) / 86_400_000);
};

const dia = (f: string | null): string => (f && /^\d{4}-\d{2}-\d{2}/.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '');

/**
 * «a, b y c». Con más de tres, las tres primeras separadas por comas y el resto contado:
 * «a, b, c y dos cosas más». Encadenar cuatro cosas con «y» dos veces se lee mal y se entiende peor.
 */
function enUnaFrase(fs: Faltante[]): string | null {
  if (fs.length === 0) return null;
  const visibles = fs.slice(0, 3).map((f) => f.frase);
  const resto = fs.length - visibles.length;
  const cuerpo =
    resto > 0
      ? `${visibles.join(', ')} y ${resto === 1 ? 'una cosa más' : `${resto} cosas más`}`
      : visibles.length === 1
        ? visibles[0]!
        : `${visibles.slice(0, -1).join(', ')} y ${visibles[visibles.length - 1]}`;
  return `${cuerpo.charAt(0).toUpperCase()}${cuerpo.slice(1)}.`;
}

/** Cuántas tareas del expediente quedan, sin contar las opcionales ni las marcadas como que no aplican. */
function expediente(db: DB, procesoId: string): { total: number; hechas: number; pendientes: number } {
  const r = db
    .prepare(
      `SELECT COUNT(*) total,
              SUM(a.hecha_en IS NOT NULL) hechas,
              SUM(a.hecha_en IS NULL AND a.opcional = 1) opcionales
       FROM actividades a
         JOIN pasos_postulacion pp ON pp.id = a.paso_id
         JOIN postulaciones po ON po.id = pp.postulacion_id
       WHERE po.proceso_id = ? AND a.no_aplica_en IS NULL
         AND NOT EXISTS (SELECT 1 FROM actividades h WHERE h.padre_id = a.id AND h.no_aplica_en IS NULL)`,
    )
    .get(procesoId) as { total: number; hechas: number | null; opcionales: number | null };
  const total = r.total ?? 0;
  const hechas = r.hechas ?? 0;
  return { total, hechas, pendientes: Math.max(0, total - hechas - (r.opcionales ?? 0)) };
}

/**
 * El veredicto de una convocatoria.
 *
 * `elevados` se pasa ya calculado cuando se piden varios veredicos seguidos, para no repetir la
 * misma consulta una vez por convocatoria.
 */
export function veredictoDe(db: DB, procesoId: string, hoy: string, elevados?: Map<string, string | null>): Veredicto {
  const p = db
    .prepare(
      `SELECT p.id, p.decision, p.responsable_id, p.cerrado_en, p.cambio_cronograma_en, p.ultima_revision_ficha,
              po.situacion, po.resultado,
              (SELECT fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION') presentacion
       FROM procesos p LEFT JOIN postulaciones po ON po.proceso_id = p.id
       WHERE p.id = ?`,
    )
    .get(procesoId) as Fila | undefined;

  const vacio: Veredicto = { proceso: procesoId, faltantes: [], listo: true, bloqueantes: [], texto: null, siguiente: null, advertencias: [], enSuspenso: true };
  if (!p) return vacio;

  // Cerrada, ganada o perdida: ya no hay trabajo por delante.
  if (p.cerrado_en || p.resultado || p.situacion === 'GANADA' || p.situacion === 'NO_GANADA' || p.decision === 'DESCARTADO') return vacio;

  const advertencias: string[] = [];
  const elev = (elevados ?? procesosElevados(db)).get(p.id);
  if (elev !== undefined) {
    const f = dia(elev);
    advertencias.push(`Está elevada al OECE${f ? ` desde el ${f}` : ''}: el cronograma queda en suspenso hasta el pronunciamiento.`);
    // Mientras no haya pronunciamiento no corre ninguna fecha, así que pedir tareas sería pedir
    // trabajo sobre un cronograma que no existe.
    return { ...vacio, advertencias };
  }

  const fs: Faltante[] = [];
  const decidida = DECIDIDAS.has(p.decision ?? '');
  const presentada = p.situacion === 'PRESENTADA' || p.decision === 'PRESENTADO';

  if (presentada) {
    return { ...vacio, advertencias };
  }

  const paso = Boolean(p.presentacion && p.presentacion.slice(0, 10) < hoy);

  // La presentación pasó y nadie había decidido postular: el tren ya salió. Pedir que se decida
  // ahora es pedir trabajo sobre una convocatoria que cerró, y son justo las que llenan la cartera
  // con años viejos. No pide nada; queda dicho por qué, para que se pueda cerrar.
  if (paso && !decidida) {
    const dias = diasDesde(p.presentacion!, hoy);
    if (dias > GRACIA_DIAS) {
      advertencias.push(`La presentación pasó el ${dia(p.presentacion)} sin que se decidiera: ya no se puede postular.`);
      return { ...vacio, advertencias };
    }
    // Dentro de la semana de gracia: puede ser que la fecha esté mal y el cronograma se haya movido.
    const f: Faltante = {
      clave: 'VERIFICAR_VENCIDA',
      frase: 'confirmar que venció, o corregir la fecha si se movió',
      accion: 'Revisar en el SEACE',
      token: '¿Venció?',
      bloquea: false,
    };
    advertencias.push(
      `Figura vencida desde el ${dia(p.presentacion)}${dias === 0 ? '' : `, hace ${dias} ${dias === 1 ? 'día' : 'días'}`}, y nadie decidió. Si la fecha está mal, se corrige revisando la ficha.`,
    );
    return { proceso: p.id, faltantes: [f], listo: false, bloqueantes: [], texto: enUnaFrase([f]), siguiente: f, advertencias, enSuspenso: false };
  }

  // Ya pasó la fecha y nadie dijo si se presentó: eso es lo único que importa de esta convocatoria.
  if (decidida && paso) {
    const f: Faltante = { clave: 'CONFIRMAR_PRESENTACION', frase: 'confirmar si se presentó', accion: 'Confirmar si se presentó', token: '¿Se presentó?', bloquea: true };
    return { proceso: p.id, faltantes: [f], listo: false, bloqueantes: [f], texto: enUnaFrase([f]), siguiente: f, advertencias, enSuspenso: false };
  }

  if (!decidida) fs.push({ clave: 'DECIDIR', frase: 'decidir si se postula', accion: 'Decidir si se postula', token: 'Decidir', bloquea: true });

  if (resumenPostor(db, p.id).candidatos.length === 0) {
    fs.push({ clave: 'POSTOR', frase: 'elegir con quién se presenta', accion: 'Elegir la empresa', token: 'Postor', bloquea: true });
  }

  if (!p.responsable_id) fs.push({ clave: 'RESPONSABLE', frase: 'asignar responsable', accion: 'Asignar responsable', token: 'Responsable', bloquea: false });

  const plantel = plantelDe(db, p.id);
  if (!plantel) {
    fs.push({ clave: 'PLANTEL', frase: 'armar el plantel', accion: 'Armar el plantel', token: 'Plantel', bloquea: true });
  } else {
    const puestos = filasDelPlantel(db, plantel.id);
    const faltan = puestos.filter((f) => !f.persona).length;
    if (faltan > 0) {
      fs.push({
        clave: 'PLANTEL',
        frase: `cubrir ${faltan} ${faltan === 1 ? 'puesto del plantel' : 'puestos del plantel'}`,
        accion: 'Completar el plantel',
        token: `Plantel ${puestos.length - faltan}/${puestos.length}`,
        bloquea: true,
      });
    }
  }

  if (decidida) {
    const e = expediente(db, p.id);
    if (e.pendientes > 0) {
      fs.push({
        clave: 'EXPEDIENTE',
        frase: `terminar ${e.pendientes} ${e.pendientes === 1 ? 'tarea del expediente' : 'tareas del expediente'}`,
        accion: 'Abrir el expediente',
        token: `${e.pendientes} ${e.pendientes === 1 ? 'tarea' : 'tareas'}`,
        bloquea: true,
      });
    }
  }

  // Las fechas van al final de la frase y nunca bloquean: no impiden presentar, pero si están mal
  // todo lo anterior se planifica contra un cronograma viejo.
  if (!p.ultima_revision_ficha) {
    fs.push({ clave: 'REVISAR_SEACE', frase: 'revisar la ficha en el SEACE', accion: 'Revisar en el SEACE', token: 'Revisar SEACE', bloquea: false });
  } else if (p.cambio_cronograma_en) {
    fs.push({ clave: 'CONFIRMAR_FECHAS', frase: 'confirmar las fechas que se movieron', accion: 'Confirmar las fechas', token: 'Fechas', bloquea: false });
  }

  const bloqueantes = fs.filter((f) => f.bloquea);
  return {
    proceso: p.id,
    faltantes: fs,
    listo: bloqueantes.length === 0,
    bloqueantes,
    texto: enUnaFrase(fs),
    siguiente: bloqueantes[0] ?? fs[0] ?? null,
    advertencias,
    enSuspenso: false,
  };
}

/** Los veredictos de varias convocatorias, con una sola consulta de elevaciones para todas. */
export function veredictos(db: DB, procesos: string[], hoy: string): Map<string, Veredicto> {
  const elevados = procesosElevados(db);
  return new Map(procesos.map((id) => [id, veredictoDe(db, id, hoy, elevados)]));
}
