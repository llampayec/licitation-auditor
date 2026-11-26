import type { DB } from '@/lib/db';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';

/**
 * Alertas que no se pueden perder: una fecha del cronograma que se movió.
 *
 * El caso que las justifica: una convocatoria de S/ 6.8 M movió su presentación del 20 al 24 de
 * noviembre, y el dato estuvo en la ficha cinco semanas sin que nadie lo viera, porque había que
 * entrar a buscarlo. Una fecha que cambia reordena el trabajo de toda la semana, así que se pone
 * delante y no se va sola: alguien tiene que cerrarla.
 *
 * El acuse se guarda contra la línea del historial, no contra la convocatoria. Así, si la fecha
 * vuelve a moverse mañana, eso es una alerta nueva aunque la de hoy ya esté cerrada.
 */

export type TonoAlerta = 'ALTA' | 'NORMAL';

/** Hitos cuyo movimiento cambia el plan de trabajo, y no solo el dato. */
const CRITICOS = new Set(['PRESENTACION', 'INTEGRACION']);

const NOMBRE_HITO: Record<string, string> = {
  CONVOCATORIA: 'Convocatoria',
  CONSULTAS: 'Consultas',
  INTEGRACION: 'Integración de bases',
  PRESENTACION: 'Presentación',
  BUENA_PRO: 'Buena pro',
};

export interface CambioFecha {
  historialId: number;
  hito: string;
  nombre: string;
  antes: string | null;
  ahora: string | null;
  /** Días que se corrió: negativo si se adelantó. */
  corrimiento: number | null;
  critico: boolean;
}

export interface AlertaConvocatoria {
  proceso: string;
  nomenclatura: string | null;
  titulo: string;
  entidad: string | null;
  cambios: CambioFecha[];
  tono: TonoAlerta;
  /** Cuándo se detectó el cambio, que no es cuándo lo publicó la entidad. */
  detectadoEn: string;
}

/** «2026-11-24» → «24/11». Lo que no tenga forma de fecha se muestra tal cual: el Excel dejó notas
 * como «NO SE INTEGRA» guardadas donde iba la fecha, y recortarlas produce texto sin sentido. */
const ES_FECHA = /^\d{4}-\d{2}-\d{2}/;
const dia = (f: string | null): string => (!f ? 'sin fecha' : ES_FECHA.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : f);

const corrimientoDe = (antes: string | null, ahora: string | null): number | null => {
  if (!antes || !ahora || antes.length < 10 || ahora.length < 10) return null;
  const a = Date.parse(`${antes.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${ahora.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / 86_400_000);
};

interface Fila {
  id: number;
  proceso_id: string;
  campo: string;
  valor_anterior: string | null;
  valor_nuevo: string | null;
  fecha: string;
  nomenclatura: string | null;
  objeto: string | null;
  entidad: string | null;
}

const VENTANA_DIAS = 15;

/**
 * Lo que cambió de fecha y esta persona todavía no acusó, de la convocatoria más urgente a la menos.
 *
 * Solo convocatorias abiertas, y solo cambios que no hizo una persona: una corrección escrita a mano
 * no necesita avisarle a quien la escribió.
 */
export function alertasAbiertas(db: DB, usuario: string, ahora: string = new Date().toISOString()): AlertaConvocatoria[] {
  const desde = new Date(Date.parse(ahora) - VENTANA_DIAS * 86_400_000).toISOString();
  const filas = db
    .prepare(
      `SELECT h.id, h.proceso_id, h.campo, h.valor_anterior, h.valor_nuevo, h.fecha,
              p.nomenclatura, p.objeto, p.entidad
       FROM historial h
         JOIN procesos p ON p.id = h.proceso_id
       WHERE h.campo LIKE 'hito.%'
         AND h.fecha > ?
         AND h.valor_anterior IS NOT NULL
         AND h.tipo <> 'EDICION'
         AND p.cerrado_en IS NULL
         AND NOT EXISTS (SELECT 1 FROM alertas_vistas v WHERE v.historial_id = h.id AND v.usuario_id = ?)
       ORDER BY h.id DESC
       LIMIT 200`,
    )
    .all(desde, usuario) as Fila[];

  const porProceso = new Map<string, AlertaConvocatoria>();
  for (const f of filas) {
    // Solo cambió la hora: el día es el mismo y nadie reordena su semana por eso.
    if (dia(f.valor_anterior) === dia(f.valor_nuevo)) continue;
    const hito = f.campo.slice(5);
    const cambio: CambioFecha = {
      historialId: f.id,
      hito,
      nombre: NOMBRE_HITO[hito] ?? hito,
      antes: f.valor_anterior,
      ahora: f.valor_nuevo,
      corrimiento: corrimientoDe(f.valor_anterior, f.valor_nuevo),
      critico: CRITICOS.has(hito),
    };
    let a = porProceso.get(f.proceso_id);
    if (!a) {
      a = {
        proceso: f.proceso_id,
        nomenclatura: f.nomenclatura,
        titulo: tituloConvocatoria(f.objeto, 90) ?? f.objeto ?? f.nomenclatura ?? f.proceso_id,
        entidad: f.entidad,
        cambios: [],
        tono: 'NORMAL',
        detectadoEn: f.fecha,
      };
      porProceso.set(f.proceso_id, a);
    }
    // El mismo hito movido dos veces en la misma lectura: vale el más reciente, que es el que rige.
    if (a.cambios.some((x) => x.hito === cambio.hito)) continue;
    a.cambios.push(cambio);
    if (cambio.critico) a.tono = 'ALTA';
  }

  // Primero lo que mueve el plan —presentación, integración—, después el resto; dentro, lo más reciente.
  return [...porProceso.values()]
    .map((a) => ({ ...a, cambios: a.cambios.sort((x, y) => Number(y.critico) - Number(x.critico)) }))
    .sort((a, b) => (a.tono === b.tono ? (a.detectadoEn < b.detectadoEn ? 1 : -1) : a.tono === 'ALTA' ? -1 : 1));
}

/** Cierra a mano las alertas de una convocatoria para esta persona. Devuelve cuántas cerró. */
export function cerrarAlertas(db: DB, usuario: string, historialIds: number[], cuando: string): number {
  if (historialIds.length === 0) return 0;
  const guardar = db.prepare(
    'INSERT INTO alertas_vistas (usuario_id, historial_id, cerrada_en) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
  );
  return db.transaction(() => {
    let n = 0;
    for (const id of historialIds) n += guardar.run(usuario, id, cuando).changes;
    return n;
  })();
}
