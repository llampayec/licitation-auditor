import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fechaDeSenal, senalDeCierre } from '@/core/postulaciones/engine/cierre';
import type { OcdsCompiledRelease } from '@/core/cartera/ocds/client';

const FIXTURES = path.join(process.cwd(), 'tests/cartera/fixtures/ocds');
const registro = (archivo: string): OcdsCompiledRelease =>
  JSON.parse(readFileSync(path.join(FIXTURES, archivo), 'utf8')).records[0].compiledRelease;

describe('señal de cierre en el registro OCDS', () => {
  it('una buena pro publicada cierra la convocatoria', () => {
    expect(senalDeCierre(registro('CP-ABR-12-2026-PRORRIDRE_DEC-1.json'))).toBe('BUENA_PRO');
  });

  it('el informe de declaratoria de desierto cierra la convocatoria aunque no haya buena pro', () => {
    expect(senalDeCierre(registro('CP-ABR-66-2026-GRU-GR-C-1.json'))).toBe('EVALUACION_O_DESIERTO');
  });

  it('con bases y absolución de consultas solamente no se da por cerrada', () => {
    expect(senalDeCierre(registro('CP-ABR-7-2026-MTC_21-1.json'))).toBeNull();
  });

  it('los participantes registrados no son señal de cierre', () => {
    const conParticipantes = {
      tender: { numberOfTenderers: 89, documents: [{ documentType: 'biddingDocuments', title: 'Bases Integradas' }] },
    } as unknown as OcdsCompiledRelease;
    expect(senalDeCierre(conParticipantes)).toBeNull();
  });

  it('un acta de presentación de propuestas cierra la fase de presentación', () => {
    const r = { tender: { documents: [{ documentType: 'other', title: 'Acta de Presentación de Propuestas' }] } };
    expect(senalDeCierre(r as OcdsCompiledRelease)).toBe('PROPUESTAS_PRESENTADAS');
  });

  it('la fecha de la señal es la más temprana que publica el registro', () => {
    const r = {
      awards: [{ date: '2026-11-20T10:00:00-05:00' }],
      tender: { documents: [{ documentType: 'evaluationReports', datePublished: '2026-11-18T09:00:00-05:00' }] },
    };
    expect(fechaDeSenal(r as OcdsCompiledRelease)).toBe('2026-11-18');
  });

  it('sin señal no hay fecha', () => {
    expect(fechaDeSenal({ tender: { documents: [] } } as unknown as OcdsCompiledRelease)).toBeNull();
  });
});
