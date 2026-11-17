import { describe, it, expect } from 'vitest';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';

describe('título de la convocatoria', () => {
  it('deja el nombre del proyecto y quita la fórmula inicial y el CUI', () => {
    const t = tituloConvocatoria(
      'CONTRATACIÓN DEL SERVICIO DE CONSULTORÍA DE OBRA PARA LA SUPERVISIÓN DE LA EJECUCIÓN DE OBRA: ¿MEJORAMIENTO DEL SERVICIO DE EDUCACIÓN SECUNDARIA EN I.E. ALFREDO VARGAS GUERRA DISTRITO DE YARINACOCHA¿ ¿ CUI Nº 2662854',
    );
    expect(t).toBe('Mejoramiento del Servicio de Educación Secundaria en I.E. Alfredo Vargas Guerra');
  });
  it('sin dos puntos usa el texto completo y respeta lo que ya viene en minúsculas', () => {
    expect(tituloConvocatoria('SERVICIO DE TOPOGRAFÍA Y VULNERABILIDAD PARA EL COP LA ATARJEA')).toBe(
      'Servicio de Topografía y Vulnerabilidad para el COP la Atarjea',
    );
    expect(tituloConvocatoria('Saldo de obra: Ampliación del sistema de agua potable de Cieneguilla')).toContain('Ampliación');
  });
  it('devuelve null si no hay objeto', () => {
    expect(tituloConvocatoria(null)).toBeNull();
    expect(tituloConvocatoria('')).toBeNull();
  });
});
