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
