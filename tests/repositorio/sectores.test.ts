import { describe, expect, it } from 'vitest';
import { escribirSectores, leerSectores, NOMBRE_SECTOR } from '@/core/cartera/clasificacion';

describe('los sectores de un profesional', () => {
  it('se leen de la lista separada por coma', () => {
    expect(leerSectores('CARRETERA,SANEAMIENTO')).toEqual(['CARRETERA', 'SANEAMIENTO']);
  });

  it('tolera espacios y minúsculas, que es como se escriben a mano', () => {
    expect(leerSectores(' carretera , Colegios ')).toEqual(['CARRETERA', 'COLEGIOS']);
  });

  it('descarta lo que no es un sector conocido', () => {
    expect(leerSectores('CARRETERA,INVENTADO')).toEqual(['CARRETERA']);
  });

  it('sin nada guardado no hay sectores', () => {
    expect(leerSectores(null)).toEqual([]);
    expect(leerSectores('')).toEqual([]);
  });

  it('al guardar se quitan repetidos y queda el orden de la lista', () => {
    expect(escribirSectores(['SANEAMIENTO', 'CARRETERA', 'CARRETERA'])).toBe('CARRETERA,SANEAMIENTO');
  });

  it('no elegir ninguno se guarda como vacío, no como cadena vacía', () => {
    expect(escribirSectores([])).toBeNull();
  });

  it('ida y vuelta: lo que se guarda es lo que se lee', () => {
    const elegidos = ['HOSPITALES', 'CARRETERA'];
    expect(leerSectores(escribirSectores(elegidos))).toEqual(['CARRETERA', 'HOSPITALES']);
  });

  it('los nombres que ve la persona salen de la misma lista que usa la cartera', () => {
    expect(NOMBRE_SECTOR.CARRETERA).toBe('Carreteras y transporte');
    expect(Object.keys(NOMBRE_SECTOR)).toContain('SANEAMIENTO');
  });
});
