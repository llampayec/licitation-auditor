import { describe, it, expect } from 'vitest';
import { describirReinicio } from '@/core/cartera/engine/reinicio';

describe('describirReinicio', () => {
  it('reconoce que las bases ya se integraron', () => {
    const r = describirReinicio('Integración de las Bases', '06/11/2026 12:31');
    expect(r?.basesIntegradas).toBe(true);
    expect(r?.texto).toBe('Bases integradas: el proceso se reinició desde «Integración de las Bases» (versión publicada el 06/11/2026 12:31)');
  });
  it('acepta la etapa sin tildes ni artículo y con espacios de más', () => {
    expect(describirReinicio('  integracion de bases ')?.basesIntegradas).toBe(true);
  });
  it('anota otros reinicios sin decir que las bases se integraron', () => {
    const r = describirReinicio('Admisión de propuesta técnica');
    expect(r?.basesIntegradas).toBe(false);
    expect(r?.texto).toBe('Proceso reiniciado desde «Admisión de propuesta técnica»');
  });
  it('sin dato de reinicio no devuelve nada', () => {
    expect(describirReinicio('')).toBeNull();
    expect(describirReinicio(null)).toBeNull();
  });
});
