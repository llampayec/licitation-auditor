import { describe, expect, it } from 'vitest';
import { acomodar, bloqueDe, sitioValido, type Renglon } from '@/core/postulaciones/orden';

/** Dos títulos con dos tareas cada uno, y una tarea suelta al final. */
const base = (): Renglon[] => [
  { id: 1, padreId: null, esTitulo: true },
  { id: 11, padreId: 1, esTitulo: false },
  { id: 12, padreId: 1, esTitulo: false },
  { id: 2, padreId: null, esTitulo: true },
  { id: 21, padreId: 2, esTitulo: false },
  { id: 22, padreId: 2, esTitulo: false },
  { id: 3, padreId: null, esTitulo: false },
];

const dibujo = (l: Renglon[]) => l.map((x) => `${x.padreId ? '  ' : ''}${x.id}`).join(' ');

describe('el bloque que viaja', () => {
  it('un título se lleva sus tareas', () => {
    expect(bloqueDe(base(), 0)).toBe(3);
  });

  it('una tarea viaja sola', () => {
    expect(bloqueDe(base(), 1)).toBe(1);
  });

  it('un título sin tareas viaja solo', () => {
    expect(bloqueDe([{ id: 9, padreId: null, esTitulo: true }], 0)).toBe(1);
  });
});

describe('dónde se puede soltar', () => {
  it('una tarea cae en cualquier renglón', () => {
    expect(sitioValido(base(), 4, false)).toBe(4);
  });

  it('un título se pega al límite de grupo más cercano', () => {
    expect(sitioValido(base(), 4, true)).toBe(3);
    expect(sitioValido(base(), 2, true)).toBe(3);
    expect(sitioValido(base(), 1, true)).toBe(0);
  });

  it('un título puede ir al final de todo', () => {
    expect(sitioValido(base(), 7, true)).toBe(7);
  });
});

describe('soltar una tarea', () => {
  it('la cuelga del título que le quedó encima', () => {
    const r = acomodar(base(), 11, 5);
    expect(dibujo(r)).toBe('1   12 2   21   11   22 3');
    expect(r.find((x) => x.id === 11)!.padreId).toBe(2);
  });

  it('soltarla justo debajo de un título la mete en ese grupo', () => {
    expect(acomodar(base(), 3, 4).find((x) => x.id === 3)!.padreId).toBe(2);
  });

  it('soltarla arriba de todo la deja suelta', () => {
    const r = acomodar(base(), 22, 0);
    expect(r[0]!.id).toBe(22);
    expect(r[0]!.padreId).toBeNull();
  });

  it('soltarla debajo de una tarea suelta la deja suelta', () => {
    expect(acomodar(base(), 11, 7).find((x) => x.id === 11)!.padreId).toBeNull();
  });

  it('soltarla donde ya estaba no cambia nada', () => {
    expect(dibujo(acomodar(base(), 11, 1))).toBe(dibujo(base()));
    expect(dibujo(acomodar(base(), 11, 2))).toBe(dibujo(base()));
  });
});

describe('soltar un título', () => {
  it('se lleva sus tareas', () => {
    expect(dibujo(acomodar(base(), 1, 6))).toBe('2   21   22 1   11   12 3');
  });

  it('no parte el grupo de al lado: el corte se corrige solo', () => {
    expect(dibujo(acomodar(base(), 1, 5))).toBe('2   21   22 1   11   12 3');
  });

  it('las tareas que se lleva siguen colgando de él', () => {
    const r = acomodar(base(), 1, 6);
    expect(r.filter((x) => x.padreId === 1).map((x) => x.id)).toEqual([11, 12]);
  });

  it('un título soltado al principio queda en el primer nivel', () => {
    const r = acomodar(base(), 2, 0);
    expect(r[0]!.id).toBe(2);
    expect(r[0]!.padreId).toBeNull();
    expect(dibujo(r)).toBe('2   21   22 1   11   12 3');
  });
});

describe('lo que no existe', () => {
  it('un id que no está en la lista la deja igual', () => {
    expect(dibujo(acomodar(base(), 99, 2))).toBe(dibujo(base()));
  });
});
