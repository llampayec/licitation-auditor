import { describe, expect, it } from 'vitest';
import { cumpleAnios, listoParaPresentar, ordenar, type FilaPersonal } from '@/components/repositorio/TablaPersonal';

const base: Omit<FilaPersonal, 'id' | 'nombres' | 'anios' | 'bloquean' | 'reparos' | 'cargo'> = {
  profesion: 'Ingeniero',
  colegiatura: 'CIP 1',
  sectores: 'CARRETERA',
  titulo: null,
  certificados: 0,
};

const gente: FilaPersonal[] = [
  { ...base, id: 'A', nombres: 'Ana', cargo: 'Topografía', anios: 9, bloquean: 0, reparos: 1 },
  { ...base, id: 'B', nombres: 'Beto', cargo: 'Calidad', anios: 2, bloquean: 3, reparos: 5 },
  { ...base, id: 'C', nombres: 'Caro', cargo: 'Ambiental', anios: null, bloquean: 1, reparos: 9 },
  { ...base, id: 'D', nombres: 'Aldo', cargo: 'Calidad', anios: 9, bloquean: 0, reparos: 1 },
];

const ids = (f: FilaPersonal[]) => f.map((x) => x.id).join('');

describe('orden de la tabla de personal', () => {
  it('por defecto manda quien tiene riesgo de descalificación', () => {
    expect(ids(ordenar(gente, 'reparos'))).toBe('BCDA');
  });

  it('a igualdad de bloqueos decide el total de reparos, y después el nombre', () => {
    const empate: FilaPersonal[] = [
      { ...base, id: 'X', nombres: 'Zoe', cargo: 'Calidad', anios: 1, bloquean: 2, reparos: 2 },
      { ...base, id: 'Y', nombres: 'Ada', cargo: 'Calidad', anios: 1, bloquean: 2, reparos: 2 },
      { ...base, id: 'Z', nombres: 'Bea', cargo: 'Calidad', anios: 1, bloquean: 2, reparos: 7 },
    ];
    expect(ids(ordenar(empate, 'reparos'))).toBe('ZYX');
  });

  it('por años, de más a menos, y quien no tiene fechas va al final', () => {
    expect(ids(ordenar(gente, 'anios'))).toBe('DABC');
  });

  it('por nombre, alfabético', () => {
    expect(ids(ordenar(gente, 'nombre'))).toBe('DABC');
  });

  it('ordena como el español: la eñe va después de la ene, dentro de la palabra y como letra propia', () => {
    const acentos: FilaPersonal[] = [
      { ...base, id: 'A', nombres: 'Ñanda', cargo: 'Calidad', anios: 1, bloquean: 0, reparos: 0 },
      { ...base, id: 'B', nombres: 'Nuñez', cargo: 'Calidad', anios: 1, bloquean: 0, reparos: 0 },
      { ...base, id: 'C', nombres: 'Navarro', cargo: 'Calidad', anios: 1, bloquean: 0, reparos: 0 },
      { ...base, id: 'D', nombres: 'Nunez', cargo: 'Calidad', anios: 1, bloquean: 0, reparos: 0 },
    ];
    expect(ids(ordenar(acentos, 'nombre'))).toBe('CDBA');
  });

  it('por cargo agrupa sin perder el orden interno por nombre', () => {
    expect(ids(ordenar(gente, 'cargo'))).toBe('CDBA');
  });

  it('no altera la lista que recibe', () => {
    const copia = [...gente];
    ordenar(gente, 'anios');
    expect(ids(gente)).toBe(ids(copia));
  });
});

describe('filtros del personal', () => {
  it('cumple el mínimo de años con la cifra que muestra la tabla, redondeada a un decimal', () => {
    expect(cumpleAnios(2.96, 3)).toBe(true);
    expect(cumpleAnios(2.94, 3)).toBe(false);
    expect(cumpleAnios(5, 5)).toBe(true);
  });

  it('quien no tiene fechas no cumple ningún mínimo', () => {
    expect(cumpleAnios(null, 2)).toBe(false);
  });

  it('listo para presentar es sin riesgo de descalificación y con el título cargado', () => {
    const titulo = { fuente: 'FTE-1', desde: 3, hasta: 3 };
    expect(listoParaPresentar({ bloquean: 0, titulo })).toBe(true);
    expect(listoParaPresentar({ bloquean: 1, titulo })).toBe(false);
    expect(listoParaPresentar({ bloquean: 0, titulo: null })).toBe(false);
  });
});
