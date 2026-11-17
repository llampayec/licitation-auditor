/** Reglas de evaluación (versionadas). Cambiar un valor aquí cambia el veredicto sin tocar la lógica. */
export const REGLAS = {
  version: '1.0.0',
  categorias_incluidas: ['admision', 'calificacion'] as const,
  reportadas_aparte: ['factor_evaluacion'] as const,
  pesos_por_defecto: { admision: 1, calificacion: 2 } as Record<string, number>,
  eliminatorio_por_defecto: { admision: true, calificacion: true } as Record<string, boolean>,
  logro_parcial_numerico: true,
  semaforo: { verde_desde: 100, ambar_desde: 80 },
  /** Páginas con menos caracteres que esto se tratan como escaneo y pasan por reconocimiento de texto. */
  minimo_caracteres_pagina: 40,
  /** Proporción mínima de caracteres de texto válido para considerar legible una página. */
  proporcion_minima_valida: 0.6,
  /** Confianza mínima del reconocimiento de texto para considerar legible una página escaneada. */
  confianza_minima_ocr: 55,
  /** Coincidencia mínima de un fragmento citado con el texto de su página (texto reconocido por OCR). */
  coincidencia_minima: 0.85,
};

export type Reglas = typeof REGLAS;
