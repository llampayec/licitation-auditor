import { describe, expect, it } from 'vitest';
import { leerOferta, ordenarOfertas } from '@/core/repositorio/ofertas';
import type { Fuente } from '@/core/repositorio/repo';

const fuente = (id: string, nombre: string, descripcion: string | null): Fuente => ({ id, nombre, descripcion, ruta: 'x.pdf', paginas: 204, proceso: null, creado_en: '2026-11-10' });

describe('lectura de una oferta presentada', () => {
  it('separa el código del concurso, la entidad, el postor, la obra y la fecha', () => {
    const o = leerOferta(
      fuente(
        'FTE-1',
        'Oferta técnica · CP 04-2026 Gobierno Regional de Áncash',
        'Consorcio Supervisor Productoras Áncash (Tongji 80 % + XDY S.A.C. 20 %). Supervisión de obra vial interurbana en 2 unidades productoras, CUI 2684083. Presentada el 10/11/2026.',
      ),
    );
    expect(o.codigo).toBe('CP 04-2026');
    expect(o.entidad).toBe('Gobierno Regional de Áncash');
    expect(o.postor).toBe('Consorcio Supervisor Productoras Áncash (Tongji 80 % + XDY S.A.C. 20 %)');
    expect(o.objeto).toBe('Supervisión de obra vial interurbana en 2 unidades productoras, CUI 2684083');
    expect(o.fecha).toBe('10/11/2026');
  });

  it('sin fecha en la descripción, la deja vacía para decir que falta', () => {
    const o = leerOferta(fuente('FTE-3', 'Oferta técnica · CP 67-2025 Puno', 'Beijing International Construction Consulting Co., Ltd Sucursal del Perú. Supervisión de la obra: mejoramiento del Centro de Salud Coata I-3, Puno.'));
    expect(o.fecha).toBeNull();
    expect(o.postor).toBe('Beijing International Construction Consulting Co., Ltd Sucursal del Perú');
    expect(o.objeto).toBe('Supervisión de la obra: mejoramiento del Centro de Salud Coata I-3, Puno');
  });

  it('un nombre sin código y una descripción de una sola frase se muestran enteros', () => {
    const o = leerOferta(fuente('FTE-4', 'Propuesta para el hospital', 'Supervisión del hospital regional'));
    expect(o.codigo).toBeNull();
    expect(o.entidad).toBe('Propuesta para el hospital');
    expect(o.postor).toBeNull();
    expect(o.objeto).toBe('Supervisión del hospital regional');
  });

  it('ordena de la más reciente a la más antigua y deja al final las de fecha desconocida', () => {
    const a = leerOferta(fuente('A', 'X', 'Presentada el 04/11/2026.'));
    const b = leerOferta(fuente('B', 'X', null));
    const c = leerOferta(fuente('C', 'X', 'Presentada el 10/11/2026.'));
    expect(ordenarOfertas([a, b, c]).map((o) => o.id)).toEqual(['C', 'A', 'B']);
  });
});
