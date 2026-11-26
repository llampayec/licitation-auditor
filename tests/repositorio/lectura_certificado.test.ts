import { describe, expect, it } from 'vitest';
import { fechaDe, leerCertificado } from '@/core/repositorio/lecturaCertificado';

const PROSA = `CONSTANCIA DE TRABAJO

El que suscribe, Gerente General del CONSORCIO SUPERVISOR CHOTA, deja constancia que el señor
HERNÁN RUPAY QUISPE, identificado con DNI 09876543, laboró en nuestra institución desempeñando
el cargo de Especialista en Suelos y Pavimentos, en la obra: "Rehabilitación y Mejoramiento de la
Carretera Chongoyape - Cochabamba - Cajamarca, Tramo Cochabamba - Chota", desde el 15 de marzo
de 2018 hasta el 30 de noviembre de 2019, a entera satisfacción.`;

const CAMPOS = `CERTIFICADO DE TRABAJO
Empresa: HOB CONSULTORES S.A.
Proyecto: Supervisión de la carretera Chuquicara - Pallasca, tramo Tauca - Pallasca
Código Único de Inversiones (CUI): 2472689
Se certifica que el Ing. Carlos Banda Quintana prestó servicios del 01/02/2020 al 15/08/2021.`;

describe('fechas como las escriben los certificados', () => {
  it('lee las tres formas de uso corriente', () => {
    expect(fechaDe('15 de marzo de 2018')).toBe('2018-03-15');
    expect(fechaDe('01/02/2020')).toBe('2020-02-01');
    expect(fechaDe('2019-11-30')).toBe('2019-11-30');
  });

  it('acepta «del» y «setiembre», que es como se escribe en el Perú', () => {
    expect(fechaDe('2 de enero del 2017')).toBe('2017-01-02');
    expect(fechaDe('3 de setiembre de 2015')).toBe('2015-09-03');
  });

  it('no inventa una fecha donde no hay', () => {
    expect(fechaDe('a entera satisfacción')).toBeNull();
  });
});

describe('certificado en prosa', () => {
  const r = leerCertificado(PROSA);

  it('lo reconoce como certificado', () => expect(r.esCertificado).toBe(true));
  it('lee a la persona sin arrastrar la frase siguiente', () => expect(r.persona?.valor).toBe('HERNÁN RUPAY QUISPE'));
  it('lee el consorcio con la palabra «consorcio», que es parte del nombre', () =>
    expect(r.empleador?.valor).toBe('CONSORCIO SUPERVISOR CHOTA'));
  it('respeta las comillas del papel para la obra, aunque cruce saltos de línea', () =>
    expect(r.obra?.valor).toBe('Rehabilitación y Mejoramiento de la Carretera Chongoyape - Cochabamba - Cajamarca, Tramo Cochabamba - Chota'));
  it('lee el periodo', () => {
    expect(r.desde?.valor).toBe('2018-03-15');
    expect(r.hasta?.valor).toBe('2019-11-30');
  });
  it('deja constancia de dónde lo leyó, para poder ir a verlo', () => expect(r.persona?.donde).toContain('RUPAY'));
});

describe('certificado con campos rotulados', () => {
  const r = leerCertificado(CAMPOS);

  it('no se come el rótulo siguiente al cortar', () => expect(r.empleador?.valor).toBe('HOB CONSULTORES S.A.'));
  it('lee la obra sin arrastrar el código que viene después', () =>
    expect(r.obra?.valor).toBe('Supervisión de la carretera Chuquicara - Pallasca, tramo Tauca - Pallasca'));
  it('lee el CUI por su etiqueta', () => expect(r.cui?.valor).toBe('2472689'));
  it('no inventa un SNIP que no está', () => expect(r.snip).toBeNull());
  it('lee el periodo escrito con barras', () => {
    expect(r.desde?.valor).toBe('2020-02-01');
    expect(r.hasta?.valor).toBe('2021-08-15');
  });
});

describe('lo que no es un certificado', () => {
  it('no se hace pasar por uno', () => {
    const r = leerCertificado(`TÍTULO PROFESIONAL DE INGENIERO CIVIL. La Universidad Nacional de Ingeniería
confiere el título a don Pedro Pérez el 12 de diciembre de 2009.`);
    expect(r.esCertificado).toBe(false);
  });

  it('un texto vacío no devuelve datos inventados', () => {
    const r = leerCertificado('');
    expect(r.esCertificado).toBe(false);
    expect(r.persona).toBeNull();
    expect(r.desde).toBeNull();
  });
});

describe('código SNIP', () => {
  it('lo distingue del CUI por la etiqueta y no por la forma', () => {
    const r = leerCertificado('Consorcio Vial Chota. Código SNIP 123456. Periodo: desde el 2 de enero de 2017 hasta el 28 de febrero de 2018.');
    expect(r.snip?.valor).toBe('123456');
    expect(r.cui).toBeNull();
  });
});

/**
 * Los dos formatos reales de GBO, tal como salieron del OCR el 21/11/2026.
 *
 * Se guardan con los errores del reconocimiento —«Lépez», «ia Carretera», «representacién»— a
 * propósito: así son los papeles que llegan, y un lector que solo funciona con texto limpio no
 * sirve. Son las pruebas que más valen de este archivo.
 */
const REAL_PROSA = `CERTIFICADO DE SERVICIOS

E! que suscribe, Representante Legal del consorcio, certifica por medio del presente

que él:
ing. Franz Lépez Ocampo

identificado con DNI 09068284 y registro CIP N° 66744, ha trabajado para nuestra
representada, én la “Supervision de la Obra: Rehabilitacion y Mejoramiento de
ia Carretera Chongoyape - Cochabamba - Cajamarca, Tramo: Cochabamba -
Chota, a Nivel de Carpeta Asfaltica en Caliente”.

La participacion dei citado profesional en dicha Supervisidn tuvo las siguientes

caracteristicas:

e Cargo: Especialista en Hidroiogia y Drenaje Vial.
* Periodo: Desde el 06 de marzo del 2012 hasta el 28 de febrero del 2013.
`;

const REAL_TABLA = `Certificado
El que suscribe, en representacién de JJC Contratistas Generales S.A. Certifica que el (la)
Sr(a). RUPAY OBREGON, HERNAN DANTE, identificado con DNI 41077056, laboré para nuestra
organizacion en los siguientes Proyectos/Sedes:
PROYECTO/SEDE CARGO /FUNCION DESDE HASTA
PROYECTO DE INVERSION PUBLICA ESPECIALISTA DE 20/12/2024 | 28/01/2026
COLEGIOS BICENTENARIOS — PAQUETE N°5_| INSTALACIONES SANITARIAS`;

describe('certificados reales de GBO, con el ruido del OCR', () => {
  it('el de prosa: reconoce al profesional pese a los errores de reconocimiento', () => {
    const r = leerCertificado(REAL_PROSA);
    expect(r.esCertificado).toBe(true);
    expect(r.persona?.valor).toContain('Ocampo');
    expect(r.desde?.valor).toBe('2012-03-06');
    expect(r.hasta?.valor).toBe('2013-02-28');
  });

  it('el de prosa: la obra no se parte en el «Tramo:» que lleva dentro del nombre', () => {
    const r = leerCertificado(REAL_PROSA);
    expect(r.obra?.valor).toContain('Chongoyape');
    expect(r.obra?.valor).toContain('Carpeta Asfaltica');
  });

  it('el de prosa: lee el número de colegiatura, que es el dato que falta en las fichas', () => {
    expect(leerCertificado(REAL_PROSA).colegiatura?.valor).toBe('66744');
  });

  it('el de tabla: se reconoce como certificado aunque no diga «de trabajo»', () => {
    expect(leerCertificado(REAL_TABLA).esCertificado).toBe(true);
  });

  it('el de tabla: lee el nombre escrito apellido primero y la empresa que representa', () => {
    const r = leerCertificado(REAL_TABLA);
    expect(r.persona?.valor).toContain('RUPAY OBREGON');
    expect(r.empleador?.valor).toContain('JJC');
  });

  it('el de tabla: saca las fechas de las columnas DESDE y HASTA', () => {
    const r = leerCertificado(REAL_TABLA);
    expect(r.desde?.valor).toBe('2024-12-20');
    expect(r.hasta?.valor).toBe('2026-01-28');
  });

  it('no inventa la empresa cuando solo está en un membrete ilegible', () => {
    expect(leerCertificado(REAL_PROSA).empleador).toBeNull();
  });
});

describe('el lector se niega a inventar', () => {
  it('descarta una fecha imposible en vez de devolverla', () => {
    // El OCR produjo «2008-71-13» y «2081» sobre papeles reales: un mes 71 no existe.
    expect(fechaDe('13/71/2008')).toBeNull();
    expect(fechaDe('22/08/2081')).toBeNull();
    expect(fechaDe('30/02/1890')).toBeNull();
  });

  it('no arma un periodo con la misma fecha repetida', () => {
    const r = leerCertificado('CERTIFICADO DE TRABAJO. Consorcio Vial certifica que el señor Juan Pérez laboró desde el 31 de enero de 2008 hasta el 31 de enero de 2008.');
    expect(r.hasta).toBeNull();
  });

  it('no arma un periodo que retrocede', () => {
    const r = leerCertificado('CERTIFICADO DE TRABAJO. Consorcio Vial certifica que el señor Juan Pérez laboró desde el 31 de enero de 2008 hasta el 02 de enero de 2008.');
    expect(r.hasta).toBeNull();
  });

  it('con dos fechas sueltas, solo las toma si avanzan', () => {
    const buena = leerCertificado('Constancia. Consorcio Vial. Ingresó 01/02/2016 y cesó 31/08/2016.');
    expect(buena.desde?.valor).toBe('2016-02-01');
    expect(buena.hasta?.valor).toBe('2016-08-31');
    const mala = leerCertificado('Constancia. Consorcio Vial. Emitida el 31/08/2016. Lima, 31/08/2016.');
    expect(mala.hasta).toBeNull();
  });
});
