import { describe, expect, it } from 'vitest';
import { juzgar, sectorDe, rolDe, esLima } from '@/core/postulaciones/engine/criterio';

const e = (x: Partial<Parameters<typeof juzgar>[0]>) => ({ objeto: null, entidad: null, categoria: null, valor: null, ...x });

describe('el criterio de GBO', () => {
  it('fuera de Lima, por encima de 900 mil, va al radar principal', () => {
    expect(juzgar(e({ entidad: 'GOBIERNO REGIONAL DE JUNIN', valor: 3_890_469 })).radar).toBe('PRINCIPAL');
  });

  it('900 mil exactos no alcanzan: el criterio dice estrictamente mayor', () => {
    expect(juzgar(e({ entidad: 'GOBIERNO REGIONAL DE PUNO', valor: 900_000 })).radar).toBe('COMPLEMENTARIO');
  });

  it('entre 200 y 900 mil fuera de Lima es complementario, y hasta 200 mil queda fuera', () => {
    expect(juzgar(e({ entidad: 'MUNICIPALIDAD DE SICUANI', valor: 500_000 })).radar).toBe('COMPLEMENTARIO');
    expect(juzgar(e({ entidad: 'MUNICIPALIDAD DE SICUANI', valor: 200_000 })).radar).toBe('FUERA');
  });

  it('en Lima entra con cualquier monto', () => {
    expect(juzgar(e({ entidad: 'MUNICIPALIDAD DISTRITAL DE SAN JUAN DE LURIGANCHO - LIMA', valor: 50_000 })).radar).toBe('PRINCIPAL');
    expect(juzgar(e({ entidad: 'SEDAPAL', valor: 120_000 })).radar).toBe('PRINCIPAL');
  });

  it('un ministerio con sede en Lima que contrata en provincia no es una convocatoria limeña', () => {
    // El umbral es sobre dónde está la obra, no dónde tiene su domicilio quien convoca. Si no,
    // todo lo que publica el Estado central entraría al radar principal con cualquier monto.
    const j = juzgar(e({ entidad: 'MTC-PROVIAS DESCENTRALIZADO', valor: 150_000 }));
    expect(j.lima).toBe(false);
    expect(j.radar).toBe('FUERA');
  });

  it('sin monto publicado no entra a un radar comercial, y lo dice', () => {
    const j = juzgar(e({ entidad: 'GOBIERNO REGIONAL DE ANCASH', valor: null }));
    expect(j.radar).toBe('SIN_MONTO');
    expect(j.razon).toMatch(/no publica el monto/);
  });

  it('un monto en cero tampoco se toma como monto', () => {
    expect(juzgar(e({ entidad: 'GOBIERNO REGIONAL DE ANCASH', valor: 0 })).radar).toBe('SIN_MONTO');
  });

  it('distingue supervisar de construir, que es de lo que vive GBO', () => {
    expect(rolDe(e({ objeto: 'SUPERVISION DE LA OBRA MEJORAMIENTO DE CARRETERA', categoria: 'services' }))).toBe('CONSULTORIA');
    expect(rolDe(e({ objeto: 'MEJORAMIENTO DE LA CARRETERA EMP PE-3S', categoria: 'works' }))).toBe('EJECUCION');
    // Una supervisión mal categorizada en la fuente sigue siendo consultoría por su objeto.
    expect(rolDe(e({ objeto: 'CONSULTORIA DE OBRA PARA LA SUPERVISION', categoria: 'works' }))).toBe('CONSULTORIA');
  });

  it('ubica el sector por el objeto, con los nombres del criterio', () => {
    expect(sectorDe('MEJORAMIENTO DEL SERVICIO DE TRANSITABILIDAD VIAL')).toBe('CARRETERAS Y TRANSPORTE');
    expect(sectorDe('MEJORAMIENTO DE LOS SERVICIOS DE SALUD DEL HOSPITAL')).toBe('HOSPITALES Y SALUD');
    expect(sectorDe('PERFORACION DIAMANTINA Y MECANICA DE SUELOS')).toBe('SERVICIOS DE SUELOS Y AFINES');
    expect(sectorDe('ADQUISICION DE MOBILIARIO')).toBeNull();
  });

  it('cuando el objeto no dice el sector, lo dice quien convoca', () => {
    const objeto = 'SUPERVISION DE LA ELABORACION DEL EXPEDIENTE TECNICO Y EJECUCION DE OBRA';
    expect(sectorDe(objeto)).toBeNull();
    expect(sectorDe(objeto, 'ELECTRONORTE S.A.')).toBe('ENERGIA Y OTRAS INFRAESTRUCTURAS');
    expect(sectorDe(objeto, 'GOBIERNO REGIONAL DE CAJAMARCA-TRANSPORTES')).toBe('CARRETERAS Y TRANSPORTE');
    // El objeto manda sobre la entidad: una carretera que licita una municipalidad es vial.
    expect(sectorDe('MEJORAMIENTO DE CARRETERA', 'ELECTRONORTE S.A.')).toBe('CARRETERAS Y TRANSPORTE');
  });

  it('marca que lo de Lima es una inferencia del nombre de la entidad', () => {
    expect(esLima('MUNICIPALIDAD PROVINCIAL DE LIMA').inferida).toBe(true);
  });
});
