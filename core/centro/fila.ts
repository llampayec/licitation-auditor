import type { DB } from '@/lib/db';
import { tablero, type ClaveGrupo } from './tablero';
import { diasHabiles } from '@/core/cartera/engine/deadlines';

/**
 * La fila de decidir: las convocatorias sin decisión, de una en una.
 *
 * Es la única acción que merece una pantalla propia. Decidir si GBO va a una convocatoria es un
 * sí o un no de segundos, y hay cincuenta esperando: mostrarlas de a una, con lo justo para
 * decidir y nada más, convierte una tarde de revisar una tabla en veinte minutos de responder.
 *
 * Todo lo demás —verificar una fecha vencida, confirmar si se presentó, anotar un resultado— es
 * trabajo sobre una convocatoria concreta y vive en «Acciones inmediatas» de la cartera, donde se
 * ve junto al resto. Sacarlo a una pantalla de a una escondía todo lo que no era el primero.
 *
 * Al guardar, el de arriba sale del montón y aparece el siguiente: no hace falta índice ni botón
 * de «siguiente», porque la fila siempre muestra el primer pendiente.
 */

export type QueFila = 'decidir';

export interface EnFila {
  proceso: string;
  titulo: string;
  nomenclatura: string | null;
  entidad: string | null;
  valor: number | null;
  moneda: string | null;
  presentacion: string | null;
  /** Días hábiles hasta la presentación; null si ya pasó o no se sabe. */
  faltan: number | null;
  /** Días hábiles desde que venció, para las que ya pasaron. */
  vencidaHace: number | null;
}

export interface Fila {
  que: QueFila;
  verbo: string;
  explicacion: string;
  pendientes: EnFila[];
  total: number;
}

const DEFINICION: Record<QueFila, { verbo: string; explicacion: string; grupo: ClaveGrupo }> = {
  decidir: {
    verbo: 'Decidir',
    explicacion: 'Convocatorias que todavía no tienen decisión y cuya presentación no pasó.',
    grupo: 'DECIDIR',
  },
};

export function fila(db: DB, que: QueFila, hoy: string, feriados: ReadonlySet<string>): Fila {
  const def = DEFINICION[que];
  const g = tablero(db, hoy, feriados).grupos.find((x) => x.clave === def.grupo);
  const pendientes = (g?.filas ?? []).map(
    (t): EnFila => ({
      proceso: t.proceso,
      titulo: t.titulo,
      nomenclatura: t.nomenclatura,
      entidad: t.entidad,
      valor: t.valorReferencial,
      moneda: t.moneda,
      presentacion: t.presentacion,
      faltan: t.faltan,
      vencidaHace: t.vencida && t.presentacion ? diasHabiles(t.presentacion, hoy, feriados) : null,
    }),
  );
  return { que, verbo: def.verbo, explicacion: def.explicacion, pendientes, total: pendientes.length };
}
