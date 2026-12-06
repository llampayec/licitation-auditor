import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { OcdsCompiledRelease } from '@/core/cartera/ocds/client';
import { fechasDelRegistro } from '@/core/postulaciones/engine/fechasRegistro';

const FIXTURES = path.join(process.cwd(), 'tests/cartera/fixtures/ocds');
const registro = (archivo: string): OcdsCompiledRelease =>
  JSON.parse(readFileSync(path.join(FIXTURES, archivo), 'utf8')).records[0].compiledRelease;

describe('fechas del cronograma en el registro OCDS', () => {
  it('lee convocatoria, fin de consultas, absolución e integración de un registro real', () => {
    expect(fechasDelRegistro(registro('CP-ABR-7-2026-MTC_21-1.json'))).toEqual({
      convocatoria: '2026-10-29',
      consultas_fin: '2026-11-03',
      absolucion: '2026-11-09',
      integracion: '2026-11-09',
    });
  });

  it('la hora con zona de Lima no corre el día: 23:59 del 3/11 sigue siendo el 3/11', () => {
    const r = registro('CP-ABR-7-2026-MTC_21-1.json');
    expect((r.tender as { enquiryPeriod?: { endDate?: string } }).enquiryPeriod?.endDate).toBe('2026-11-03T23:59:00-05:00');
    expect(fechasDelRegistro(r).consultas_fin).toBe('2026-11-03');
  });

  it('nunca toma tenderPeriod.endDate como presentación: no hay presentación en el registro', () => {
    expect(Object.keys(fechasDelRegistro(registro('CP-ABR-12-2026-PRORRIDRE_DEC-1.json')))).not.toContain('presentacion');
  });

  it('si se publicaron bases integradas dos veces, vale la última', () => {
    const r = registro('CP-ABR-7-2026-MTC_21-1.json');
    r.tender!.documents!.push({ documentType: 'biddingDocuments', title: 'Bases Integradas', datePublished: '2026-11-20T10:00:00-05:00' });
    expect(fechasDelRegistro(r).integracion).toBe('2026-11-20');
  });

  it('lo que el registro no publica queda vacío, no supuesto', () => {
    expect(fechasDelRegistro({ tender: {} })).toEqual({ convocatoria: null, consultas_fin: null, absolucion: null, integracion: null });
  });
});
