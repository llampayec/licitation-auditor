import { describe, expect, it } from 'vitest';
import { calcularVeredicto, chequeoNumerico, chequeoVigencia, diasUnion, reconciliar, semaforo } from '@/core/qc/puntaje';
import type { FilaEvaluacion, FilaRequisito } from '@/core/qc/tipos';

const req = (codigo: string, extra: Partial<FilaRequisito> = {}): FilaRequisito => ({
  revision_id: 'REV-0001', codigo, orden: 1, categoria: 'calificacion', eliminatorio: 1, peso: 2, descripcion: 'x', condicion: '', evidencia_pedida: '',
  documentos_esperados: '[]', criterio: '', numerico: null, vigencia: null, referencias: '[]', version_bases: null, estado_revision: 'aprobado', ...extra,
});
const ev = (requisito: string, estado: FilaEvaluacion['estado'], extra: Partial<FilaEvaluacion> = {}): FilaEvaluacion => ({
  corrida_id: 'RUN', requisito, estado, razon: '', evidencia: '[]', faltante: '[]', contradicciones: '[]', chequeo_numerico: null, chequeo_vigencia: null,
  confianza: 1, intentos: 1, excepcion: null, instruccion: null, evaluada_en: '', correccion_estado: null, correccion_motivo: null, correccion_autor: null,
  correccion_en: null, analisis_falla: null, ...extra,
});

describe('diasUnion', () => {
  it('no cuenta dos veces los periodos traslapados', () => {
    const d = diasUnion([{ inicio: '2020-01-01', fin: '2021-12-31' }, { inicio: '2021-07-01', fin: '2022-06-30' }]);
    expect(d).toBe(912); // 01/01/2020 a 30/06/2022, ambos incluidos
  });
  it('suma periodos separados y une los contiguos', () => {
    expect(diasUnion([{ inicio: '2020-01-01', fin: '2020-01-10' }, { inicio: '2020-01-11', fin: '2020-01-20' }])).toBe(20);
    expect(diasUnion([{ inicio: '2020-01-01', fin: '2020-01-10' }, { inicio: '2020-03-01', fin: '2020-03-05' }])).toBe(15);
  });
  it('ignora periodos inválidos', () => {
    expect(diasUnion([{ inicio: '2020-02-01', fin: '2020-01-01' }, { inicio: 'x', fin: 'y' }])).toBe(0);
  });
});

describe('chequeoNumerico', () => {
  const e = (codigo: string, monto: number, documento = 'DOC-0001') => ({ codigo, documento, datos: { monto } });
  it('suma montos y compara con el mínimo', () => {
    const r = chequeoNumerico({ kind: 'min', value: 1_000_000, unit: 'PEN', aggregation: 'sum' }, [e('EVI-1', 400000), e('EVI-2', 350000), e('EVI-3', 300000)]);
    expect(r).toMatchObject({ offered: 1_050_000, cumple: true, ratio: 1 });
  });
  it('calcula el logro proporcional cuando no alcanza', () => {
    const r = chequeoNumerico({ kind: 'min', value: 1_000_000, unit: 'PEN', aggregation: 'sum' }, [e('EVI-1', 850000)]);
    expect(r).toMatchObject({ offered: 850000, cumple: false, ratio: 0.85 });
  });
  it('no cuenta dos veces la misma evidencia ni los documentos duplicados', () => {
    const r = chequeoNumerico({ kind: 'min', value: 500, unit: 'PEN', aggregation: 'sum' }, [e('EVI-1', 300), e('EVI-1', 300), e('EVI-2', 300, 'DOC-0009')], new Set(['DOC-0009']));
    expect(r?.offered).toBe(300);
  });
  it('mide la experiencia por unión de periodos', () => {
    const r = chequeoNumerico(
      { kind: 'min', value: 3, unit: 'años', aggregation: 'union_days' },
      [
        { codigo: 'EVI-1', documento: 'D', datos: { fecha_inicio: '2020-01-01', fecha_fin: '2021-12-31' } },
        { codigo: 'EVI-2', documento: 'D', datos: { fecha_inicio: '2021-07-01', fecha_fin: '2022-06-30' } },
      ],
    );
    expect(r?.cumple).toBe(false);
    expect(r?.offered).toBeCloseTo(2.5, 1);
  });
  it('devuelve null sin evidencias utilizables', () => {
    expect(chequeoNumerico({ kind: 'min', value: 1, unit: 'PEN', aggregation: 'sum' }, [])).toBeNull();
  });
});

describe('chequeoVigencia y reconciliación', () => {
  it('compara el vencimiento con la fecha de presentación', () => {
    const c = chequeoVigencia({ must_be_valid_at: 'fecha_presentacion' }, [{ codigo: 'E', documento: 'D', datos: { vigencia_hasta: '2026-06-30' } }], '2026-11-12');
    expect(c?.vigente).toBe(false);
    expect(reconciliar('CUMPLE', null, c).estado).toBe('NO CUMPLE');
  });
  it('si el código contradice a la IA, queda NO DETERMINABLE con la contradicción', () => {
    const n = chequeoNumerico({ kind: 'min', value: 100, unit: 'PEN', aggregation: 'sum' }, [{ codigo: 'E', documento: 'D', datos: { monto: 50 } }]);
    const r = reconciliar('CUMPLE', n, null);
    expect(r.estado).toBe('NO DETERMINABLE');
    expect(r.contradicciones).toHaveLength(1);
  });
  it('si la IA no pudo decidir, el cálculo decide', () => {
    const n = chequeoNumerico({ kind: 'min', value: 100, unit: 'PEN', aggregation: 'sum' }, [{ codigo: 'E', documento: 'D', datos: { monto: 150 } }]);
    expect(reconciliar('NO DETERMINABLE', n, null).estado).toBe('CUMPLE');
  });
});

describe('calcularVeredicto', () => {
  it('NO CUMPLE si un eliminatorio no cumple', () => {
    const v = calcularVeredicto([req('REQ-001'), req('REQ-002')], [ev('REQ-001', 'CUMPLE'), ev('REQ-002', 'NO CUMPLE')], 'ahora');
    expect(v.veredicto).toBe('NO CUMPLE');
    expect(v.eliminatorios_no_cumplen).toEqual(['REQ-002']);
    expect(v.cumplimiento_pct).toBe(50);
    expect(v.incumplimiento_pct).toBe(50);
  });
  it('PENDIENTE DE REVISIÓN si un eliminatorio es no determinable', () => {
    const v = calcularVeredicto([req('REQ-001'), req('REQ-002')], [ev('REQ-001', 'CUMPLE'), ev('REQ-002', 'NO DETERMINABLE')], 'ahora');
    expect(v.veredicto).toBe('PENDIENTE DE REVISIÓN');
    expect(v.cobertura_pct).toBe(50);
  });
  it('CUMPLE si todos cumplen', () => {
    const v = calcularVeredicto([req('REQ-001')], [ev('REQ-001', 'CUMPLE')], 'ahora');
    expect(v.veredicto).toBe('CUMPLE');
    expect(v.cumplimiento_pct).toBe(100);
  });
  it('pondera por peso y usa el logro proporcional de los numéricos', () => {
    const v = calcularVeredicto(
      [req('REQ-001', { peso: 1, eliminatorio: 0, categoria: 'admision' }), req('REQ-002', { peso: 3, eliminatorio: 0, numerico: '{}' })],
      [ev('REQ-001', 'CUMPLE'), ev('REQ-002', 'NO CUMPLE', { chequeo_numerico: JSON.stringify({ ratio: 0.5 }) })],
      'ahora',
    );
    expect(v.cumplimiento_pct).toBe(62.5);
  });
  it('excluye factores, obligaciones, informativos y eliminados del cálculo', () => {
    const v = calcularVeredicto(
      [req('REQ-001'), req('REQ-002', { categoria: 'factor_evaluacion' }), req('REQ-003', { categoria: 'informativo' }), req('REQ-004', { estado_revision: 'eliminado' })],
      [ev('REQ-001', 'CUMPLE'), ev('REQ-002', 'NO CUMPLE')],
      'ahora',
    );
    expect(v.conteos.total).toBe(1);
    expect(v.veredicto).toBe('CUMPLE');
    expect(v.por_categoria.factor_evaluacion?.no_cumple).toBe(1);
  });
  it('la corrección del auditor prevalece sobre el estado del sistema', () => {
    const v = calcularVeredicto([req('REQ-001')], [ev('REQ-001', 'NO CUMPLE', { correccion_estado: 'CUMPLE' })], 'ahora');
    expect(v.veredicto).toBe('CUMPLE');
  });
  it('sin determinables el cumplimiento es null', () => {
    const v = calcularVeredicto([req('REQ-001')], [], 'ahora');
    expect(v.cumplimiento_pct).toBeNull();
    expect(v.veredicto).toBe('PENDIENTE DE REVISIÓN');
  });
  it('semáforo', () => {
    expect(semaforo(100)).toBe('VERDE');
    expect(semaforo(85)).toBe('AMBAR');
    expect(semaforo(40)).toBe('ROJO');
    expect(semaforo(null)).toBe('NEUTRO');
  });
});
