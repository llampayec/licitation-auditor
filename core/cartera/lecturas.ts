import type { DB } from '@/lib/db';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';

/**
 * Las fichas del SEACE que una persona acaba de mandar con la extensión, para que la plataforma
 * abierta en otra pestaña lo muestre en cuanto llega (Willy, 2026-12-07).
 *
 * Antes la única confirmación estaba en la ventana de la extensión, dentro del SEACE: al volver a
 * la plataforma no se sabía si la lectura había llegado ni qué había cambiado, salvo recargando y
 * buscando la fecha. Cada lectura queda en `capturas_ficha` y cada fecha que movió, en `historial`
 * con la misma persona como autora y en el mismo instante: de ahí sale el resumen, sin tabla nueva.
 *
 * Sólo las de quien pregunta: el aviso es la confirmación de lo que esa persona hizo. Lo que leyó
 * otra persona ya llega a todos como «fechas movidas» en las notificaciones.
 */

export interface CambioLeido {
  /** PRESENTACION, BUENA_PRO, INTEGRACION… */
  tipo: string;
  /** Lo que había, o null si la plataforma todavía no tenía esa fecha. */
  antes: string | null;
  despues: string | null;
}

export interface LecturaRecibida {
  id: number;
  procesoId: string;
  nomenclatura: string;
  titulo: string;
  /** Instante de la lectura (ISO, UTC). */
  en: string;
  cambios: CambioLeido[];
}

/** La lectura y su historial se escriben en una misma transacción: unos milisegundos de diferencia. */
const VENTANA_MS = 10_000;

/**
 * Las más recientes, si se juntaron muchas: quien lee 25 fichas con la plataforma oculta y vuelve
 * quiere ver la última que leyó, no la primera. Las más viejas igual quedan en la página, que se
 * pone al día entera; sólo se quedan sin aviso.
 */
const TOPE = 20;

export function lecturasDesde(db: DB, usuario: string, desde: string): LecturaRecibida[] {
  const capturas = db
    .prepare(
      `SELECT c.id, c.proceso_id, c.nomenclatura, c.capturado_en, p.objeto
       FROM capturas_ficha c JOIN procesos p ON p.id = c.proceso_id
       WHERE c.usuario = ? AND c.capturado_en >= ?
       ORDER BY c.capturado_en DESC, c.id DESC
       LIMIT ${TOPE}`,
    )
    .all(usuario, desde) as { id: number; proceso_id: string; nomenclatura: string; capturado_en: string; objeto: string | null }[];
  // `>=` y no `>`: una lectura guardada en el mismo milisegundo en que se tomó el cursor no se
  // pierde. La página descarta las que ya avisó.
  capturas.reverse();

  // Una fecha editada a mano por la misma persona en esos segundos no es parte de la lectura.
  const cambios = db.prepare(
    `SELECT substr(campo, 6) tipo, valor_anterior antes, valor_nuevo despues
     FROM historial
     WHERE proceso_id = ? AND autor = ? AND campo LIKE 'hito.%' AND historial.tipo <> 'EDICION' AND fecha >= ? AND fecha < ?
     ORDER BY id`,
  );

  return capturas.map((c) => ({
    id: c.id,
    procesoId: c.proceso_id,
    nomenclatura: c.nomenclatura,
    titulo: tituloConvocatoria(c.objeto, 120) ?? c.nomenclatura,
    en: c.capturado_en,
    cambios: cambios.all(c.proceso_id, usuario, c.capturado_en, new Date(Date.parse(c.capturado_en) + VENTANA_MS).toISOString()) as CambioLeido[],
  }));
}
