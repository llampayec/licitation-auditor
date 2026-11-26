import { describe, expect, it } from 'vitest';
import { compararPlazo, type RegistroOficial } from '@/core/repositorio/contrasteCertificados';

const obra = (fecha_inicio: string | null, fecha_fin: string | null): RegistroOficial => ({
  codigo: '1', cui: null, nombre: 'Obra', entidad: null, estado: null, fecha_inicio, fecha_fin, contratista: null, ubicacion: null,
});

describe('el periodo del certificado frente al plazo oficial', () => {
  it('dentro del plazo', () => {
    expect(compararPlazo([{ desde: '2015-09-10', hasta: '2016-06-15' }], obra('2015-09-10', '2018-04-15'), 'CORRESPONDE')).toEqual({ tipo: 'DENTRO' });
  });

  it('un día de borde no es salirse del plazo', () => {
    expect(compararPlazo([{ desde: '2023-05-05', hasta: '2024-03-28' }], obra('2022-07-25', '2024-03-27'), 'CORRESPONDE').tipo).toBe('DENTRO');
  });

  it('cuenta los días después del cierre oficial', () => {
    expect(compararPlazo([{ desde: '2018-07-13', hasta: '2019-08-23' }], obra('2017-07-25', '2019-08-05'), 'OBSERVACION')).toEqual({ tipo: 'FUERA', antes: 0, despues: 18 });
  });

  it('con varios periodos toma el primero y el último', () => {
    const r = compararPlazo(
      [{ desde: '2015-11-13', hasta: '2015-12-12' }, { desde: '2016-03-16', hasta: '2018-02-18' }],
      obra('2016-03-01', '2018-07-19'),
      'CORRESPONDE',
    );
    expect(r).toEqual({ tipo: 'FUERA', antes: 109, despues: 0 });
  });

  it('sin plazo en el registro no inventa una comparación', () => {
    expect(compararPlazo([{ desde: '2017-06-16', hasta: '2018-08-04' }], obra(null, null), 'OBSERVACION').tipo).toBe('SIN_PLAZO');
  });

  it('si el registro es de otra obra, no compara fechas', () => {
    expect(compararPlazo([{ desde: '2016-05-01', hasta: '2018-05-31' }], obra('2016-03-01', '2018-07-19'), 'OTRA_OBRA').tipo).toBe('NO_SE_COMPARA');
  });
});
