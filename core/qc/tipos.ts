import { z } from 'zod';

/** Tipos y esquemas del control de calidad documental. Los esquemas validan lo que devuelve la IA. */

export const CATEGORIAS = ['admision', 'calificacion', 'factor_evaluacion', 'obligacion_ejecucion', 'informativo'] as const;
export type Categoria = (typeof CATEGORIAS)[number];

export const ESTADOS = ['CUMPLE', 'NO CUMPLE', 'NO DETERMINABLE'] as const;
export type Estado = (typeof ESTADOS)[number];

export const OBJETOS = ['bienes', 'servicios', 'consultoria', 'obras'] as const;
export type Objeto = (typeof OBJETOS)[number];

export const TIPOS_DOCUMENTO = [
  'bases_administrativas',
  'bases_integradas',
  'absolucion_consultas',
  'anexo',
  'declaracion_jurada',
  'contrato',
  'orden_compra_servicio',
  'conformidad',
  'comprobante_pago',
  'constancia',
  'certificado',
  'constancia_rnp',
  'vigencia_poder',
  'curriculum',
  'titulo_profesional',
  'habilitacion_profesional',
  'documentacion_legal',
  'documentacion_tecnica',
  'otros',
] as const;

export const NOMBRE_CATEGORIA: Record<Categoria, string> = {
  admision: 'Admisión',
  calificacion: 'Calificación',
  factor_evaluacion: 'Factor de evaluación',
  obligacion_ejecucion: 'Obligación de ejecución',
  informativo: 'Informativo',
};

export const NOMBRE_OBJETO: Record<Objeto, string> = {
  bienes: 'Bienes',
  servicios: 'Servicios',
  consultoria: 'Consultoría',
  obras: 'Obras',
};

export const NOMBRE_TIPO_DOCUMENTO: Record<string, string> = {
  bases_administrativas: 'Bases administrativas',
  bases_integradas: 'Bases integradas',
  absolucion_consultas: 'Absolución de consultas',
  anexo: 'Anexo',
  declaracion_jurada: 'Declaración jurada',
  contrato: 'Contrato',
  orden_compra_servicio: 'Orden de compra o de servicio',
  conformidad: 'Conformidad',
  comprobante_pago: 'Comprobante de pago',
  constancia: 'Constancia',
  certificado: 'Certificado',
  constancia_rnp: 'Constancia del RNP',
  vigencia_poder: 'Vigencia de poder',
  curriculum: 'Currículum',
  titulo_profesional: 'Título profesional',
  habilitacion_profesional: 'Habilitación profesional',
  documentacion_legal: 'Documentación legal',
  documentacion_tecnica: 'Documentación técnica',
  otros: 'Otros',
};

// ------------------------------------------------------------------ esquemas de lo que devuelve la IA

const fechaIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const esquemaClasificacion = z.object({
  doc_type: z.enum(TIPOS_DOCUMENTO),
  date: fechaIso.nullish(),
  issuer: z.string().nullish(),
  confidence: z.number().min(0).max(1).default(0.5),
  observations: z.string().nullish(),
});
export type Clasificacion = z.infer<typeof esquemaClasificacion>;

export const esquemaNumerico = z.object({
  kind: z.enum(['min', 'max']),
  value: z.number(),
  unit: z.string(),
  aggregation: z.enum(['sum', 'max', 'count', 'union_days']).default('sum'),
});
export type Numerico = z.infer<typeof esquemaNumerico>;

export const esquemaVigencia = z.object({ must_be_valid_at: z.string() });
export type Vigencia = z.infer<typeof esquemaVigencia>;

export const esquemaReferencia = z.object({
  document_id: z.string(),
  page: z.number().int().min(1),
  section: z.string().nullish(),
});

export const esquemaRequisitoIA = z.object({
  category: z.enum(CATEGORIAS),
  eliminatory: z.boolean().optional(),
  description: z.string().min(3),
  condition: z.string().default(''),
  requested_evidence: z.string().default(''),
  expected_documents: z.array(z.string()).default([]),
  compliance_criterion: z.string().default(''),
  numeric: esquemaNumerico.nullish(),
  validity: esquemaVigencia.nullish(),
  source_refs: z.array(esquemaReferencia).default([]),
  bases_version: z.string().nullish(),
});
export type RequisitoIA = z.infer<typeof esquemaRequisitoIA>;
export const esquemaListaRequisitos = z.object({ requirements: z.array(esquemaRequisitoIA) });

export const esquemaEvidenciaIA = z.object({
  page: z.number().int().min(1),
  excerpt: z.string().min(2),
  extracted_data: z
    .object({
      monto: z.number().nullish(),
      moneda: z.string().nullish(),
      fecha_inicio: fechaIso.nullish(),
      fecha_fin: fechaIso.nullish(),
      vigencia_hasta: fechaIso.nullish(),
      cantidad: z.number().nullish(),
      nombres: z.array(z.string()).nullish(),
      ruc: z.array(z.string()).nullish(),
      colegiatura: z.string().nullish(),
      cargo: z.string().nullish(),
    })
    .passthrough()
    .default({}),
  document_date: fechaIso.nullish(),
  issuer: z.string().nullish(),
  related_requirement_ids: z.array(z.string()).default([]),
  confidence: z.number().min(0).max(1).default(0.5),
  contradictions: z.array(z.string()).default([]),
});
export const esquemaListaEvidencias = z.object({ evidences: z.array(esquemaEvidenciaIA) });
export type EvidenciaIA = z.infer<typeof esquemaEvidenciaIA>;

export const esquemaEvaluacionIA = z.object({
  status: z.enum(ESTADOS),
  reason: z.string().min(2),
  evidence: z
    .array(z.object({ evidence_id: z.string(), document_id: z.string(), page: z.number().int().min(1), excerpt: z.string() }))
    .default([]),
  missing_evidence: z.array(z.string()).default([]),
  contradictions: z.array(z.string()).default([]),
  confidence: z.number().min(0).max(1).default(0.5),
});
export type EvaluacionIA = z.infer<typeof esquemaEvaluacionIA>;

export const esquemaAnalisisFalla = z.object({
  what_bases_require: z.string(),
  evidence_found: z.array(z.string()).default([]),
  gap: z.string(),
  related_documents: z.array(z.object({ document_id: z.string(), page: z.number().int().min(1) })).default([]),
  what_to_review: z.array(z.string()).default([]),
});

// ------------------------------------------------------------------ filas de la base

export interface FilaRevision {
  id: string;
  proceso_id: string | null;
  postulacion_id: string | null;
  nombre: string;
  cliente: string | null;
  entidad: string | null;
  objeto: Objeto;
  fecha_presentacion: string | null;
  creado_por: string;
  creado_en: string;
  requisitos_aprobados_en: string | null;
  requisitos_aprobados_por: string | null;
}

export interface FilaDocumento {
  id: number;
  revision_id: string;
  codigo: string;
  rol: 'bases' | 'expediente';
  nombre_original: string;
  ruta: string;
  sha256: string;
  bytes: number;
  mime: string | null;
  paginas: number | null;
  paginas_legibles: number | null;
  legibilidad: 'legible' | 'parcial' | 'ilegible' | null;
  tipo: string | null;
  fecha_doc: string | null;
  emisor: string | null;
  idioma: string | null;
  traduccion_de: string | null;
  discrepancias: string | null;
  duplicado_de: string | null;
  observaciones: string | null;
  estado: 'registrado' | 'procesando' | 'procesado' | 'error';
  error: string | null;
  subido_por: string;
  subido_en: string;
}

export interface FilaRequisito {
  revision_id: string;
  codigo: string;
  orden: number;
  categoria: Categoria;
  eliminatorio: number;
  peso: number;
  descripcion: string;
  condicion: string;
  evidencia_pedida: string;
  documentos_esperados: string;
  criterio: string;
  numerico: string | null;
  vigencia: string | null;
  referencias: string;
  version_bases: string | null;
  estado_revision: 'borrador' | 'aprobado' | 'editado' | 'anadido_manual' | 'eliminado';
}

export interface FilaEvaluacion {
  corrida_id: string;
  requisito: string;
  estado: Estado;
  razon: string;
  evidencia: string;
  faltante: string;
  contradicciones: string;
  chequeo_numerico: string | null;
  chequeo_vigencia: string | null;
  confianza: number | null;
  intentos: number;
  excepcion: string | null;
  instruccion: string | null;
  evaluada_en: string;
  correccion_estado: Estado | null;
  correccion_motivo: string | null;
  correccion_autor: string | null;
  correccion_en: string | null;
  analisis_falla: string | null;
}

export interface FilaCorrida {
  id: string;
  revision_id: string;
  iniciada_en: string;
  terminada_en: string | null;
  estado: 'en_curso' | 'terminada' | 'fallida';
  etapa: string | null;
  progreso: string | null;
  proveedor: string;
  modelo: string;
  usuario: string;
  uso: string;
  veredicto: string | null;
  error: string | null;
  versiones: string;
}

export interface Veredicto {
  veredicto: 'CUMPLE' | 'NO CUMPLE' | 'PENDIENTE DE REVISIÓN';
  cumplimiento_pct: number | null;
  incumplimiento_pct: number | null;
  cobertura_pct: number | null;
  conteos: { total: number; cumple: number; no_cumple: number; no_determinable: number };
  eliminatorios_no_cumplen: string[];
  eliminatorios_no_determinables: string[];
  por_categoria: Record<string, { total: number; cumple: number; no_cumple: number; no_determinable: number }>;
  version_reglas: string;
  calculado_en: string;
}

export const estadoEfectivo = (e: Pick<FilaEvaluacion, 'estado' | 'correccion_estado'>): Estado => e.correccion_estado ?? e.estado;

export const json = <T>(texto: string | null | undefined, porDefecto: T): T => {
  if (!texto) return porDefecto;
  try {
    return JSON.parse(texto) as T;
  } catch {
    return porDefecto;
  }
};
