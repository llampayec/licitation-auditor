import { describe, expect, it } from 'vitest';
import {
  nomenclaturaSiguiente,
  numeroDeConvocatoria,
  raizNomenclatura,
} from '@/core/cartera/engine/lifecycle';

describe('la nomenclatura: qué parte es el proceso y qué parte la llamada', () => {
  it('la raíz deja fuera el número de convocatoria', () => {
    expect(raizNomenclatura('CP CON-SM-5-2026-CS-GRP-1')).toBe('CP CON-SM-5-2026-CS-GRP');
    expect(raizNomenclatura('CP CON-SM-5-2026-CS-GRP-2')).toBe('CP CON-SM-5-2026-CS-GRP');
    expect(raizNomenclatura('LP-ABR-295-2026-CS/GR PUNO-1')).toBe('LP-ABR-295-2026-CS/GR PUNO');
  });

  it('dos llamadas del mismo proceso comparten raíz', () => {
    expect(raizNomenclatura('CP-ABR-2-2026-MDP-2')).toBe(raizNomenclatura('CP-ABR-2-2026-MDP-3'));
  });

  it('procesos distintos de la misma entidad no la comparten', () => {
    expect(raizNomenclatura('CP-ABR-2-2026-MDP-1')).not.toBe(raizNomenclatura('CP-ABR-3-2026-MDP-1'));
  });

  it('el número de convocatoria es el sufijo', () => {
    expect(numeroDeConvocatoria('CP CON-SM-5-2026-CS-GRP-1')).toBe(1);
    expect(numeroDeConvocatoria('CP-ABR-2-2026-MDP-3')).toBe(3);
    expect(numeroDeConvocatoria('001-2026-EPS-MPR/OXI')).toBeNull();
  });

  it('una nomenclatura sin sufijo es su propia raíz', () => {
    expect(raizNomenclatura('001-2026-EPS-MPR/OXI')).toBe('001-2026-EPS-MPR/OXI');
    expect(raizNomenclatura('SEDAPAL')).toBe('SEDAPAL');
  });

  it('la raíz y la siguiente son la misma regla vista al derecho y al revés', () => {
    const uno = 'CP CON-SM-5-2026-CS-GRP-1';
    const dos = nomenclaturaSiguiente(uno)!;
    expect(dos).toBe('CP CON-SM-5-2026-CS-GRP-2');
    expect(raizNomenclatura(dos)).toBe(raizNomenclatura(uno));
    expect(numeroDeConvocatoria(dos)).toBe(numeroDeConvocatoria(uno)! + 1);
  });

  it('tolera espacios al final, que el Excel trae a menudo', () => {
    expect(raizNomenclatura('CP-ABR-2-2026-MDP-2  ')).toBe('CP-ABR-2-2026-MDP');
    expect(numeroDeConvocatoria('CP-ABR-2-2026-MDP-2  ')).toBe(2);
  });
});
