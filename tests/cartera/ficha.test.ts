import { describe, it, expect } from 'vitest';
import { normalizarEtapaFicha, parsearFechaPeru, procesarCronogramaFicha } from '@/core/cartera/engine/ficha_parser';

describe('parser de ficha del SEACE', () => {
  it('normaliza nombres de etapa comunes del SEACE a TipoHito', () => {
    expect(normalizarEtapaFicha('Convocatoria')).toBe('CONVOCATORIA');
    expect(normalizarEtapaFicha('Formulación de Consultas y Observaciones a las Bases')).toBe('CONSULTAS');
    expect(normalizarEtapaFicha('Integración de las Bases')).toBe('INTEGRACION');
    expect(normalizarEtapaFicha('Presentación de Propuestas (Electrónica)')).toBe('PRESENTACION');
    expect(normalizarEtapaFicha('Presentación de Ofertas')).toBe('PRESENTACION');
    expect(normalizarEtapaFicha('Otorgamiento de la Buena Pro')).toBe('BUENA_PRO');
    expect(normalizarEtapaFicha('Consentimiento de la Buena Pro')).toBe('CONSENTIMIENTO');
    expect(normalizarEtapaFicha('Registro de Participantes')).toBeNull();
  });

  it('parsea fechas peruanas a ISO y extrae la hora', () => {
    expect(parsearFechaPeru('15/11/2026')).toEqual({ fecha: '2026-11-15', hora: null });
    expect(parsearFechaPeru('02/05/2026 23:59')).toEqual({ fecha: '2026-05-02', hora: '23:59' });
    expect(parsearFechaPeru('')).toEqual({ fecha: null, hora: null });
    expect(parsearFechaPeru(undefined)).toEqual({ fecha: null, hora: null });
  });

  it('procesa filas del cronograma priorizando la fecha fin como plazo', () => {
    const filas = [
      { etapa: 'Convocatoria', inicio: '01/11/2026', fin: '01/11/2026' },
      { etapa: 'Formulación de Consultas y Observaciones', inicio: '02/11/2026', fin: '10/11/2026' },
      { etapa: 'Integración de Bases', inicio: '15/11/2026', fin: '15/11/2026' },
      { etapa: 'Presentación de Ofertas', inicio: '20/11/2026 08:00', fin: '20/11/2026 17:00' },
      { etapa: 'Otorgamiento de la Buena Pro', inicio: '28/11/2026', fin: '28/11/2026' },
    ];

    const hitos = procesarCronogramaFicha(filas);
    expect(hitos).toHaveLength(5);
    expect(hitos[0]).toEqual({ tipo: 'CONVOCATORIA', fecha: '2026-11-01', hora: null });
    expect(hitos[1]).toEqual({ tipo: 'CONSULTAS', fecha: '2026-11-10', hora: null });
    expect(hitos[2]).toEqual({ tipo: 'INTEGRACION', fecha: '2026-11-15', hora: null });
    expect(hitos[3]).toEqual({ tipo: 'PRESENTACION', fecha: '2026-11-20', hora: '17:00' });
    expect(hitos[4]).toEqual({ tipo: 'BUENA_PRO', fecha: '2026-11-28', hora: null });
  });
});

import fichaReal from './fixtures/ficha/CP_CON-SM-5-2026-CS-GRP-1.json';
import { analizarCronogramaFicha, ErrorCronogramaFicha } from '@/core/cartera/engine/ficha_parser';

describe('ficha real del SEACE (CP CON-SM-5-2026-CS-GRP-1)', () => {
  it('cada etapa da un solo hito y la presentación es la fecha correcta', () => {
    const { hitos, desconocidas } = analizarCronogramaFicha(fichaReal.cronograma);
    expect(desconocidas).toEqual([]);
    expect(hitos).toEqual([
      { tipo: 'CONVOCATORIA', fecha: '2026-04-10', hora: null },
      { tipo: 'CONSULTAS', fecha: '2026-04-21', hora: '23:59' },
      { tipo: 'INTEGRACION', fecha: '2026-06-02', hora: null },
      { tipo: 'PRESENTACION', fecha: '2026-06-15', hora: '23:59' },
      { tipo: 'BUENA_PRO', fecha: '2026-06-16', hora: '08:30' },
    ]);
  });

  it('absolución, evaluación y registro de participantes no se confunden con plazos', () => {
    expect(normalizarEtapaFicha('Absolución de consultas y observaciones(Electronica)')).toBeNull();
    expect(normalizarEtapaFicha('Calificación y Evaluación de propuestas')).toBeNull();
    expect(normalizarEtapaFicha('Registro de participantes(Electronica)')).toBeNull();
  });

  it('dos etapas del mismo tipo con fechas distintas se rechazan sin guardar', () => {
    expect(() =>
      analizarCronogramaFicha([
        { etapa: 'Presentación de propuestas', fin: '15/06/2026' },
        { etapa: 'Presentación de ofertas', fin: '18/06/2026' },
      ]),
    ).toThrow(ErrorCronogramaFicha);
  });

  it('una etapa no reconocida se informa y no se adivina', () => {
    const r = analizarCronogramaFicha([{ etapa: 'Etapa nueva del SEACE', fin: '01/12/2026' }]);
    expect(r.hitos).toEqual([]);
    expect(r.desconocidas).toEqual(['Etapa nueva del SEACE']);
  });
});
