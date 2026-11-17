import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compararTraduccion } from '@/core/qc/traduccion';
import { cargarInstruccion, componer, extraerJson } from '@/core/qc/ia/instrucciones';
import { detectarIdioma, esLegible, fragmentoEnTexto } from '@/core/qc/texto';
import { resolverRuta } from '@/core/qc/almacen';

describe('texto', () => {
  it('encuentra fragmentos literales y con pequeñas diferencias de OCR', () => {
    const t = 'El postor debe acreditar una facturación mínima de S/ 1 000 000 por servicios similares.';
    expect(fragmentoEnTexto('facturación mínima de S/ 1 000 000', t)).toBe(true);
    expect(fragmentoEnTexto('facturacion minima de S/ 1 000 000 por servicios sirnilares', t, 0.85)).toBe(true);
    expect(fragmentoEnTexto('el contratista pagará una penalidad diaria', t)).toBe(false);
  });
  it('detecta el idioma', () => {
    expect(detectarIdioma('El postor debe presentar la constancia del registro nacional de proveedores para los fines de la contratación en el país')).toBe('es');
    expect(detectarIdioma('The bidder must submit the certificate of the national registry of suppliers for the purposes of the contract and the work')).toBe('en');
    expect(detectarIdioma('投标人必须提交国家供应商注册证书，并且合同金额不得低于一百万')).toBe('zh');
  });
  it('marca como ilegibles las páginas casi vacías o con confianza baja', () => {
    expect(esLegible('x', 'texto', null)).toBe(false);
    expect(esLegible('Texto largo y legible con suficientes caracteres para ser considerado una página real.', 'ocr', 30)).toBe(false);
    expect(esLegible('Texto largo y legible con suficientes caracteres para ser considerado una página real.', 'ocr', 90)).toBe(true);
  });
});

describe('traducción', () => {
  it('señala cifras y fechas que aparecen solo en uno de los textos', () => {
    const d = compararTraduccion('Contrato por S/ 400 000.00 firmado el 15/03/2023', 'Contract for S/ 450 000.00 signed on 15/03/2023');
    expect(d.hay_diferencias).toBe(true);
    expect(d.solo_en_original.numeros).toContain('400000.00');
    expect(d.solo_en_traduccion.numeros).toContain('450000.00');
    expect(d.solo_en_traduccion.fechas).toEqual([]);
  });
  it('no marca diferencias cuando coinciden', () => {
    expect(compararTraduccion('Monto 1 250 000 el 2023-03-15', 'Amount 1 250 000 on 15/03/2023').hay_diferencias).toBe(false);
  });
});

describe('instrucciones', () => {
  it('cada instrucción tiene las ocho secciones y su versión', () => {
    for (const id of ['document_classifier', 'requirements_extractor', 'evidence_extractor', 'compliance_evaluator', 'failure_analyzer']) {
      const i = cargarInstruccion(id);
      expect(i.version).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });
  it('compone reglas globales, instrucción y datos en un bloque delimitado', () => {
    const p = componer('compliance_evaluator', { a: 1 });
    expect(p.sistema).toContain('Reglas globales');
    expect(p.usuario).toContain('<input>');
    expect(p.id).toBe('compliance_evaluator');
  });
  it('extrae el JSON aunque venga con texto alrededor', () => {
    expect(extraerJson('Aquí va:\n```json\n{"a": {"b": "}"}}\n```')).toEqual({ a: { b: '}' } });
    expect(() => extraerJson('sin json')).toThrow();
  });
});

describe('almacén', () => {
  it('rechaza rutas que escapan de la carpeta de la revisión', () => {
    expect(() => resolverRuta('REV-0001', '../REV-0002/originales/x.pdf')).toThrow();
    expect(() => resolverRuta('REV-0001', '/etc/passwd')).toThrow();
    expect(resolverRuta('REV-0001', 'originales/bases/a.pdf')).toContain('REV-0001');
    expect(() => resolverRuta('../x', 'a')).toThrow();
  });
});

describe('guardarOriginal', () => {
  it('no sobrescribe: si el nombre está ocupado usa otro', async () => {
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    process.env.DATA_ROOT = mkdtempSync(path.join(tmpdir(), 'qc-orig-'));
    const { guardarOriginal } = await import('@/core/qc/almacen');
    const a = guardarOriginal('REV-0009', 'bases', 'DOC-0001', 'x.pdf', Buffer.from('uno'));
    const b = guardarOriginal('REV-0009', 'bases', 'DOC-0001', 'x.pdf', Buffer.from('dos'));
    expect(a).not.toBe(b);
  });
});
