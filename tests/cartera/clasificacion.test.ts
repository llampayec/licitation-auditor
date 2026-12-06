import { describe, expect, it } from 'vitest';
import { GRACIA_DIAS, clasificar, diasVencida, type Hechos } from '@/core/cartera/clasificacion';

const HOY = '2026-11-20';

const h = (x: Partial<Hechos> = {}): Hechos => ({
  estado: 'EVALUANDO',
  activa: true,
  presentacion: null,
  buenaPro: null,
  cronogramaCambio: null,
  elevado: null,
  revisadaHoy: false,
  ...x,
});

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

describe('qué le pasa a una convocatoria, y qué va primero', () => {
  it('nada que mirar: ninguna condición se cumple', () => {
    expect(clasificar(h({ activa: false }), HOY)).toBeNull();
  });

  it('en preparación con la fecha pasada: falta decir si se presentó', () => {
    expect(clasificar(h({ estado: 'PREPARANDO', presentacion: '2026-11-18' }), HOY)).toBe('PRESENTO');
    // Elevada al OECE, el plazo no corre: no se pregunta si se presentó.
    expect(clasificar(h({ estado: 'PREPARANDO', presentacion: '2026-11-18', elevado: '2026-11-17' }), HOY)).toBe('ELEVADO');
  });

  it('vencida dentro de la gracia', () => {
    expect(clasificar(h({ estado: 'VENCIDA', presentacion: '2026-11-18' }), HOY)).toBe('VENCIO');
  });

  it('vencida fuera de la gracia ya no pide nada', () => {
    expect(clasificar(h({ estado: 'VENCIDA', presentacion: '2026-10-01' }), HOY)).toBeNull();
  });

  it('presentada con la buena pro pasada: falta el resultado', () => {
    expect(clasificar(h({ estado: 'PRESENTADA', buenaPro: '2026-07-03' }), HOY)).toBe('RESULTADO');
  });

  it('vencida le gana al cronograma movido: es la misma prioridad que usa el tablero', () => {
    expect(clasificar(h({ estado: 'VENCIDA', presentacion: '2026-11-18', cronogramaCambio: '2026-11-19' }), HOY)).toBe('VENCIO');
  });

  it('con la fecha por delante, el cronograma movido sí manda', () => {
    expect(clasificar(h({ presentacion: '2026-12-10', cronogramaCambio: '2026-11-19' }), HOY)).toBe('CRONOGRAMA');
  });

  it('elevada al OECE va después del cronograma', () => {
    expect(clasificar(h({ elevado: '2026-11-10', cronogramaCambio: '2026-11-19' }), HOY)).toBe('CRONOGRAMA');
    expect(clasificar(h({ elevado: '2026-11-10' }), HOY)).toBe('ELEVADO');
  });

  it('revisar la ficha es lo último: cualquier otra cosa pesa más', () => {
    expect(clasificar(h({ presentacion: '2026-12-10' }), HOY)).toBe('REVISAR');
    expect(clasificar(h({ presentacion: '2026-12-10', elevado: '2026-11-10' }), HOY)).toBe('ELEVADO');
  });

  it('revisada hoy, nada que mirar', () => {
    expect(clasificar(h({ presentacion: '2026-12-10', revisadaHoy: true }), HOY)).toBeNull();
  });

  it('una convocatoria cerrada no pide que se revise su ficha', () => {
    expect(clasificar(h({ activa: false, presentacion: '2026-12-10' }), HOY)).toBeNull();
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
