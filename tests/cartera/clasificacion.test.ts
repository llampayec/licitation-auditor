import { describe, expect, it } from 'vitest';
import { GRACIA_DIAS, diasVencida } from '@/core/cartera/clasificacion';

const HOY = '2026-11-20';

describe('la ventana de gracia', () => {
  it('se mide en días corridos', () => {
    expect(diasVencida('2026-11-18', HOY)).toBe(2);
    expect(diasVencida('2026-11-14', HOY)).toBe(6);
  });

  it('una fecha por delante no está vencida', () => {
    expect(diasVencida('2026-12-01', HOY)).toBeNull();
  });

  it('pasada la gracia, deja de contar', () => {
    expect(diasVencida('2026-11-13', HOY)).toBe(GRACIA_DIAS);
    expect(diasVencida('2026-11-12', HOY)).toBeNull();
  });

  it('un fin de semana en medio no la alarga: son corridos, no hábiles', () => {
    // Del viernes 13 al viernes 20 hay 7 corridos y 5 hábiles. Manda el corrido.
    expect(diasVencida('2026-11-13', HOY)).toBe(7);
  });

  it('sin fecha no hay nada que medir', () => {
    expect(diasVencida(null, HOY)).toBeNull();
  });
});

import { filtrarCartera, type FilaCartera } from '@/core/cartera/vista';

describe('el orden de la cartera es el que se elige', () => {
  const f = (id: string, presentacion: string | null, valorReferencial: number | null) => ({ id, presentacion, valorReferencial }) as unknown as FilaCartera;
  const filas = [f('a', '2026-12-10', 5_000_000), f('b', '2026-12-01', 39_000_000), f('c', null, 80_000_000), f('d', '2026-12-05', null)];

  it('por monto: de mayor a menor, sin monto al final', () => {
    expect(filtrarCartera(filas, { orden: 'monto' }).map((x) => x.id)).toEqual(['c', 'b', 'a', 'd']);
  });

  it('por fecha: la presentación más cercana primero, sin fecha al final', () => {
    expect(filtrarCartera(filas, { orden: 'fecha' }).map((x) => x.id)).toEqual(['b', 'd', 'a', 'c']);
  });
});
