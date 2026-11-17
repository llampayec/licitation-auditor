import type { DB } from '@/lib/db';
import { ahoraISO } from '@/core/cartera/db/repo';
import type {
  FilaCorrida,
  FilaDocumento,
  FilaEvaluacion,
  FilaRequisito,
  FilaRevision,
  Objeto,
} from './tipos';

/** Acceso a datos del control de calidad. Todo el SQL del módulo vive aquí. */

function siguiente(db: DB, tabla: string, prefijo: string, columna = 'id'): string {
  const f = db
    .prepare(`SELECT MAX(CAST(SUBSTR(${columna}, ${prefijo.length + 2}) AS INTEGER)) AS n FROM ${tabla}`)
    .get() as { n: number | null };
  return `${prefijo}-${String((f.n ?? 0) + 1).padStart(4, '0')}`;
}

export interface DatosRevision {
  proceso_id?: string | null;
  postulacion_id?: string | null;
  nombre: string;
  cliente?: string | null;
  entidad?: string | null;
  objeto: Objeto;
  fecha_presentacion?: string | null;
}

export function crearRevision(db: DB, d: DatosRevision, usuario: string): FilaRevision {
  const id = siguiente(db, 'qc_revisiones', 'REV');
  db.prepare(
    `INSERT INTO qc_revisiones (id, proceso_id, postulacion_id, nombre, cliente, entidad, objeto, fecha_presentacion, creado_por, creado_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, d.proceso_id ?? null, d.postulacion_id ?? null, d.nombre, d.cliente ?? null, d.entidad ?? null, d.objeto, d.fecha_presentacion ?? null, usuario, ahoraISO());
  bitacora(db, id, null, 'revision_creada', 'revision', null, null, d.nombre, null, usuario);
  return obtenerRevision(db, id)!;
}

export const obtenerRevision = (db: DB, id: string) =>
  db.prepare('SELECT * FROM qc_revisiones WHERE id = ?').get(id) as FilaRevision | undefined;

export const revisionDeProceso = (db: DB, procesoId: string) =>
  db.prepare('SELECT * FROM qc_revisiones WHERE proceso_id = ? ORDER BY creado_en DESC').all(procesoId) as FilaRevision[];

export interface ResumenRevision extends FilaRevision {
  n_bases: number;
  n_expediente: number;
  n_requisitos: number;
  ultima_corrida: string | null;
  veredicto: string | null;
  proceso_nomenclatura: string | null;
  estados: ('CUMPLE' | 'NO CUMPLE' | 'NO DETERMINABLE' | 'PENDIENTE')[];
}

export function listarRevisiones(db: DB): ResumenRevision[] {
  const filas = db
    .prepare(
      `SELECT r.*,
        (SELECT COUNT(*) FROM qc_documentos d WHERE d.revision_id = r.id AND d.rol = 'bases') AS n_bases,
        (SELECT COUNT(*) FROM qc_documentos d WHERE d.revision_id = r.id AND d.rol = 'expediente') AS n_expediente,
        (SELECT COUNT(*) FROM qc_requisitos q WHERE q.revision_id = r.id AND q.estado_revision != 'eliminado') AS n_requisitos,
        (SELECT c.id FROM qc_corridas c WHERE c.revision_id = r.id AND c.estado = 'terminada' ORDER BY c.iniciada_en DESC LIMIT 1) AS ultima_corrida,
        (SELECT c.veredicto FROM qc_corridas c WHERE c.revision_id = r.id AND c.estado = 'terminada' ORDER BY c.iniciada_en DESC LIMIT 1) AS veredicto,
        (SELECT p.nomenclatura FROM procesos p WHERE p.id = r.proceso_id) AS proceso_nomenclatura
       FROM qc_revisiones r ORDER BY r.creado_en DESC`,
    )
    .all() as Omit<ResumenRevision, 'estados'>[];
  return filas.map((f) => {
    const evs = f.ultima_corrida
      ? (db
          .prepare(
            `SELECT q.codigo, e.estado, e.correccion_estado FROM qc_requisitos q LEFT JOIN qc_evaluaciones e ON e.requisito = q.codigo AND e.corrida_id = ?
             WHERE q.revision_id = ? AND q.estado_revision != 'eliminado' AND q.categoria IN ('admision','calificacion') ORDER BY q.orden`,
          )
          .all(f.ultima_corrida, f.id) as { estado: string | null; correccion_estado: string | null }[])
      : [];
    return { ...f, estados: evs.map((x) => (x.correccion_estado ?? x.estado ?? 'PENDIENTE') as ResumenRevision['estados'][number]) };
  });
}

export function eliminarRevision(db: DB, id: string) {
  db.prepare('DELETE FROM qc_revisiones WHERE id = ?').run(id);
}

// ------------------------------------------------------------------------------------ documentos

export const documentosDe = (db: DB, revisionId: string) =>
  db.prepare('SELECT * FROM qc_documentos WHERE revision_id = ? ORDER BY id').all(revisionId) as FilaDocumento[];

export const documentoPorId = (db: DB, id: number) => db.prepare('SELECT * FROM qc_documentos WHERE id = ?').get(id) as FilaDocumento | undefined;

export const documentoPorCodigo = (db: DB, revisionId: string, codigo: string) =>
  db.prepare('SELECT * FROM qc_documentos WHERE revision_id = ? AND codigo = ?').get(revisionId, codigo) as FilaDocumento | undefined;

export function siguienteCodigoDocumento(db: DB, revisionId: string): string {
  const f = db
    .prepare(`SELECT MAX(CAST(SUBSTR(codigo, 5) AS INTEGER)) AS n FROM qc_documentos WHERE revision_id = ?`)
    .get(revisionId) as { n: number | null };
  return `DOC-${String((f.n ?? 0) + 1).padStart(4, '0')}`;
}

export interface PaginaFila {
  pagina: number;
  texto: string;
  origen: 'texto' | 'ocr';
  caracteres: number;
  legible: number;
  confianza_ocr: number | null;
}

export const paginasDe = (db: DB, documentoId: number) =>
  db.prepare('SELECT pagina, texto, origen, caracteres, legible, confianza_ocr FROM qc_paginas WHERE documento_id = ? ORDER BY pagina').all(documentoId) as PaginaFila[];

export const paginaDe = (db: DB, documentoId: number, pagina: number) =>
  db.prepare('SELECT pagina, texto, origen, caracteres, legible, confianza_ocr FROM qc_paginas WHERE documento_id = ? AND pagina = ?').get(documentoId, pagina) as PaginaFila | undefined;

// ------------------------------------------------------------------------------------ requisitos

export const requisitosDe = (db: DB, revisionId: string, incluirEliminados = false) =>
  db
    .prepare(`SELECT * FROM qc_requisitos WHERE revision_id = ? ${incluirEliminados ? '' : "AND estado_revision != 'eliminado'"} ORDER BY orden`)
    .all(revisionId) as FilaRequisito[];

export const requisitoPorCodigo = (db: DB, revisionId: string, codigo: string) =>
  db.prepare('SELECT * FROM qc_requisitos WHERE revision_id = ? AND codigo = ?').get(revisionId, codigo) as FilaRequisito | undefined;

// ------------------------------------------------------------------------------------ corridas

export const corridasDe = (db: DB, revisionId: string) =>
  db.prepare('SELECT * FROM qc_corridas WHERE revision_id = ? ORDER BY iniciada_en DESC').all(revisionId) as FilaCorrida[];

export const obtenerCorrida = (db: DB, id: string) => db.prepare('SELECT * FROM qc_corridas WHERE id = ?').get(id) as FilaCorrida | undefined;

export const evaluacionesDe = (db: DB, corridaId: string) =>
  db.prepare('SELECT * FROM qc_evaluaciones WHERE corrida_id = ? ORDER BY requisito').all(corridaId) as FilaEvaluacion[];

export const evaluacion = (db: DB, corridaId: string, requisito: string) =>
  db.prepare('SELECT * FROM qc_evaluaciones WHERE corrida_id = ? AND requisito = ?').get(corridaId, requisito) as FilaEvaluacion | undefined;

export interface FilaEvidencia {
  corrida_id: string;
  codigo: string;
  documento: string;
  pagina: number;
  extracto: string;
  datos: string;
  fecha_doc: string | null;
  emisor: string | null;
  requisitos: string;
  confianza: number | null;
  origen_ocr: number;
  contradicciones: string;
}

export const evidenciasDe = (db: DB, corridaId: string) =>
  db.prepare('SELECT * FROM qc_evidencias WHERE corrida_id = ? ORDER BY codigo').all(corridaId) as FilaEvidencia[];

// ------------------------------------------------------------------------------------ bitácora

export function bitacora(
  db: DB,
  revisionId: string,
  corridaId: string | null,
  tipo: string,
  entidad: string | null,
  campo: string | null,
  antes: string | null,
  despues: string | null,
  motivo: string | null,
  autor: string,
) {
  db.prepare(
    `INSERT INTO qc_bitacora (revision_id, corrida_id, tipo, entidad, campo, antes, despues, motivo, autor, en) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(revisionId, corridaId, tipo, entidad, campo, antes, despues, motivo, autor, ahoraISO());
}

export interface FilaBitacora {
  id: number;
  revision_id: string;
  corrida_id: string | null;
  tipo: string;
  entidad: string | null;
  campo: string | null;
  antes: string | null;
  despues: string | null;
  motivo: string | null;
  autor: string;
  en: string;
}

export const bitacoraDe = (db: DB, revisionId: string) =>
  db.prepare('SELECT * FROM qc_bitacora WHERE revision_id = ? ORDER BY id').all(revisionId) as FilaBitacora[];
