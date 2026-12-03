import { describe, expect, it } from 'vitest';
import { aNumero, montoEnPaginas, montoEnTexto } from '@/core/postulaciones/engine/montoBases';

// Texto real de las bases de CP CON-SM-11-2026-MTC/21-1 (PROVIAS), leído el 2026-12-02.
const MTC = `CUANTÍA DE LA CONTRATACIÓN7
La cuantía de la contratación asciende a la suma de S/ 5,610,852.50 (Cinco millones
seiscientos diez mil ochocientos cincuenta y dos con 50/100 soles), incluidos los
impuestos de ley y cualquier otro concepto que incida en el costo total de la ejecución de la
contratación.`;

// Texto real de las bases de CP-ABR-2-2026-MDSRO/CS-1 (Santa Rosa de Ocopa), página 19 de 107,
// leído el 2026-12-03. Es un escaneo: este texto llega por OCR.
const SANTA_ROSA = `1.4. CUANTÍA DE LA CONTRATACIÓN
La cuantía de la contratación asciende a la suma de S/111,145.08 (ciento once mil ciento cuarenta
y cinco con 08/100 soles), incluidos los impuestos de ley y cualquier otro concepto que incida en
el costo total de la ejecución de la contratación.`;

describe('el monto leído de las bases', () => {
  it('lee la cuantía declarada, que es como la nombra la ley nueva', () => {
    const r = montoEnTexto(MTC);
    expect(r?.monto).toBe(5_610_852.5);
    expect(r?.ancla).toBe('CUANTIA DE LA CONTRATACION');
    expect(r?.firme).toBe(true);
  });

  it('la lee igual sin espacio después de la barra, como sale del escaneo', () => {
    const r = montoEnTexto(SANTA_ROSA);
    expect(r?.monto).toBe(111_145.08);
    expect(r?.firme).toBe(true);
  });

  // En el mismo expediente del MTC esta cifra es idéntica a la cuantía, y no es la cuantía:
  // es la facturación que se le exige al postor. Tomarla por monto sería correcto por
  // casualidad en este documento y falso en el siguiente.
  it('no confunde la experiencia exigida al postor con el monto', () => {
    expect(montoEnTexto('El postor debe acreditar un monto facturado acumulado equivalente a S/ 5,610,852.50')).toBeNull();
  });

  it('no toma la garantía ni ninguna otra cifra suelta', () => {
    expect(montoEnTexto('garantía de fiel cumplimiento por el diez por ciento: S/ 11,114.50')).toBeNull();
  });

  // Un título de tabla no declara nada: la primera cifra que lo sigue puede ser un componente.
  it('marca como no firme lo que sale de un título de tabla', () => {
    const r = montoEnTexto('ESTRUCTURA DE VALOR REFERENCIAL\nRetribución S/ 74,500.00\nMateriales S/ 21,200.00');
    expect(r?.monto).toBe(74_500);
    expect(r?.ancla).toBe('VALOR REFERENCIAL');
    expect(r?.firme).toBe(false);
  });

  it('entre una lectura floja y una firme se queda con la firme, aunque venga después', () => {
    const r = montoEnPaginas([
      { numero: 12, texto: 'ESTRUCTURA DE VALOR REFERENCIAL\nRetribución S/ 74,500.00', via: 'OCR' },
      { numero: 19, texto: SANTA_ROSA, via: 'OCR' },
    ]);
    expect(r?.monto).toBe(111_145.08);
    expect(r?.pagina).toBe(19);
    expect(r?.via).toBe('OCR');
  });

  it('devuelve la página y la frase para que una persona pueda confirmarlo', () => {
    const r = montoEnPaginas([{ numero: 19, texto: SANTA_ROSA, via: 'OCR' }]);
    expect(r?.pagina).toBe(19);
    expect(r?.contexto).toContain('asciende a la suma de');
  });

  it('sin páginas con monto no inventa nada', () => {
    expect(montoEnPaginas([{ numero: 1, texto: 'CAPÍTULO I GENERALIDADES', via: 'TEXTO' }])).toBeNull();
    expect(montoEnTexto(null)).toBeNull();
  });

  it('rechaza las cifras que no son inequívocas en vez de adivinar', () => {
    expect(aNumero('111,145.08')).toBe(111_145.08);
    expect(aNumero('5610852.50')).toBe(5_610_852.5);
    expect(aNumero('1.386.053,80')).toBeNull();
    expect(aNumero('0')).toBeNull();
    expect(aNumero('once mil')).toBeNull();
  });
});
