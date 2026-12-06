import { describe, expect, it } from 'vitest';
import {
  CORTE_COMPLEMENTARIO,
  CORTE_PRINCIPAL,
  sinPisoDeMonto,
  tramoDe,
  type Tramo,
} from '@/core/postulaciones/engine/umbral';

const tramo = (departamento: string | null, monto: number | null): Tramo => tramoDe({ departamento, monto });

describe('el umbral de GBO', () => {
  describe('fuera de Lima rigen los dos cortes', () => {
    it('por encima de 900 mil, radar principal', () => {
      expect(tramo('ANCASH', 3_400_000)).toBe('PRINCIPAL');
      expect(tramo('ANCASH', 900_001)).toBe('PRINCIPAL');
    });

    it('entre 200 mil y 900 mil, complementario', () => {
      expect(tramo('ANCASH', 450_000)).toBe('COMPLEMENTARIO');
      expect(tramo('ANCASH', 200_001)).toBe('COMPLEMENTARIO');
      expect(tramo('ANCASH', 900_000)).toBe('COMPLEMENTARIO');
    });

    it('hasta 200 mil, fuera de seguimiento ordinario', () => {
      expect(tramo('ANCASH', 80_000)).toBe('FUERA_DE_SEGUIMIENTO');
      expect(tramo('ANCASH', 200_000)).toBe('FUERA_DE_SEGUIMIENTO');
      expect(tramo('ANCASH', 1)).toBe('FUERA_DE_SEGUIMIENTO');
    });

    it('los cortes son estrictos, como dice el prompt', () => {
      // «estrictamente > S/900,000» y «> S/200,000 y <= S/900,000»: el valor exacto cae abajo.
      expect(tramo('CUSCO', CORTE_PRINCIPAL)).toBe('COMPLEMENTARIO');
      expect(tramo('CUSCO', CORTE_COMPLEMENTARIO)).toBe('FUERA_DE_SEGUIMIENTO');
    });
  });

  describe('en Lima no hay piso', () => {
    it('cualquier monto es radar principal', () => {
      expect(tramo('LIMA', 450_000)).toBe('PRINCIPAL');
      expect(tramo('LIMA', 15_000)).toBe('PRINCIPAL');
      expect(tramo('LIMA', 40_000_000)).toBe('PRINCIPAL');
    });

    it('el mismo monto cae distinto dentro y fuera', () => {
      // Son las 21 convocatorias limeñas que un piso nacional habría perdido.
      expect(tramo('LIMA', 450_000)).toBe('PRINCIPAL');
      expect(tramo('ANCASH', 450_000)).toBe('COMPLEMENTARIO');
    });

    it('el Callao no está exento mientras GBO no lo diga', () => {
      expect(sinPisoDeMonto('CALLAO')).toBe(false);
      expect(tramo('CALLAO', 450_000)).toBe('COMPLEMENTARIO');
    });
  });

  describe('lo que todavía no se puede clasificar se dice, no se supone', () => {
    it('sin monto publicado no se adivina que sea chica', () => {
      expect(tramo('ANCASH', null)).toBe('SIN_MONTO');
      expect(tramo('ANCASH', 0)).toBe('SIN_MONTO');
      expect(tramo('LIMA', null)).toBe('SIN_MONTO');
      expect(tramo(null, null)).toBe('SIN_MONTO');
    });

    it('con monto pero sin departamento no se supone que esté fuera de Lima', () => {
      // Suponerlo degradaría en silencio una limeña, que es el error del piso nacional.
      expect(tramo(null, 450_000)).toBe('SIN_UBICACION');
      expect(tramo(null, 900_000)).toBe('SIN_UBICACION');
    });

    it('por encima de 900 mil el departamento no hace falta: es principal dentro o fuera de Lima', () => {
      // Sin esto, la obra grande de un ministerio cuyo objeto no dice dónde queda saldría del
      // radar principal sólo por no saber algo que no cambia el resultado.
      expect(tramo(null, 5_000_000)).toBe('PRINCIPAL');
      expect(tramo(null, 900_001)).toBe('PRINCIPAL');
    });
  });
});
