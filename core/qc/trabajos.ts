import { db as base } from '@/lib/db';
import { configIA } from './ia/cliente';
import {
  aprobarRequisitos,
  clasificarDocumentos,
  ejecutarCorrida,
  extraerRequisitos,
  procesarPendientes,
} from './etapas';
import { documentosDe, requisitosDe, obtenerRevision } from './repo';

/**
 * Trabajos en segundo plano dentro del proceso del servidor (sin colas ni servicios aparte).
 * Un trabajo por revisión a la vez. El estado se consulta desde la pantalla; si el servidor se reinicia,
 * lo ya guardado se conserva y la acción se puede repetir (las etapas por ítem omiten lo hecho).
 */

export type TipoTrabajo = 'leer' | 'requisitos' | 'analisis' | 'completo';

export interface Trabajo {
  tipo: TipoTrabajo;
  inicio: string;
  detalle: string;
  terminado: boolean;
  error: string | null;
}

const g = globalThis as unknown as { __qcTrabajos?: Map<string, Trabajo> };
const trabajos = (g.__qcTrabajos ??= new Map<string, Trabajo>());

export const trabajoDe = (revisionId: string): Trabajo | undefined => trabajos.get(revisionId);

export function iniciarTrabajo(revisionId: string, tipo: TipoTrabajo, usuario: string, opciones: { reanudar?: string } = {}): Trabajo {
  const actual = trabajos.get(revisionId);
  if (actual && !actual.terminado) throw new Error('Ya hay un proceso en marcha para esta revisión. Espere a que termine.');
  const t: Trabajo = { tipo, inicio: new Date().toISOString(), detalle: 'Iniciando…', terminado: false, error: null };
  trabajos.set(revisionId, t);
  const avance = (d: string) => {
    t.detalle = d;
  };
  const conexion = base();
  const cfg = configIA();
  void (async () => {
    try {
      if (tipo === 'leer') {
        await procesarPendientes(conexion, revisionId, avance);
        await clasificarDocumentos(conexion, revisionId, cfg, avance);
        t.detalle = 'Documentos leídos y clasificados';
      } else if (tipo === 'requisitos') {
        await procesarPendientes(conexion, revisionId, avance);
        await clasificarDocumentos(conexion, revisionId, cfg, avance);
        const r = await extraerRequisitos(conexion, revisionId, cfg, usuario, avance);
        t.detalle = `Se extrajeron ${r.total} requisitos. Revíselos y apruébelos.`;
      } else if (tipo === 'completo') {
        // De los documentos al resultado, sin pasos intermedios. Si ya hay requisitos se reutilizan (y se respetan las ediciones).
        await procesarPendientes(conexion, revisionId, avance);
        await clasificarDocumentos(conexion, revisionId, cfg, avance);
        if (requisitosDe(conexion, revisionId).length === 0) {
          avance('Extrayendo los requisitos de las bases…');
          await extraerRequisitos(conexion, revisionId, cfg, usuario, avance);
        }
        if (!obtenerRevision(conexion, revisionId)?.requisitos_aprobados_en) aprobarRequisitos(conexion, revisionId, usuario);
        await ejecutarCorrida(conexion, revisionId, cfg, usuario, opciones, avance);
        t.detalle = 'Análisis terminado';
      } else {
        await procesarPendientes(conexion, revisionId, avance);
        await clasificarDocumentos(conexion, revisionId, cfg, avance);
        await ejecutarCorrida(conexion, revisionId, cfg, usuario, opciones, avance);
        t.detalle = 'Análisis terminado';
      }
    } catch (e) {
      t.error = e instanceof Error ? e.message : String(e);
      t.detalle = 'El proceso se detuvo';
    } finally {
      t.terminado = true;
    }
  })();
  return t;
}

export { aprobarRequisitos };

/**
 * Lanza lo que corresponda tras cargar archivos: si hay documentos del concurso y de la propuesta,
 * el recorrido completo hasta el resultado; si falta alguno de los dos, solo la lectura.
 */
export function iniciarAutomatico(revisionId: string, usuario: string): Trabajo | null {
  const docs = documentosDe(base(), revisionId).filter((d) => !d.duplicado_de);
  const hayBases = docs.some((d) => d.rol === 'bases');
  const hayPropuesta = docs.some((d) => d.rol === 'expediente');
  try {
    return iniciarTrabajo(revisionId, hayBases && hayPropuesta ? 'completo' : 'leer', usuario);
  } catch {
    return null; // ya hay uno en marcha
  }
}
