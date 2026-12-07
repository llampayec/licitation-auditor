import type { DB } from '@/lib/db';
import { ahoraISO, buscarProceso, registrarHistorial } from '@/core/cartera/db/repo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { recalcular } from '@/core/cartera/engine/recalculo';
import { sumarDias } from '@/core/cartera/engine/deadlines';
import { GRACIA_DIAS } from '@/core/cartera/clasificacion';
import type { Oportunidad } from '../db/schema';
import { cerrarPresentadasSinResultado, pasarAPresentadas, reabrirPresentadasPostergadas, VENCIDA_SIN_GBO } from '@/core/cartera/decision';
import { crearProcesoDesde } from './oportunidades';
import { completarClasificacion } from '@/core/cartera/tipologia';
import { condicionVista } from './radar';

/**
 * Una sola cartera (decisión de Willy, 2026-12-06): lo que el radar principal detecta entra solo a
 * la cartera, sin que nadie pulse «Postular». GBO no quiere ese clic: en un mes, de 301
 * convocatorias abiertas del radar principal, 17 habían pasado por él.
 *
 * Entra como «Por evaluar». Desde ahí es una convocatoria más: la ficha del SEACE, las
 * notificaciones y el Centro de control la tratan igual que a las del Excel, y quien quiera la pasa
 * a preparar la propuesta o la descarta. Nadie está obligado a hacerlo.
 *
 * Y sale sola: cuando el registro publica la buena pro, el desierto o la cancelación, o cuando su
 * presentación pasó hace más de una semana, la convocatoria que GBO no tomó se cierra y pasa al
 * histórico. La semana es la misma gracia de la cartera: si la fecha estaba mal, la ficha la
 * corrige antes. Las que GBO prepara no se tocan; las presentadas sin resultado se cierran el día
 * después de su buena pro (`cerrarPresentadasSinResultado`).
 *
 * La tabla `oportunidades` queda como registro del barrido: todo lo que se vio, también lo que no
 * entra (complementario, sin monto, menores). Nadie la trabaja.
 */

export interface Incorporacion {
  /** Procesos creados en la cartera. */
  nuevas: number;
  /** Detecciones que ya tenían proceso (misma convocatoria vista dos veces, o ya traída del Excel): se enlazan. */
  enlazadas: number;
  /** Procesos que se cerraron porque la convocatoria se cerró sin GBO. */
  cerradas: number;
  /** En preparación cuya presentación pasó: pasaron solas a Presentadas (`pasarAPresentadas`). */
  presentadas: number;
  /** Presentadas cuya buena pro pasó sin resultado anotado: se cerraron (`cerrarPresentadasSinResultado`). */
  sinResultado: number;
  /** Presentadas que esa regla había cerrado y cuya buena pro se postergó: volvieron a Presentada. */
  postergadas: number;
}

/**
 * Decisiones con las que GBO no tomó la convocatoria: Por evaluar y Descartada.
 *
 * EVALUANDO (el REVISAR retirado el 2026-12-06) sigue en la lista aunque la migración 050 lo pasó a
 * Por evaluar y nada lo escribe: el CHECK de la base lo admite y `estadoDe` muestra una fila así
 * como Por evaluar. Si se quitara, esa fila figuraría «Por evaluar» y nunca se cerraría sola.
 */
const SIN_GBO = `('POR_REVISAR', 'EVALUANDO', 'DESCARTADO')`;

/**
 * El proceso que ya tiene esta convocatoria: el mismo registro OCDS, o la misma nomenclatura de la
 * misma entidad. Una fila del Excel sin entidad cuenta como de la misma; si la nomenclatura la
 * comparten varias, sólo vale la de entidad idéntica, y si no hay, la detección entra como nueva.
 */
function procesoExistente(db: DB, o: Oportunidad): string | undefined {
  if (o.ocid) {
    const porOcid = db.prepare('SELECT id FROM procesos WHERE ocid = ? ORDER BY creado_en LIMIT 1').get(o.ocid) as { id: string } | undefined;
    if (porOcid) return porOcid.id;
  }
  if (!o.nomenclatura) return undefined;
  const b = buscarProceso(db, o.nomenclatura, o.entidad);
  if (b.tipo === 'UNO') return b.proceso.id;
  if (b.tipo === 'VARIOS')
    return (db.prepare('SELECT id FROM procesos WHERE nomenclatura = ? AND entidad = ?').get(o.nomenclatura, o.entidad) as { id: string } | undefined)?.id;
  return undefined;
}

/**
 * Una detección dentro de la cartera: enlazada al proceso que ya la tiene o como proceso nuevo
 * «Por evaluar». Es lo que hace solo el radar principal y lo que pide una persona con «Llevar a la
 * cartera» para algo de fuera del radar: la misma entrada, sin decisión implícita.
 *
 */
export function incorporarOportunidad(
  db: DB,
  o: Oportunidad,
  autor: string,
  hoy: string,
  cfg = leerConfiguracion(db),
): { procesoId: string; nueva: boolean } {
  if (o.proceso_id) return { procesoId: o.proceso_id, nueva: false };
  return db.transaction(() => {
    const ya = procesoExistente(db, o);
    // Sin línea: la línea es la hoja del Excel y queda como rastro de él. Lo que antes copiaba de la
    // detección (CARRETERAS, COLEGIOS…) repetía el sector en mayúsculas (Willy, 2026-12-07).
    const procesoId = ya ?? crearProcesoDesde(db, o, null, 'POR_REVISAR', autor);
    db.prepare(`UPDATE oportunidades SET estado = 'EN_CARTERA', proceso_id = ?, decidida_en = COALESCE(decidida_en, ?) WHERE id = ?`).run(
      procesoId,
      ahoraISO(),
      o.id,
    );
    if (ya) {
      registrarHistorial(db, { autor, proceso_id: procesoId, campo: `oportunidad.${o.id}`, valor_anterior: o.estado, valor_nuevo: 'EN_CARTERA', tipo: 'CAMBIO' });
      // El proceso que ya estaba (casi siempre del Excel) gana lo que el radar sabe y a él le falta.
      completarClasificacion(db, [procesoId]);
    }
    else recalcular(db, procesoId, hoy, cfg);
    return { procesoId, nueva: !ya };
  })();
}

export function incorporarRadar(db: DB, hoy: string): Incorporacion {
  const r: Incorporacion = { nuevas: 0, enlazadas: 0, cerradas: 0, presentadas: 0, sinResultado: 0, postergadas: 0 };
  const cfg = leerConfiguracion(db);
  const pendientes = db
    .prepare(`SELECT * FROM oportunidades o WHERE ${condicionVista('radar')} AND o.proceso_id IS NULL ORDER BY o.detectada_en, o.id`)
    .all() as Oportunidad[];

  // Cerradas sin GBO, vengan del radar o del Excel: una fila del Excel que nadie tomó tampoco pide
  // nada. La señal la anota cada día la revisión del registro (`reclasificacion.ts`), que sigue
  // leyendo también lo que ya está en la cartera. La presentación es la del proceso y no
  // la de la detección: después de entrar, la ficha se aplica al proceso, y la fecha de la
  // detección puede ser la de antes de una postergación.
  const porCerrar = db
    .prepare(
      `SELECT p.id, (SELECT MAX(o.senal_cierre) FROM oportunidades o WHERE o.proceso_id = p.id) senal_cierre
       FROM procesos p
       WHERE p.cerrado_en IS NULL AND p.decision IN ${SIN_GBO} AND ${VENCIDA_SIN_GBO}`,
    )
    .all(sumarDias(hoy, -GRACIA_DIAS)) as { id: string; senal_cierre: string | null }[];
  const MOTIVO: Record<string, string> = {
    BUENA_PRO: 'el registro publicó la buena pro',
    EVALUACION_O_DESIERTO: 'el registro publicó la evaluación o el desierto',
    PROPUESTAS_PRESENTADAS: 'el registro publicó las propuestas presentadas',
  };
  const cerrar = db.prepare(`UPDATE procesos SET cerrado_en = ?, actualizado_en = ? WHERE id = ? AND cerrado_en IS NULL`);
  for (const p of porCerrar) {
    db.transaction(() => {
      if (!cerrar.run(hoy, ahoraISO(), p.id).changes) return;
      const motivo = (p.senal_cierre && MOTIVO[p.senal_cierre]) ?? `la presentación pasó hace más de ${GRACIA_DIAS} días`;
      registrarHistorial(db, { autor: 'sistema', proceso_id: p.id, campo: 'cierre', valor_nuevo: `Cerrada sin GBO: ${motivo}`, tipo: 'CAMBIO' });
      r.cerradas++;
    })();
  }

  // Corre en el mismo cuarto de hora para que el Centro y la cartera nunca muestren una en
  // preparación vencida como si todavía se preparara. Va antes de traer lo nuevo: si una detección falla al entrar, el
  // error sube igual, pero lo de siempre ya quedó hecho.
  r.presentadas = pasarAPresentadas(db, hoy).length;
  // Primero lo postergado: una fecha corregida hoy no debe ver su convocatoria cerrada otra vez.
  r.postergadas = reabrirPresentadasPostergadas(db, hoy).length;
  r.sinResultado = cerrarPresentadasSinResultado(db, hoy).length;

  for (const o of pendientes) {
    const e = incorporarOportunidad(db, o, 'sistema', hoy, cfg);
    if (e.nueva) r.nuevas++;
    else r.enlazadas++;
  }
  // Lo que haya entrado sin tipo, sector o canal por otro camino (alta manual vieja, siembra del
  // repositorio) se completa aquí, con rastro en el historial.
  db.transaction(() => completarClasificacion(db))();
  return r;
}
