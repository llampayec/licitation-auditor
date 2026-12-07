import type { DB } from '@/lib/db';
import { ahoraISO, registrarHistorial } from '@/core/cartera/db/repo';
import { diasHabiles } from '@/core/cartera/engine/deadlines';

/**
 * Las fechas del cronograma que una persona corrige o confirma desde la ficha.
 *
 * Vivían en el plan contrarreloj del Centro anterior (`core/centro/plan.ts`), que se retiró el
 * 2026-12-06 con los pasos. Lo único que la ficha usa es esto: corregir una fecha que el SEACE
 * movió, confirmar que coinciden y saber cuándo se miró la ficha por última vez.
 */

export const FECHAS_CRONOGRAMA = ['CONSULTAS', 'INTEGRACION', 'PRESENTACION', 'BUENA_PRO'] as const;
export type FechaCronograma = (typeof FECHAS_CRONOGRAMA)[number];

const fechaLima = (iso: string) => new Date(new Date(iso).getTime() - 5 * 3600_000).toISOString().slice(0, 10);

/** Corrige una fecha del cronograma con lo que se ve en el SEACE. La fecha queda confirmada y a nombre de quien la puso. */
export function corregirFechaSeace(db: DB, procesoId: string, tipo: FechaCronograma, fecha: string, usuario: string): void {
  const ahora = ahoraISO();
  const antes = db.prepare('SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = ?').get(procesoId, tipo) as { fecha: string | null } | undefined;
  if (antes)
    db.prepare(`UPDATE hitos SET fecha = ?, fuente = 'MANUAL', estado_dato = 'CONFIRMADO', confirmado_en = ?, autor = ? WHERE proceso_id = ? AND tipo = ?`).run(fecha, ahora, usuario, procesoId, tipo);
  else
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, confirmado_en, autor) VALUES (?, ?, ?, 'MANUAL', 'CONFIRMADO', ?, ?)`).run(procesoId, tipo, fecha, ahora, usuario);
  registrarHistorial(db, { autor: usuario, proceso_id: procesoId, campo: `hito.${tipo}`, valor_anterior: antes?.fecha ?? null, valor_nuevo: fecha, tipo: 'EDICION' });
}

/**
 * Las fechas que la persona cambió en la ficha. Una fecha vacía no borra la guardada: el
 * cronograma se corrige, no se vacía, y un campo que el navegador mandó en blanco no debe dejar a
 * una convocatoria sin presentación. Devuelve cuántas cambiaron.
 */
export function corregirFechas(db: DB, procesoId: string, fechas: Partial<Record<FechaCronograma, string | null>>, usuario: string): number {
  return db.transaction(() => {
    const actuales = new Map(
      (db.prepare('SELECT tipo, fecha FROM hitos WHERE proceso_id = ?').all(procesoId) as { tipo: string; fecha: string | null }[]).map((h) => [h.tipo, h.fecha]),
    );
    let n = 0;
    for (const tipo of FECHAS_CRONOGRAMA) {
      const nueva = fechas[tipo];
      if (!nueva) continue;
      // Si la guardada trae hora (la ficha del SEACE la da), comparar sólo el día: cambiar la hora no es lo que se pidió.
      const actual = actuales.get(tipo) ?? null;
      if (actual && actual.slice(0, 10) === nueva) continue;
      corregirFechaSeace(db, procesoId, tipo, nueva, usuario);
      n++;
    }
    return n;
  })();
}

/**
 * Apaga el aviso de «cronograma cambiado» cuando una persona puso las fechas a mano.
 *
 * Antes había un botón «Confirmar las fechas» para decir «coinciden con el SEACE»; Willy lo quitó
 * (2026-12-07): en el cronograma quedan editar a mano y actualizar desde el SEACE. Las dos dejan
 * las fechas decididas por una persona, así que las dos apagan el aviso (la lectura de la ficha lo
 * apaga en `app/api/cartera/captura-ficha`). Editar a mano no cuenta como revisión de la ficha.
 */
export function apagarCronogramaCambiado(db: DB, procesoId: string, usuario: string): boolean {
  const antes = db.prepare('SELECT cambio_cronograma_en, motivo_revision FROM procesos WHERE id = ?').get(procesoId) as
    | { cambio_cronograma_en: string | null; motivo_revision: string | null }
    | undefined;
  if (!antes) throw new Error('La convocatoria no existe');
  if (!antes.cambio_cronograma_en) return false;
  db.prepare('UPDATE procesos SET revision_pendiente = 0, motivo_revision = NULL, cambio_cronograma_en = NULL, actualizado_en = ? WHERE id = ?').run(ahoraISO(), procesoId);
  registrarHistorial(db, { autor: usuario, proceso_id: procesoId, campo: 'revision_pendiente', valor_anterior: antes.motivo_revision ?? 'Cronograma cambiado', valor_nuevo: 'Fechas puestas a mano', tipo: 'EDICION' });
  return true;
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
