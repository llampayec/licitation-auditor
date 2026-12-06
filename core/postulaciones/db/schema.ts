/** Tipos del módulo de seguimiento de postulaciones (docs/specs/postulaciones). */

export type EstadoPaso = 'PENDIENTE' | 'EN_CURSO' | 'TERMINADO' | 'NO_APLICA';
export type OrigenMarca = 'SISTEMA' | 'EQUIPO' | 'CORRECCION' | 'RECONSTRUIDO';
export type CondicionPaso = 'SIEMPRE' | 'POSTULA' | 'PRESENTADA' | 'GANADA' | 'GANADA_A' | 'GANADA_B';
export type SituacionPostulacion =
  | 'EVALUANDO'
  | 'EN_PREPARACION'
  | 'PRESENTADA'
  | 'GANADA'
  | 'NO_GANADA'
  | 'NO_POSTULADA'
  | 'CERRADA';
export type ResultadoPostulacion = 'GANO' | 'NO_GANO' | 'DESCALIFICADO_ERROR_FORMAL' | 'DESIERTO' | 'NULO';
/** Una oportunidad sólo responde si entra a la cartera. Lo que pasa después es procesos.decision. */
export type EstadoOportunidad = 'NUEVA' | 'EN_CARTERA' | 'DESCARTADA';

/** Motivos de descarte que ofrece la bandeja (R0.5). */
export const MOTIVOS_DESCARTE = [
  'Fuera de nuestras líneas',
  'Monto fuera de rango',
  'Plazo insuficiente',
  'Sin cliente postor disponible',
  'Experiencia insuficiente',
  'Otro',
] as const;

export interface CriterioBusqueda {
  id: number;
  nombre: string;
  linea: string | null;
  tipos: string; // JSON
  incluir: string; // JSON
  excluir: string; // JSON
  valor_min: number | null;
  valor_max: number | null;
  regiones: string; // JSON
  activo: number;
  creado_en: string;
}

export interface Oportunidad {
  id: string;
  ocid: string;
  nomenclatura: string | null;
  entidad: string | null;
  objeto: string | null;
  tipo: string | null;
  categoria: string | null;
  region: string | null;
  valor_referencial: number | null;
  moneda: string | null;
  publicada_en: string | null;
  detectada_en: string;
  presentacion: string | null;
  criterio_id: number | null;
  linea_sugerida: string | null;
  estado: EstadoOportunidad;
  motivo_descarte: string | null;
  nota: string | null;
  decidida_en: string | null;
  decidida_por: string | null;
  proceso_id: string | null;
  ejecucion_id: string | null;
  manual: string | null; // JSON con los datos cargados a mano (ver migración 011)
  fuente?: string; // SEACE u OXI (migración 017)
  url?: string | null;
  /** Clasificación guardada (migraciones 045 y 046); la calcula engine/clasificacion.ts. */
  tramo?: string | null;
  rol?: string | null;
  sector?: string | null;
  vigencia?: string | null;
  senal_cierre?: string | null;
  senal_cierre_en?: string | null;
  registro_revisado_en?: string | null;
  /** Fechas del cronograma según los datos abiertos (migración 047); la ficha, si se lee, manda. */
  consultas_fin?: string | null;
  absolucion?: string | null;
  integracion?: string | null;
  /** De la ficha (migración 048): hora de la presentación y cuándo se leyó por última vez. */
  presentacion_hora?: string | null;
  ficha_leida_en?: string | null;
}

export interface PasoCatalogo {
  numero: number;
  nombre: string;
  /** Etiqueta breve para el riel de etapas; el nombre largo es el que se lee en la etapa abierta. */
  corto: string | null;
  responsable_propuesto: string | null;
  condicion: CondicionPaso;
  puntos_control: string; // JSON
}

export interface Postulacion {
  id: string;
  proceso_id: string;
  oportunidad_id: string | null;
  cliente_postor: string | null;
  modalidad: 'A' | 'B' | null;
  situacion: SituacionPostulacion;
  resultado: ResultadoPostulacion | null;
  resultado_fuente: 'SEACE' | 'MANUAL' | null;
  resultado_nota: string | null;
  resultado_por_confirmar: string | null;
  monto_adjudicado: number | null;
  buena_pro_revisada_en?: string | null;
  buena_pro_hallazgo?: string | null;
  decidida_en: string | null;
  motivo_descarte: string | null;
  reconstruida: number;
  creado_en: string;
  actualizado_en: string;
}

export interface PasoPostulacion {
  id: number;
  postulacion_id: string;
  numero: number;
  estado: EstadoPaso;
  responsable_id: string | null;
  responsable_nombre: string | null;
  inicio: string | null;
  fin: string | null;
  origen_inicio: OrigenMarca | null;
  origen_fin: OrigenMarca | null;
}

export interface PuntoControl {
  id: number;
  paso_id: number;
  orden: number;
  marcado_en: string;
  marcado_por: string | null;
}

/** Pasos que se abren al decidir postular. */
export const PASOS_PREPARACION = [3, 4, 5] as const;
export const PASO_BUSQUEDA = 1;
export const PASO_DECISION = 2;
export const PASO_CALIDAD = 6;
export const PASO_SEGUIMIENTO = 7;
export const PASO_CONTRATO = 8;
