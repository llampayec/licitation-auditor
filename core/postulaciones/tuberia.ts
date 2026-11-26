import type { DB } from '@/lib/db';
import { avanceDe } from './checklist';
import { fechasDelPlan } from '@/core/cartera/ficha';
import { detallePostulacion } from './db/consultas';

/**
 * Las etapas del expediente, para el riel de la convocatoria.
 *
 * El riel existe porque antes los pasos eran una pila de acordeones y el que estaba abierto era el
 * que alguien había abierto, no el que se está trabajando. Aquí la etapa en curso se calcula y el
 * relleno de cada tramo sale del checklist: la barra no es decoración, es cuánto del expediente
 * está hecho.
 *
 * Solo van los pasos 3 a 7 mientras se prepara. Del 8 en adelante —firma, expediente, supervisión,
 * ejecución, cierre— no son parte de preparar una propuesta: aparecen cuando la convocatoria se
 * ganó o cuando alguien ya los empezó.
 */

export type EstadoEtapa = 'PENDIENTE' | 'EN_CURSO' | 'TERMINADO' | 'NO_APLICA';

export interface Etapa {
  numero: number;
  nombre: string;
  corto: string;
  estado: EstadoEtapa;
  hechas: number;
  total: number;
  /** Cuánto del tramo se pinta, de 0 a 1. */
  llenado: number;
  /** Días hábiles abiertos (en curso) o que tomó (terminado). */
  dias: number | null;
  /** Fecha a la que debería estar listo, si se conoce. */
  meta: string | null;
  vencida: boolean;
  /** Depende de ganar: se muestra apagada. */
  siSeGana: boolean;
}

/** Un tramo empezado se ve empezado aunque no tenga ni una tarea hecha. */
const MINIMO = 0.06;

export function llenadoDe(estado: EstadoEtapa, hechas: number, total: number): number {
  if (estado === 'TERMINADO') return 1;
  if (estado !== 'EN_CURSO') return 0;
  if (total === 0) return MINIMO;
  return Math.max(MINIMO, Math.min(1, hechas / total));
}

/** La etapa que hay que mirar al abrir: la que está en curso, y si no hay, la primera sin terminar. */
export function etapaActual(etapas: Etapa[]): number | null {
  return (
    etapas.find((e) => e.estado === 'EN_CURSO')?.numero ??
    etapas.find((e) => e.estado === 'PENDIENTE' && !e.siSeGana)?.numero ??
    etapas[etapas.length - 1]?.numero ??
    null
  );
}

export function etapas(
  db: DB,
  procesoId: string,
  hoy: string,
  feriados: ReadonlySet<string>,
  opciones: { conGanados?: boolean } = {},
): { etapas: Etapa[]; actual: number | null } | null {
  const d = detallePostulacion(db, procesoId, hoy, feriados);
  if (!d) return null;
  const ganada = d.postulacion.situacion === 'GANADA';
  const presentacion =
    (db.prepare(`SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = 'PRESENTACION'`).get(procesoId) as { fecha: string } | undefined)?.fecha ?? null;
  const buenaPro =
    (db.prepare(`SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = 'BUENA_PRO'`).get(procesoId) as { fecha: string } | undefined)?.fecha ?? null;
  const plan = fechasDelPlan(db, d.postulacion.id, presentacion, feriados);

  const lista = d.pasos
    .filter(
      (p) =>
        p.paso.numero >= 3 &&
        p.paso.estado !== 'NO_APLICA' &&
        (p.paso.numero <= 7 || p.paso.estado !== 'PENDIENTE' || ganada || opciones.conGanados === true),
    )
    .map((p): Etapa => {
      const n = p.paso.numero;
      const a = avanceDe(db, p.paso.id);
      const estado = p.paso.estado as EstadoEtapa;
      const meta = n === 6 ? (presentacion ?? plan.get(6) ?? null) : n === 7 ? buenaPro : (plan.get(n) ?? null);
      return {
        numero: n,
        nombre: p.catalogo.nombre,
        corto: p.catalogo.corto ?? p.catalogo.nombre,
        estado,
        hechas: a.hechas,
        total: a.total,
        llenado: llenadoDe(estado, a.hechas, a.total),
        dias: p.dias,
        meta,
        vencida: estado !== 'TERMINADO' && meta !== null && meta < hoy,
        siSeGana: n >= 8 && !ganada,
      };
    });

  return { etapas: lista, actual: etapaActual(lista) };
}
