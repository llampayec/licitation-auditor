import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { BASES, pdfConPaginas, pdfEscaneado } from './fixtures';

describe('lector en JavaScript (sin poppler ni Tesseract)', () => {
  // Dentro de la prueba y no al importar: todos los archivos se importan antes de que corra
  // ninguna prueba, así que fijarlo arriba deja ganar al último que se importó.
  beforeAll(() => {
    process.env.DATA_ROOT = mkdtempSync(path.join(tmpdir(), 'qc-js-'));
    process.env.LECTOR = 'js';
  });

  it('lee el texto de un PDF', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'qc-pdf-'));
    const f = path.join(dir, 'b.pdf');
    writeFileSync(f, await pdfConPaginas(BASES));
    const { extraerPaginas } = await import('@/core/qc/extraccion');
    const p = await extraerPaginas(f, 'pdf');
    expect(p).toHaveLength(2);
    expect(p[0]!.texto).toContain('RNP vigente');
    expect(p[1]!.texto).toMatch(/1 000 000/);
    expect(p.every((x) => x.legible && x.origen === 'texto')).toBe(true);
  });

  it('reconoce el texto de una página escaneada', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'qc-esc-'));
    const f = path.join(dir, 'e.pdf');
    writeFileSync(f, await pdfEscaneado(['CONTRATO N 001-2022', 'Monto contractual S/ 400 000.00', 'Conformidad de servicio emitida el 15/03/2023']));
    const { extraerPaginas } = await import('@/core/qc/extraccion');
    const p = await extraerPaginas(f, 'pdf');
    expect(p[0]!.origen).toBe('ocr');
    expect(p[0]!.texto).toMatch(/400\s?000/);
    expect(p[0]!.legible).toBe(true);
  }, 120_000);
});
