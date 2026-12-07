import type { DB } from '@/lib/db';
import type { ConfigCartera } from '../db/configuracion';
import { escribirSistema, hitosDe, obtenerProceso, registrarHistorial } from '../db/repo';
import { sqlAbierto } from '../db/consultas';
import { calcularPlazo } from './deadlines';
import { vencidaSinGbo } from '@/core/cartera/decision';
import { ETAPAS_CERRADAS, type Etapa, type ResultadoCicloVida } from './lifecycle';

/**
 * Recalcula próximo plazo, días hábiles, semáforo y estado de los hitos de un proceso.
 * Si se entrega el resultado del ciclo de vida, también actualiza etapa, cierre y reactivación.
 */
export function recalcular(
  db: DB,
  procesoId: string,
  hoy: string,
  cfg: ConfigCartera,
  ciclo?: ResultadoCicloVida,
  ejecucionId?: string | null,
): void {
  db.transaction(() => {
    const p = obtenerProceso(db, procesoId);
    if (!p) throw new Error(`No existe el proceso ${procesoId}`);
    const hitos = hitosDe(db, procesoId);
    const plazo = calcularPlazo(hitos, hoy, cfg.feriadosSet, cfg.umbrales);
    const valores: Record<string, unknown> = {
      proximo_hito: plazo.proximo_hito,
      proximo_plazo: plazo.proximo_plazo,
      dias_habiles: plazo.dias_habiles,
      semaforo: plazo.semaforo,
    };

    if (ciclo) {
      if ((p.etapa ?? null) !== ciclo.etapa) {
        valores.etapa = ciclo.etapa;
        registrarHistorial(db, { ejecucion_id: ejecucionId, autor: 'sistema', proceso_id: procesoId, campo: 'etapa', valor_anterior: p.etapa, valor_nuevo: ciclo.etapa, tipo: 'CAMBIO' });
      }
      const cerrado = !ciclo.activo || ETAPAS_CERRADAS.has(ciclo.etapa);
      if (cerrado && !p.cerrado_en) valores.cerrado_en = hoy;
      // Sólo se reabre lo que cerró el registro, o lo que el registro retrotrae. Desde el 6/12 también
      // cierran una persona (Descartar), el resultado y la pasada sin GBO (`incorporacion.ts`), y que el
      // registro siga activo no los deshace: si no, la corrida diaria reabría cada mañana lo que la
      // pasada de 15 minutos volvía a cerrar. Con resultado anotado no se reabre nunca.
      const cerroElRegistro = !!p.etapa && ETAPAS_CERRADAS.has(p.etapa as Etapa);
      const conResultado =
        !cerrado && p.cerrado_en
          ? !!(db.prepare('SELECT 1 FROM postulaciones WHERE proceso_id = ? AND resultado IS NOT NULL').get(procesoId))
          : false;
      // Una retrotracción no reabre lo que GBO no tomó y que igual ya terminó (señal publicada o fecha
      // vencida): la pasada sin GBO lo volvería a cerrar a los 15 minutos, cada día que dure el estado.
      // EVALUANDO (retirado el 2026-12-06, migración 050) sigue aquí como en `incorporacion.ts`: si una
      // fila vieja quedó así, las dos reglas tienen que coincidir o vuelve el vaivén.
      const sinGbo = p.decision === 'POR_REVISAR' || p.decision === 'EVALUANDO' || p.decision === 'DESCARTADO';
      const porRetrotraer = ciclo.reactivacion && !(sinGbo && vencidaSinGbo(db, procesoId, hoy));
      if (!cerrado && p.cerrado_en && !conResultado && (porRetrotraer || cerroElRegistro)) {
        // Proceso cerrado que vuelve a una etapa activa (nulidad que retrotrae).
        valores.cerrado_en = null;
        registrarHistorial(db, { ejecucion_id: ejecucionId, autor: 'sistema', proceso_id: procesoId, campo: 'etapa', valor_anterior: p.etapa, valor_nuevo: ciclo.etapa, tipo: 'REACTIVACION' });
      }
      if (ciclo.semaforo_forzado) {
        valores.semaforo = ciclo.semaforo_forzado;
        if (ciclo.semaforo_forzado === 'SUSPENDIDO' || ciclo.semaforo_forzado === 'GRIS') valores.dias_habiles = null;
      }
      if (ciclo.requiere_revision) {
        valores.revision_pendiente = 1;
        valores.motivo_revision = `Estado en la fuente: ${ciclo.estado_fuente ?? 'desconocido'}`;
      }
    }

    // Un plazo a un día hábil o menos que no viene de la ficha se marca «Confirmar en el SEACE».
    if (plazo.confirmar_en_seace && plazo.proximo_hito) {
      const h = hitos.find((x) => x.tipo === plazo.proximo_hito);
      if (h && h.fuente !== 'FICHA_SEACE' && h.estado_dato !== 'CONFIRMAR_EN_SEACE') {
        db.prepare(`UPDATE hitos SET estado_dato = 'CONFIRMAR_EN_SEACE' WHERE id = ?`).run(h.id);
      }
    }

    escribirSistema(db, procesoId, valores);
  })();
}

/** Deja un proceso marcado para revisión en el SEACE, con el motivo y su registro en el historial. */
export function marcarRevision(db: DB, procesoId: string, motivo: string, ejecucionId?: string | null): void {
  db.transaction(() => {
    const p = obtenerProceso(db, procesoId);
    if (!p || (p.revision_pendiente && p.motivo_revision === motivo)) return;
    escribirSistema(db, procesoId, { revision_pendiente: 1, motivo_revision: motivo });
    registrarHistorial(db, { ejecucion_id: ejecucionId, autor: 'sistema', proceso_id: procesoId, campo: 'revision', valor_nuevo: motivo, tipo: 'AVISO' });
  })();
}

/**
 * Pone al día los días hábiles y el semáforo de los procesos abiertos cuando cambió el día.
 * Los valores guardados solo se recalculaban al sincronizar con el SEACE; sin esto las tarjetas quedan atrasadas.
 * Los procesos suspendidos o en gris conservan su estado.
 */
export function refrescarPlazos(db: DB, hoy: string, cfg: ConfigCartera): number {
  const filas = db
    .prepare(`SELECT p.id, p.semaforo, p.dias_habiles FROM procesos p WHERE ${sqlAbierto(hoy)} AND IFNULL(p.semaforo, '') NOT IN ('SUSPENDIDO', 'GRIS')`)
    .all() as { id: string; semaforo: string | null; dias_habiles: number | null }[];
  let n = 0;
  for (const f of filas) {
    const plazo = calcularPlazo(hitosDe(db, f.id), hoy, cfg.feriadosSet, cfg.umbrales);
    if (plazo.semaforo !== f.semaforo || plazo.dias_habiles !== f.dias_habiles) {
      recalcular(db, f.id, hoy, cfg);
      n++;
    }
  }
  return n;
}
