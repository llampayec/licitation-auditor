import { describe, expect, it } from 'vitest';
import { abrirBase } from '@/lib/db';
import { DIAS_DE_BARRIDO } from '@/core/postulaciones/engine/busqueda';
import {
  clasificar,
  departamentoEnObjeto,
  DIAS_POR_CONFIRMAR,
  esNacional,
  lugarDeLaObra,
  rolDe,
  sectorDe,
  vigenciaDe,
  type Entrada,
} from '@/core/postulaciones/engine/clasificacion';

const HOY = '2026-12-05';
const entrada = (x: Partial<Entrada>): Entrada => ({
  departamento: null, entidad: null, objeto: null, categoria: null, monto: null,
  senal: null, publicada_en: null, presentacion: null, ...x,
});

describe('el tramo, con el lugar de la obra y no el domicilio de quien convoca', () => {
  it('un gobierno regional se clasifica por el departamento de su registro', () => {
    expect(clasificar(entrada({ departamento: 'JUNIN', entidad: 'GOBIERNO REGIONAL DE JUNIN', monto: 3_890_469 }), HOY).tramo).toBe('PRINCIPAL');
    expect(clasificar(entrada({ departamento: 'PUNO', entidad: 'GOBIERNO REGIONAL DE PUNO', monto: 900_000 }), HOY).tramo).toBe('COMPLEMENTARIO');
    expect(clasificar(entrada({ departamento: 'CUSCO', entidad: 'MUNICIPALIDAD DE SICUANI', monto: 200_000 }), HOY).tramo).toBe('FUERA_DE_SEGUIMIENTO');
  });

  it('una municipalidad de Lima entra con cualquier monto', () => {
    const c = clasificar(entrada({ departamento: 'LIMA', entidad: 'MUNICIPALIDAD DISTRITAL DE SAN JUAN DE LURIGANCHO', monto: 50_000 }), HOY);
    expect(c.tramo).toBe('PRINCIPAL');
    expect(c.razones.tramo).toMatch(/cualquier monto/);
  });

  it('el departamento llega a veces con tildes o en minúsculas, y sigue siendo el mismo', () => {
    expect(clasificar(entrada({ departamento: 'Lima', monto: 50_000 }), HOY).tramo).toBe('PRINCIPAL');
    expect(clasificar(entrada({ departamento: 'Junín', monto: 500_000 }), HOY).tramo).toBe('COMPLEMENTARIO');
  });

  it('un programa nacional con sede en Lima que contrata en Ucayali no es una convocatoria limeña', () => {
    // CP-ABR-13-2026-PNSR-1, tal como viene del OECE: truncado y con «\n» escrito como texto.
    const c = clasificar(entrada({
      departamento: 'LIMA',
      entidad: 'PROGRAMA NACIONAL DE SANEAMIENTO RURAL',
      objeto: 'CONTRATACIÓN DE CONSULTORÍA DE OBRA PARA LA \\nELABORACIÓN DEL EXPEDIENTE TÉCNICO DE SALDO DE \\nOBRA DEL PROYECTO: ¿MEJORAMIENTO Y AMPLIACION \\nDEL SERVICIO DE AGUA POTABLE Y SANEAMIENTO EN EL \\nCENTRO POBLADO SANTA ROSA DE MASISEA, DISTRITO \\nDE MASISEA, PROVINCIA DE CORONEL PORTILLO, \\nUCAYALI¿ CON CODIG',
      monto: 255_535,
    }), HOY);
    expect(c.lugar).toEqual({ departamento: 'UCAYALI', origen: 'OBJETO', nacional: true });
    expect(c.tramo).toBe('COMPLEMENTARIO');
    expect(c.razones.tramo).toMatch(/obra en UCAYALI, según el objeto/);
  });

  it('si el objeto de un programa nacional no dice dónde es la obra, se dice que no se sabe', () => {
    // CP-ABR-15-2026-PNSR-1: comunidad campesina Vilachave, sin departamento en el texto publicado.
    const c = clasificar(entrada({
      departamento: 'LIMA',
      entidad: 'PROGRAMA NACIONAL DE SANEAMIENTO RURAL',
      objeto: 'CONSULTORÍA DE OBRA PARA LA ELABORACIÓN DEL EXPEDIENTE TÉCNICO DEL SALDO DE OBRA DEL PROYECTO: ¿INSTALACIÓN DEL SERVICIO DE AGUA POTABLE Y DISPOSICIÓN SANITARIA DE EXCRETAS EN LOS SECTORES SIQUICAUSILLUMA, KAMANI Y CENTRAL VILLACHAVE II DE LA COMUNIDAD CAMPESINA VILACHAVE, CUI N.° 2189448',
      monto: 203_209.4,
    }), HOY);
    expect(c.lugar.origen).toBe('DESCONOCIDO');
    expect(c.tramo).toBe('SIN_UBICACION');
    expect(c.razones.tramo).toMatch(/Entidad nacional con sede en Lima/);
  });

  it('la obra grande de un ministerio es principal aunque el objeto no diga dónde', () => {
    const c = clasificar(entrada({ departamento: 'LIMA', entidad: 'MINISTERIO DE TRANSPORTES Y COMUNICACIONES', objeto: 'ESTUDIO DE PREINVERSION DEL FERROCARRIL', monto: 34_451_701.73 }), HOY);
    expect(c.tramo).toBe('PRINCIPAL');
  });

  it('un ministerio que contrata en Lima sigue siendo limeño', () => {
    // CP-ABR-20-2026-VIVIENDA-OGA-UE-1, con el monto bajado para que el piso importe.
    const c = clasificar(entrada({
      departamento: 'LIMA',
      entidad: 'MINISTERIO DE VIVIENDA, CONSTRUCCIÓN Y SANEAMIENTO - Administración General',
      objeto: 'SEDE DEL MINISTERIO DE VIVIENDA, CONSTRUCCIÓN Y SANEAMIENTO SAN ISIDRO DEL DISTRITO DE SAN ISIDRO ¿ PROVINCIA DE LIMA - DEPARTAMENTO DE LIMA',
      monto: 300_000,
    }), HOY);
    expect(c.lugar).toEqual({ departamento: 'LIMA', origen: 'OBJETO', nacional: true });
    expect(c.tramo).toBe('PRINCIPAL');
  });

  it('una entidad nacional desconcentrada trae su propio departamento y se respeta', () => {
    const l = lugarDeLaObra('CUSCO', 'PROVIAS NACIONAL - UNIDAD ZONAL CUSCO', 'MANTENIMIENTO DE LA CARRETERA EN PUNO');
    expect(l).toEqual({ departamento: 'CUSCO', origen: 'REGISTRO', nacional: true });
  });

  it('sin monto publicado no se adivina que sea chica', () => {
    const c = clasificar(entrada({ departamento: 'ANCASH', monto: null }), HOY);
    expect(c.tramo).toBe('SIN_MONTO');
    expect(c.razones.tramo).toMatch(/no publica el monto/);
    expect(clasificar(entrada({ departamento: 'ANCASH', monto: 0 }), HOY).tramo).toBe('SIN_MONTO');
  });
});

describe('el departamento que nombra el objeto', () => {
  it('prefiere la fórmula «departamento de…»', () => {
    expect(departamentoEnObjeto('DISTRITO DE SORITOR ¿ PROVINCIA DE MOYOBAMBA ¿ DEPARTAMENTO DE SAN MARTÍN¿ CON CUI 2540065')).toBe('SAN MARTIN');
    expect(departamentoEnObjeto('REDES ELÉCTRICAS EN LAS PROVINCIAS DE CHANCHAMAYO, SATIPO, CHUPACA Y CONCEPCIÓN DE LA REGIÓN JUNÍN')).toBe('JUNIN');
  });

  it('con dos departamentos no elige ninguno', () => {
    expect(departamentoEnObjeto('PARINACOCHAS, DEL DEPARTAMENTO DE AYACUCHO Y DE LA PROVINCIA DE ANGARAES DEL DEPARTAMENTO DE HUANCAVELICA')).toBeNull();
    expect(departamentoEnObjeto('PROYECTOS UBICADOS EN LOS DEPARTAMENTOS DE LORETO, SAN MARTÍN, UCAYALI, CUSCO Y PUNO')).toBeNull();
  });

  it('San Martín de Porres es Lima, no San Martín', () => {
    expect(departamentoEnObjeto('MEJORAMIENTO DE PISTAS EN EL DISTRITO DE SAN MARTIN DE PORRES, PROVINCIA DE LIMA')).toBe('LIMA');
  });

  it('sólo palabras enteras: «clima» no es Lima ni «Picasso» es Ica', () => {
    expect(departamentoEnObjeto('ESTACIONES DE MONITOREO DEL CLIMA EN LA COSTA')).toBeNull();
    expect(departamentoEnObjeto('MEJORAMIENTO DE LA AVENIDA PICASSO')).toBeNull();
  });

  it('el «\\n» escrito como texto no se pega a la palabra siguiente', () => {
    expect(departamentoEnObjeto('PROVINCIA DE CORONEL PORTILLO, \\nUCAYALI')).toBe('UCAYALI');
  });
});

describe('quién es una entidad nacional', () => {
  it('las de sede en Lima que contratan en todo el país (agregadas el 6/12)', () => {
    for (const e of ['PROGRAMA SUBSECTORIAL DE IRRIGACIONES - PSI', 'SERVICIO NACIONAL FORESTAL Y DE FAUNA SILVESTRE', 'INSTITUTO NACIONAL DE INNOVACION AGRARIA - INIA',
      'BANCO DE LA NACION', 'EMPRESA DE ELECTRICIDAD DEL PERÚ S.A. - ELECTROPERU', 'AGENCIA DE COMPRAS DE LAS FUERZAS ARMADAS',
      'SUPERINTENDENCIA NACIONAL DE ADUANAS Y DE ADMINISTRACION TRIBUTARIA - SUNAT', 'ORGANISMO SUPERVISOR DE LA INVERSION EN ENERGIA Y MINERIA'])
      expect(esNacional(e)).toBe(true);
  });

  it('las que trabajan en Lima no lo son', () => {
    for (const e of ['SERVICIO DE AGUA POTABLE Y ALCANTARILLADO DE LIMA - SEDAPAL', 'FONDO METROPOLITANO DE INVERSIONES', 'SUPERINTENDENCIA DE BANCA, SEGUROS Y AFP',
      'FONDO NACIONAL DE FINANCIAMIENTO DE LA ACTIVIDAD EMPRESARIAL - FONAFE', 'AUTORIDAD DE TRANSPORTE URBANO PARA LIMA Y CALLAO', 'UNIVERSIDAD NACIONAL DE CAÑETE'])
      expect(esNacional(e)).toBe(false);
  });

  it('una agencia del Banco de la Nación en Cusco no es una convocatoria limeña (caso del 6/12)', () => {
    const l = lugarDeLaObra('LIMA', 'BANCO DE LA NACION', 'REMODELACIÓN Y MEJORAMIENTO DE LA AGENCIA 1 CUSCO, CUSCO');
    expect(l).toMatchObject({ departamento: 'CUSCO', origen: 'OBJETO', nacional: true });
  });

  it('ministerios y programas nacionales', () => {
    expect(esNacional('MINISTERIO DE ECONOMIA Y FINANZAS')).toBe(true);
    expect(esNacional('UNIDAD EJECUTORA 125 PROGRAMA NACIONAL DE INVERSIONES EN SALUD')).toBe(true);
    expect(esNacional('MTC-PROYECTO ESPECIAL DE INFRAESTRUCTURA DE TRANSPORTE DESCENTRALIZADO - PROVIAS DESCENTRALIZADO')).toBe(true);
  });

  it('un gobierno regional o una empresa de agua no lo son', () => {
    expect(esNacional('GOBIERNO REGIONAL DE LIMA')).toBe(false);
    expect(esNacional('SEDAPAL')).toBe(false);
    expect(esNacional(null)).toBe(false);
  });
});

describe('la vigencia', () => {
  it('una señal publicada de cierre es un hecho y gana a todo', () => {
    const v = vigenciaDe({ senal: 'BUENA_PRO', publicada_en: '2026-11-30', presentacion: '2026-12-20' }, HOY);
    expect(v.vigencia).toBe('CERRADA');
    expect(v.razon).toMatch(/buena pro/);
  });

  it('la presentación de la ficha manda sobre la edad de la convocatoria', () => {
    // El caso que el prompt pide rescatar: convocatoria vieja con oferta futura.
    expect(vigenciaDe({ senal: null, publicada_en: '2026-08-01', presentacion: '2026-12-11' }, HOY).vigencia).toBe('VIGENTE_PROBABLE');
    expect(vigenciaDe({ senal: null, publicada_en: '2026-11-20', presentacion: '2026-12-04 23:59' }, HOY).vigencia).toBe('CERRADA');
    expect(vigenciaDe({ senal: null, publicada_en: '2026-11-20', presentacion: '2026-12-05 23:59' }, HOY).vigencia).toBe('VIGENTE_PROBABLE');
  });

  it('sin señal ni presentación, pasa a «Por confirmar» después de 90 días', () => {
    expect(DIAS_POR_CONFIRMAR).toBe(90);
    // 2026-09-06 a 2026-12-05 son 90 días: todavía vigente probable.
    expect(vigenciaDe({ senal: null, publicada_en: '2026-09-06', presentacion: null }, HOY).vigencia).toBe('VIGENTE_PROBABLE');
    const v = vigenciaDe({ senal: null, publicada_en: '2026-09-05', presentacion: null }, HOY);
    expect(v.vigencia).toBe('POR_CONFIRMAR');
    expect(v.razon).toMatch(/hace 91 días/);
  });

  it('la edad nunca da «Cerrada»: que no haya señal no prueba que siga abierta, ni que cerró', () => {
    expect(vigenciaDe({ senal: null, publicada_en: '2025-01-01', presentacion: null }, HOY).vigencia).toBe('POR_CONFIRMAR');
  });

  it('sin fecha de convocatoria no se supone nada', () => {
    expect(vigenciaDe({ senal: null, publicada_en: null, presentacion: null }, HOY).vigencia).toBe('POR_CONFIRMAR');
  });
});

describe('el rol: supervisar o construir, que es de lo que vive GBO', () => {
  it('diseño y construcción es obra aunque nombre el expediente técnico (casos del 6/12)', () => {
    expect(rolDe('CONTRATACIÓN PARA LA ELABORACIÓN DEL EXPEDIENTE TÉCNICO Y EJECUCIÓN DE LA OBRA: MEJORAMIENTO Y AMPLIACION DEL SERVICIO', 'works')).toBe('EJECUCION');
    expect(rolDe('EJECUCION DE OBRA : ELABORACION DE EXPEDIENTE TECNICO Y EJECUCION DE OBRA (SALDO DE OBRA)', 'works')).toBe('EJECUCION');
    expect(rolDe('EJECUCION DEL PROYECTO Y ELABORACION DE EXPEDIENTE TECNICO; DEL PROYECTO RENOVACION DE AULA', 'works')).toBe('EJECUCION');
    expect(rolDe('ELABORACIÓN DEL EXPEDIENTE TÉCNICO DE SALDO DE OBRA Y LA EJECUCIÓN DE LA OBRA BAJO EL SISTEMA DE DISEÑO Y CONSTRUCCIÓN', 'works')).toBe('EJECUCION');
  });

  it('el expediente para ejecutar después y la supervisión de un diseño y construcción siguen siendo consultoría', () => {
    expect(rolDe('ELABORACIÓN DEL EXPEDIENTE TÉCNICO A NIVEL DE EJECUCIÓN DEL PROYECTO: MEJORAMIENTO DEL SERVICIO', 'services')).toBe('CONSULTORIA');
    expect(rolDe('CONSULTORIA DE OBRA PARA LA ELABORACION DEL EXPEDIENTE TECNICO PARA LA EJECUCION DE LA OBRA', 'services')).toBe('CONSULTORIA');
    expect(rolDe('SUPERVISION DE LA ELABORACION DEL EXPEDIENTE TECNICO Y EJECUCION DE OBRA', 'services')).toBe('CONSULTORIA');
    expect(rolDe('SISTEMA DE ENTREGA DE DISEÑO Y CONSTRUCCIÓN: "SUPERVIÓN DE LA REMODELACIÓN DE LA AGENCIA 1 CUSCO"', 'services')).toBe('CONSULTORIA');
  });

  it('distingue por el objeto antes que por la categoría', () => {
    expect(rolDe('SUPERVISION DE LA OBRA MEJORAMIENTO DE CARRETERA', 'services')).toBe('CONSULTORIA');
    expect(rolDe('MEJORAMIENTO DE LA CARRETERA EMP PE-3S', 'works')).toBe('EJECUCION');
    // Una supervisión mal categorizada en la fuente sigue siendo consultoría por su objeto.
    expect(rolDe('CONSULTORIA DE OBRA PARA LA SUPERVISION', 'works')).toBe('CONSULTORIA');
    expect(rolDe('ADQUISICION DE MOBILIARIO', 'goods')).toBe('OTRO');
  });
});

describe('el sector', () => {
  it('«disposición sanitaria» es saneamiento, no salud (6/12)', () => {
    expect(sectorDe('MEJORAMIENTO Y AMPLIACION DEL SERVICIO DE AGUA POTABLE Y DISPOSICIÓN SANITARIA DE EXCRETAS')).toBe('AGUA, SANEAMIENTO Y RIEGO');
    expect(sectorDe('MEJORAMIENTO DE LOS SERVICIOS DE SALUD DEL CENTRO DE SALUD DE ACORA')).toBe('HOSPITALES Y SALUD');
  });

  it('se ubica por el objeto, con los nombres del criterio', () => {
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
  // clasificar(). Esta prueba existe porque un piso de un millón en los abreviados nos costaba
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
