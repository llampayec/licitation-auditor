import { describe, expect, it } from 'vitest';
import { abrirBase } from '@/lib/db';
import { DIAS_DE_BARRIDO } from '@/core/postulaciones/engine/busqueda';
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

  // Vocabulario medido el 2026-12-03 sobre las 440 detectadas: 111 objetos no activaban
  // ninguna palabra. Cada caso de abajo es una redacción real que se perdía.
  it('las obras viales urbanas son carreteras, aunque no digan carretera', () => {
    expect(sectorDe('CREACION DEL SERVICIO DE MOVILIDAD URBANA EN SECTOR 24')).toBe('CARRETERAS Y TRANSPORTE');
    expect(sectorDe('MOVILIDAD URBANA EN VIAS LOCALES DEL A.H. PUEBLO LIBRE')).toBe('CARRETERAS Y TRANSPORTE');
    expect(sectorDe('MEJORAMIENTO DE LAS CALLES EN EL AA.HH. 3 DE SETIEMBRE')).toBe('CARRETERAS Y TRANSPORTE');
    expect(sectorDe('AMPLIACION DEL SERVICIO DE MOVILIDAD URBANA EN AV. AVIACION')).toBe('CARRETERAS Y TRANSPORTE');
  });

  it('una institución educativa se nombra I.E. y así hay que reconocerla', () => {
    expect(sectorDe('CREACION DE LA I.E.I. DIVINO NINO')).toBe('COLEGIOS Y EDUCACION');
    expect(sectorDe('SALDO DE OBRA REHABILITACION DE LA I.E 14136 - PELINGARA')).toBe('COLEGIOS Y EDUCACION');
  });

  it('las bases escriben «sub estación» separado, y eso sigue siendo energía', () => {
    expect(sectorDe('CONSTRUCCION DE SUB ESTACIONES ELECTRICAS Y RED SECUNDARIA')).toBe('ENERGIA Y OTRAS INFRAESTRUCTURAS');
    expect(sectorDe('MANTENIMIENTO DE EQUIPOS ELECTROMECANICOS')).toBe('ENERGIA Y OTRAS INFRAESTRUCTURAS');
  });

  it('el mantenimiento de equipos biomédicos es salud', () => {
    expect(sectorDe('SUPERVISION DEL MANTENIMIENTO DE EQUIPOS BIOMEDICOS')).toBe('HOSPITALES Y SALUD');
  });

  // Hay obras que de verdad no caen en ninguno de los seis sectores de GBO. Según el prompt
  // van a la sección 9, obras en general. Que queden sin sector es el resultado correcto.
  it('lo que no es ninguno de los seis sectores se queda sin sector', () => {
    expect(sectorDe('CREACION DEL COMPLEJO DEPORTIVO MUNICIPAL')).toBeNull();
    expect(sectorDe('MEJORAMIENTO DE LOS SERVICIOS DE COMERCIALIZACION EN EL MERCADO MUNICIPAL')).toBeNull();
  });
});

describe('los criterios de ingesta no filtran por monto', () => {
  // Un umbral aplicado al ingresar descarta el proceso y no deja rastro de él en ninguna
  // tabla. Los umbrales de GBO son una decisión de prioridad, no de ingesta, y viven en
  // juzgar(). Esta prueba existe porque un piso de un millón en los abreviados nos costaba
  // la banda complementaria entera y la regla de Lima.
  it('ningún criterio sembrado trae piso ni techo de monto', () => {
    const db = abrirBase(':memory:');
    const filas = db
      .prepare('SELECT nombre, valor_min, valor_max FROM criterios_busqueda WHERE activo = 1')
      .all() as { nombre: string; valor_min: number | null; valor_max: number | null }[];
    expect(filas.length).toBeGreaterThan(0);
    for (const f of filas) {
      expect(f.valor_min, `${f.nombre} tiene piso de monto`).toBeNull();
      expect(f.valor_max, `${f.nombre} tiene techo de monto`).toBeNull();
    }
  });
});

describe('el barrido alcanza los 90 días que pide el prompt', () => {
  // «BARRIDO DE CONVOCATORIAS ANTIGUAS CON OFERTA FUTURA: … Revisar como mínimo los últimos
  // 90 días.» Contar meses calendario no sirve: cuatro meses parados el 1 de mayo llegan al
  // 1 de febrero, que son 89 días. Por eso la ventana se deriva de los días, no de los meses.
  it('cubre noventa días', () => {
    expect(DIAS_DE_BARRIDO).toBeGreaterThanOrEqual(90);
  });
});
