import type { DB } from '@/lib/db';
import { ahoraISO, editarEquipo, escribirSistema, obtenerProceso, registrarHistorial } from '@/core/cartera/db/repo';
import { procesosElevados } from '@/core/cartera/acciones_seace';
import { NOMBRE_RESULTADO, type Resultado } from '@/core/cartera/estado';
import { actualizarPostulacion, postulacionDe } from '@/core/postulaciones/db/repo';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { sumarDias } from '@/core/cartera/engine/deadlines';
import { GRACIA_DIAS } from '@/core/cartera/clasificacion';
import { ETAPAS_CERRADAS } from '@/core/cartera/engine/lifecycle';
import { ErrorDeUso } from '@/core/resultado';

/**
 * Lo que cambia el estado de una convocatoria: la decisión de una persona, el resultado de la
 * buena pro y el paso solo de En preparación a Presentada.
 *
 * Todo escribe en `procesos.decision` y `procesos.cerrado_en`, que son las dos fuentes del estado
 * (`estado.ts`), y deja su rastro en el historial. Nada escribe ya `postulaciones.situacion`: la
 * columna queda en la base porque las migraciones sólo van hacia adelante, pero no se lee.
 */

/** Preparar propuesta, Volver a evaluar y Descartar. REVISAR (EVALUANDO) se retiró el 2026-12-06. */
export const DECISIONES_PERSONA = ['PARTICIPAR', 'POR_REVISAR', 'DESCARTADO'] as const;

/**
 * Cuándo una convocatoria que GBO no tomó ya terminó: el registro publicó una señal de cierre, la
 * corrida diaria la dejó en una etapa cerrada (consentida, desierta o cancelada) o la presentación
 * pasó hace más de la semana de gracia. El parámetro es la fecha límite
 * (`hoy - GRACIA_DIAS`). Es la misma condición para el cierre automático (`incorporacion.ts`) y
 * para saber si «Volver a evaluar» duraría: una sola regla en un solo sitio.
 */
export const VENCIDA_SIN_GBO = `(EXISTS (SELECT 1 FROM oportunidades o WHERE o.proceso_id = p.id AND o.senal_cierre IS NOT NULL)
  OR IFNULL(p.etapa, '') IN (${[...ETAPAS_CERRADAS].map((e) => `'${e}'`).join(', ')})
  OR (SELECT substr(h.fecha, 1, 10) FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION'
        AND h.fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*') < ?)`;

/** Si la pasada sin GBO la cerraría hoy: entonces «Volver a evaluar» no la puede reabrir. */
export function vencidaSinGbo(db: DB, procesoId: string, hoy: string): boolean {
  return !!db.prepare(`SELECT 1 FROM procesos p WHERE p.id = ? AND ${VENCIDA_SIN_GBO}`).get(procesoId, sumarDias(hoy, -GRACIA_DIAS));
}
export type DecisionPersona = (typeof DECISIONES_PERSONA)[number];

/**
 * Preparar propuesta, Volver a evaluar o Descartar.
 *
 * Descartar la saca de inmediato de la cartera abierta al histórico (Willy, 2026-12-06): no tiene
 * sentido que siga a la vista algo que GBO ya dijo que no hará. Las otras dos sobre una cerrada la
 * reabren, que es la forma de deshacer un descarte sin una pantalla aparte.
 */
export function decidirProceso(db: DB, procesoId: string, decision: DecisionPersona, usuario: string, hoy: string): number {
  return db.transaction(() => {
    const p = obtenerProceso(db, procesoId);
    if (!p) throw new Error(`No existe el proceso ${procesoId}`);
    // La pantalla ya no ofrece lo que sigue, pero una página abierta desde antes sí puede mandarlo:
    // por ejemplo, una GO que pasó sola a Presentada mientras alguien tenía la ficha abierta.
    const resultado = postulacionDe(db, procesoId)?.resultado ?? null;
    if (resultado)
      throw new ErrorDeUso(`La convocatoria ya tiene resultado («${NOMBRE_RESULTADO[resultado as Resultado] ?? resultado}») y su estado no cambia. Si el resultado está mal, se corrige en el recuadro Resultado.`);
    if (p.decision === 'PRESENTADO' && decision !== 'DESCARTADO')
      throw new ErrorDeUso('La convocatoria ya figura como presentada: sólo se puede descartar, si GBO no llegó a presentarla. Conviene recargar la página.');
    if (decision === 'POR_REVISAR' && p.cerrado_en && vencidaSinGbo(db, procesoId, hoy))
      throw new ErrorDeUso(
        `La convocatoria ya terminó: el registro publicó su cierre o la presentación pasó hace más de ${GRACIA_DIAS} días. «Volver a evaluar» no la reabre; si GBO la presentó, «Preparar propuesta» la reabre y pasa sola a Presentada.`,
      );
    let n = editarEquipo(db, procesoId, { decision }, usuario);
    if (decision === 'DESCARTADO' && !p.cerrado_en) {
      escribirSistema(db, procesoId, { cerrado_en: hoy });
      registrarHistorial(db, { autor: usuario, proceso_id: procesoId, campo: 'cierre', valor_nuevo: 'Cerrada: descartada', tipo: 'EDICION' });
      n++;
    } else if (decision !== 'DESCARTADO' && p.cerrado_en) {
      escribirSistema(db, procesoId, { cerrado_en: null });
      registrarHistorial(db, {
        autor: usuario,
        proceso_id: procesoId,
        campo: 'cierre',
        valor_anterior: p.cerrado_en,
        valor_nuevo: `Reabierta: ${decision === 'PARTICIPAR' ? 'en preparación' : 'por evaluar'}`,
        tipo: 'EDICION',
      });
      n++;
    }
    sincronizarPostulacion(db, procesoId, { autor: usuario });
    return n;
  })();
}

export interface DatosResultado {
  resultado: Resultado;
  monto_adjudicado?: number | null;
  nota?: string | null;
  /** MANUAL si lo anotó una persona; SEACE si lo leyó la extensión. */
  fuente: 'MANUAL' | 'SEACE';
}

/**
 * En qué terminó una propuesta presentada. El resultado cierra la convocatoria: es lo último que
 * le pasa, y su motivo de cierre pasa a ser el resultado (`motivoCierre`).
 *
 * Corregir un resultado mal anotado se puede: se escribe otro encima y el historial guarda los dos.
 */
export function anotarResultadoProceso(db: DB, procesoId: string, d: DatosResultado, autor: string, hoy: string): void {
  db.transaction(() => {
    const p = obtenerProceso(db, procesoId);
    if (!p) throw new Error(`No existe el proceso ${procesoId}`);
    // El flujo anterior abrió propuestas también para lo que nadie tomó: que exista la fila no
    // basta. Sin esto, la extensión podía anotar «Ganada» en una convocatoria que GBO no presentó.
    if (p.decision !== 'PRESENTADO') throw new ErrorDeUso('Sólo una convocatoria presentada tiene resultado.');
    const post = postulacionDe(db, procesoId) ?? sincronizarPostulacion(db, procesoId, { autor });
    if (!post) throw new Error(`${procesoId} no tiene una propuesta: sólo una presentada tiene resultado`);
    actualizarPostulacion(db, post.id, {
      resultado: d.resultado,
      resultado_fuente: d.fuente,
      ...(d.nota !== undefined ? { resultado_nota: d.nota } : {}),
      // Corregir una «Ganada» a otra cosa borra el monto: si no, la ficha diría «No ganada por S/ …».
      monto_adjudicado: d.resultado === 'GANO' ? (d.monto_adjudicado ?? post.monto_adjudicado ?? null) : null,
    });
    if (post.resultado !== d.resultado) {
      registrarHistorial(db, {
        autor,
        proceso_id: procesoId,
        campo: 'resultado',
        valor_anterior: post.resultado ? (NOMBRE_RESULTADO[post.resultado as Resultado] ?? post.resultado) : null,
        valor_nuevo: NOMBRE_RESULTADO[d.resultado],
        tipo: autor === 'sistema' ? 'CAMBIO' : 'EDICION',
      });
    }
    if (!p.cerrado_en) {
      escribirSistema(db, procesoId, { cerrado_en: hoy });
      registrarHistorial(db, { autor, proceso_id: procesoId, campo: 'cierre', valor_nuevo: `Cerrada: ${NOMBRE_RESULTADO[d.resultado]}`, tipo: autor === 'sistema' ? 'CAMBIO' : 'EDICION' });
    }
  })();
}

/**
 * Las que están en preparación y cuya presentación ya pasó quedan Presentadas, solas, al día
 * siguiente (Willy, 2026-12-06).
 *
 * Antes alguien tenía que «terminar el paso 6» o contestar «¿se presentó?», y nadie lo hacía: con
 * la fecha pasada seguían «en preparación» semanas. Ahora se da por hecho lo normal, que GBO
 * presentó lo que decidió presentar, y si no fue así se descarta desde la ficha.
 *
 * La excepción es una convocatoria elevada al OECE sin pronunciamiento: su cronograma está en
 * suspenso y la fecha que figura no es la que va a regir.
 */
export function pasarAPresentadas(db: DB, hoy: string): string[] {
  const candidatas = db
    .prepare(
      `SELECT p.id FROM procesos p
       JOIN hitos h ON h.proceso_id = p.id AND h.tipo = 'PRESENTACION'
       WHERE p.decision = 'PARTICIPAR' AND p.cerrado_en IS NULL
         AND h.fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*' AND substr(h.fecha, 1, 10) < ?`,
    )
    .all(hoy) as { id: string }[];
  if (candidatas.length === 0) return [];
  const elevados = procesosElevados(db);
  const movidas: string[] = [];
  const cambiar = db.prepare(`UPDATE procesos SET decision = 'PRESENTADO', actualizado_en = ? WHERE id = ? AND decision = 'PARTICIPAR'`);
  for (const { id } of candidatas) {
    if (elevados.has(id)) continue;
    db.transaction(() => {
      if (!cambiar.run(ahoraISO(), id).changes) return;
      registrarHistorial(db, {
        autor: 'sistema',
        proceso_id: id,
        campo: 'decision',
        valor_anterior: 'PARTICIPAR',
        valor_nuevo: 'PRESENTADO',
        tipo: 'CAMBIO',
      });
      sincronizarPostulacion(db, id, { autor: 'sistema' });
      movidas.push(id);
    })();
  }
  return movidas;
}

/** La línea del historial con que esta regla cierra; también dice qué puede reabrir. */
export const CIERRE_SIN_RESULTADO = 'Cerrada: presentada, la buena pro pasó sin resultado anotado';

/**
 * Estados del registro en que la fecha de buena pro publicada no rige: el proceso se retrotrajo por
 * una resolución, se suspendió o se anuló. Cerrar por esa fecha sería cerrar con un cronograma que
 * ya no existe, y en el retrotraído la corrida diaria la reabriría cada día.
 */
const BUENA_PRO_EN_SUSPENSO = `IFNULL(p.estado, '') IN ('RETROTRAIDO_POR_RESOLUCION', 'SUSPENDIDO', 'NULO') OR IFNULL(p.semaforo, '') = 'SUSPENDIDO'`;

/**
 * Las presentadas sin resultado cuya buena pro ya pasó se cierran solas al día siguiente (Willy,
 * 2026-12-06): si nadie anotó en qué terminó, no se queda pidiéndolo. Antes eran «Falta el
 * resultado», una categoría aparte que nadie atendía.
 *
 * Cerrarla no borra la posibilidad de anotarlo: la ficha sigue ofreciendo el resultado de una
 * presentada, cerrada o no. Sin fecha de buena pro no se cierra por fecha: queda Presentada hasta
 * que la ficha traiga la fecha o el registro cierre el proceso. Tampoco se cierra una elevada al
 * OECE ni una retrotraída, suspendida o anulada: en ésas la fecha que figura no rige.
 */
export function cerrarPresentadasSinResultado(db: DB, hoy: string): string[] {
  const candidatas = db
    .prepare(
      `SELECT p.id FROM procesos p
       JOIN hitos h ON h.proceso_id = p.id AND h.tipo = 'BUENA_PRO'
       WHERE p.decision = 'PRESENTADO' AND p.cerrado_en IS NULL
         AND h.fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*' AND substr(h.fecha, 1, 10) < ?
         AND NOT (${BUENA_PRO_EN_SUSPENSO})
         AND NOT EXISTS (SELECT 1 FROM postulaciones po WHERE po.proceso_id = p.id AND po.resultado IS NOT NULL)`,
    )
    .all(hoy) as { id: string }[];
  if (candidatas.length === 0) return [];
  const elevados = procesosElevados(db);
  const cerrar = db.prepare(`UPDATE procesos SET cerrado_en = ?, actualizado_en = ? WHERE id = ? AND cerrado_en IS NULL AND decision = 'PRESENTADO'`);
  const cerradas: string[] = [];
  for (const { id } of candidatas) {
    if (elevados.has(id)) continue;
    db.transaction(() => {
      if (!cerrar.run(hoy, ahoraISO(), id).changes) return;
      registrarHistorial(db, { autor: 'sistema', proceso_id: id, campo: 'cierre', valor_nuevo: CIERRE_SIN_RESULTADO, tipo: 'CAMBIO' });
      cerradas.push(id);
    })();
  }
  return cerradas;
}

/**
 * Lo que `cerrarPresentadasSinResultado` cerró y después vio postergada su buena pro vuelve a
 * Presentada. Postergar la buena pro es común, y una persona que lee la ficha o corrige la fecha no
 * tiene otro botón para reabrirla: la ficha de una presentada sólo ofrece descartar.
 *
 * Sólo reabre lo que cerró esta regla (la última línea de cierre del historial es la suya) y nunca
 * lo que el registro dio por terminado ni lo que ya tiene resultado.
 */
export function reabrirPresentadasPostergadas(db: DB, hoy: string): string[] {
  const candidatas = db
    .prepare(
      `SELECT p.id FROM procesos p
       JOIN hitos h ON h.proceso_id = p.id AND h.tipo = 'BUENA_PRO'
       WHERE p.decision = 'PRESENTADO' AND p.cerrado_en IS NOT NULL
         AND h.fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*' AND substr(h.fecha, 1, 10) >= ?
         AND IFNULL(p.etapa, '') NOT IN (${[...ETAPAS_CERRADAS].map((e) => `'${e}'`).join(', ')})
         AND NOT EXISTS (SELECT 1 FROM postulaciones po WHERE po.proceso_id = p.id AND po.resultado IS NOT NULL)
         AND (SELECT hi.valor_nuevo FROM historial hi WHERE hi.proceso_id = p.id AND hi.campo = 'cierre' ORDER BY hi.id DESC LIMIT 1) = ?`,
    )
    .all(hoy, CIERRE_SIN_RESULTADO) as { id: string }[];
  const reabrir = db.prepare(`UPDATE procesos SET cerrado_en = NULL, actualizado_en = ? WHERE id = ? AND cerrado_en IS NOT NULL`);
  const reabiertas: string[] = [];
  for (const { id } of candidatas) {
    db.transaction(() => {
      if (!reabrir.run(ahoraISO(), id).changes) return;
      registrarHistorial(db, { autor: 'sistema', proceso_id: id, campo: 'cierre', valor_nuevo: 'Reabierta: la buena pro se postergó', tipo: 'CAMBIO' });
      reabiertas.push(id);
    })();
  }
  return reabiertas;
}
