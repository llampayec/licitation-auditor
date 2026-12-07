import type { Semaforo, TipoHito } from '../engine/deadlines';

/** Campos que solo escribe el proceso diario a partir de la fuente (OCDS o ficha del SEACE). */
export const CAMPOS_SEACE = [
  'entidad', 'objeto', 'tipo', 'valor_referencial', 'moneda', 'estado', 'etapa', 'comite', 'ficha_url', 'ocid',
] as const;

/** Campos que solo calcula el sistema. */
export const CAMPOS_CALCULADOS = [
  'proximo_hito', 'proximo_plazo', 'dias_habiles', 'semaforo', 'cambio_cronograma_en', 'verificado',
  'ultima_verificacion', 'ultima_revision_ficha', 'cerrado_en', 'proceso_anterior_id', 'revision_pendiente', 'motivo_revision',
] as const;

/** Campos que solo escribe una persona desde el tablero. */
export const CAMPOS_EQUIPO = [
  'linea', 'cliente', 'decision', 'responsable_id', 'experiencia_requerida', 'observaciones', 'enlace_bases',
  'participante_registrado',
] as const;

export type CampoSeace = (typeof CAMPOS_SEACE)[number];
export type CampoEquipo = (typeof CAMPOS_EQUIPO)[number];

/**
 * Los códigos que admite el CHECK de `procesos.decision`. EVALUANDO era REVISAR, retirado el
 * 2026-12-06: la migración 050 pasó esas filas a POR_REVISAR y nada lo escribe ya, pero sigue aquí
 * porque el CHECK lo admite y el historial lo nombra.
 */
export const DECISIONES = ['POR_REVISAR', 'EVALUANDO', 'PARTICIPAR', 'PRESENTADO', 'DESCARTADO'] as const;
export type Decision = (typeof DECISIONES)[number];

export type FuenteHito = 'SEACE' | 'FICHA_SEACE' | 'CORREO_SEACE' | 'MANUAL' | 'MIGRACION';
export type EstadoDato = 'CONFIRMADO' | 'NO_VERIFICADO' | 'MANUAL' | 'CONFIRMAR_EN_SEACE' | 'REVISAR_EN_SEACE';
export type TipoHistorial =
  | 'ALTA' | 'CAMBIO' | 'EDICION' | 'DIFERENCIA' | 'MIGRACION' | 'RECONVOCATORIA' | 'REACTIVACION' | 'AVISO' | 'CONFIGURACION';

export interface Proceso {
  id: string;
  nomenclatura: string | null;
  origen: 'SEACE' | 'MANUAL';
  portal: string | null;
  ocid: string | null;
  entidad: string | null;
  objeto: string | null;
  tipo: string | null;
  valor_referencial: number | null;
  moneda: string | null;
  estado: string | null;
  etapa: string | null;
  comite: string | null;
  ficha_url: string | null;
  proximo_hito: TipoHito | null;
  proximo_plazo: string | null;
  dias_habiles: number | null;
  semaforo: Semaforo | null;
  cambio_cronograma_en: string | null;
  verificado: 'SI' | 'NO' | 'NO_ENCONTRADO' | null;
  ultima_verificacion: string | null;
  ultima_revision_ficha: string | null;
  cerrado_en: string | null;
  proceso_anterior_id: string | null;
  revision_pendiente: number;
  motivo_revision: string | null;
  linea: string | null;
  cliente: string | null;
  decision: Decision;
  responsable_id: string | null;
  experiencia_requerida: string | null;
  observaciones: string | null;
  enlace_bases: string | null;
  participante_registrado: number;
  origen_migracion: string | null;
  creado_en: string;
  creado_por: string;
  actualizado_en: string;
}

export interface Hito {
  id: number;
  proceso_id: string;
  tipo: TipoHito;
  fecha: string | null;
  hora: string | null;
  valor_texto: string | null;
  fuente: FuenteHito;
  estado_dato: EstadoDato;
  confirmado_en: string | null;
  autor: string;
}
