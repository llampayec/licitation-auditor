import { describe, expect, it } from 'vitest';
import { leerCertificado } from '@/core/repositorio/lecturaCertificado';
import { candidatosObra, candidatosPersona, desempatarPorPeriodo, hallazgos, parecido, unico, type ObraRepo, type PersonaRepo } from '@/core/repositorio/analisis';

const GENTE: PersonaRepo[] = [
  { id: 'P1', nombres: 'Hernán Rupay Quispe', fecha_colegiatura: '2010-05-01' },
  { id: 'P2', nombres: 'Carlos Banda Quintana', fecha_colegiatura: null },
  { id: 'P3', nombres: 'Carla Cruz Rojas', fecha_colegiatura: '2012-01-01' },
];

const OBRAS: ObraRepo[] = [
  {
    id: 'E1',
    objeto: 'Supervisión de la carretera Chongoyape – Cochabamba – Cajamarca, tramo Cochabamba – Chota',
    contratante: 'Consorcio Supervisor Chota',
    fecha_inicio: '2018-03-15',
    fecha_fin: '2019-11-30',
  },
  {
    id: 'E2',
    objeto: 'Mejoramiento de las escuelas de Tecnología Médica y Enfermería, UNMSM',
    contratante: 'China Civil Engineering',
    fecha_inicio: '2022-01-01',
    fecha_fin: '2023-01-01',
  },
];

const CERT = `CONSTANCIA DE TRABAJO
El que suscribe, Gerente General del CONSORCIO SUPERVISOR CHOTA, deja constancia que el señor
HERNÁN RUPAY QUISPE, identificado con DNI 09876543, laboró desempeñando el cargo de Especialista,
en la obra: "Rehabilitación y Mejoramiento de la Carretera Chongoyape - Cochabamba - Cajamarca,
Tramo Cochabamba - Chota", desde el 15 de marzo de 2018 hasta el 30 de noviembre de 2019.`;

const limpio = { paginas: 1, porOcr: 0, confianza: null };

describe('parecido entre nombres', () => {
  it('el nombre resumido del certificado reconoce a la obra oficial, que es más larga', () => {
    expect(parecido('Carretera Chongoyape - Cochabamba - Cajamarca', OBRAS[0]!.objeto)).toBe(1);
  });

  it('dos obras distintas no se parecen', () => {
    expect(parecido('Mejoramiento escuelas UNMSM', OBRAS[0]!.objeto)).toBe(0);
  });

  it('un texto vacío no se parece a nada, en vez de parecerse a todo', () => {
    expect(parecido(null, OBRAS[0]!.objeto)).toBe(0);
    expect(parecido('', '')).toBe(0);
  });
});

describe('a quién corresponde el certificado', () => {
  it('encuentra a la persona y la obra del repositorio', () => {
    const l = leerCertificado(CERT);
    expect(candidatosPersona(l.persona!.valor, GENTE)[0]!.valor.id).toBe('P1');
    expect(candidatosObra(l, OBRAS)[0]!.valor.id).toBe('E1');
  });

  it('no propone a nadie cuando la persona no está en el repositorio', () => {
    expect(candidatosPersona('Juan Ajeno Desconocido', GENTE)).toHaveLength(0);
  });

  it('no elige entre dos personas que se parecen igual: los apellidos invertidos empatan', () => {
    const gente = [...GENTE, { id: 'P4', nombres: 'Hernán Quispe Rupay', fecha_colegiatura: '2011-01-01' }];
    const c = candidatosPersona('HERNÁN RUPAY QUISPE', gente);
    expect(c).toHaveLength(2);
    expect(unico(c)).toBeNull();
  });

  it('con un solo candidato claro sí elige', () => {
    expect(unico(candidatosPersona('Carla Cruz Rojas', GENTE))?.id).toBe('P3');
  });
});

describe('hallazgos del papel', () => {
  it('un certificado que calza con lo registrado no tiene nada que reparar', () => {
    expect(hallazgos(leerCertificado(CERT), limpio, GENTE[0]!, OBRAS[0]!)).toHaveLength(0);
  });

  it('una fecha distinta a la registrada bloquea', () => {
    const l = leerCertificado(CERT.replace('30 de noviembre de 2019', '30 de diciembre de 2019'));
    const h = hallazgos(l, limpio, GENTE[0]!, OBRAS[0]!);
    expect(h.map((x) => x.clave)).toContain('FECHAS_NO_COINCIDEN');
    expect(h[0]!.gravedad).toBe('BLOQUEA');
  });

  it('sin periodo no acredita tiempo, y eso bloquea', () => {
    const l = leerCertificado('CERTIFICADO DE TRABAJO. Consorcio Supervisor Chota certifica que el señor Hernán Rupay Quispe trabajó en la obra: Carretera Chota.');
    expect(hallazgos(l, limpio, GENTE[0]!, null).map((x) => x.clave)).toContain('SIN_PERIODO');
  });

  it('un archivo del que no se sacó nada bloquea, y lo dice: no se leyó del papel', () => {
    const h = hallazgos(leerCertificado(''), { paginas: 2, porOcr: 0, confianza: null, ilegibles: 2 }, null, null);
    const ileg = h.find((x) => x.clave === 'ILEGIBLE')!;
    expect(ileg.gravedad).toBe('BLOQUEA');
  });

  it('unas páginas sin leer son falta de dato, no un bloqueo', () => {
    const h = hallazgos(leerCertificado(CERT), { paginas: 3, porOcr: 1, confianza: 90, ilegibles: 1 }, GENTE[0]!, OBRAS[0]!);
    expect(h.find((x) => x.clave === 'ILEGIBLE')!.gravedad).toBe('FALTA_DATO');
  });

  it('avisa cuando todo salió de reconocimiento de imagen y con poca confianza', () => {
    const h = hallazgos(leerCertificado(CERT), { paginas: 2, porOcr: 2, confianza: 61 }, GENTE[0]!, OBRAS[0]!);
    expect(h.map((x) => x.clave)).toEqual(expect.arrayContaining(['ILEGIBLE', 'OCR_DUDOSO']));
  });

  it('señala a la persona sin colegiatura, que es lo que impide computar', () => {
    const l = leerCertificado(CERT);
    expect(hallazgos(l, limpio, GENTE[1]!, null).map((x) => x.clave)).toContain('SIN_COLEGIATURA');
  });

  it('un empate de personas se reporta como ambigüedad y no como desconocida', () => {
    const h = hallazgos(leerCertificado(CERT), limpio, null, OBRAS[0]!, 2);
    expect(h.map((x) => x.clave)).toContain('PERSONA_AMBIGUA');
    expect(h.map((x) => x.clave)).not.toContain('PERSONA_DESCONOCIDA');
  });

  it('lo que bloquea va primero', () => {
    const l = leerCertificado('CERTIFICADO DE TRABAJO. Consorcio Supervisor Chota certifica que el señor Hernán Rupay Quispe trabajó.');
    const h = hallazgos(l, { paginas: 1, porOcr: 1, confianza: 50 }, GENTE[0]!, null);
    expect(h[0]!.gravedad).toBe('BLOQUEA');
  });
});

describe('dos obras del mismo profesional que se llaman igual', () => {
  // Caso real: dos tramos seguidos de la misma supervisión quedan como dos obras de nombre
  // idéntico, y el emparejamiento por nombre no puede separarlas. El periodo del papel sí.
  const tramo = (id: string, inicio: string, fin: string | null): ObraRepo => ({
    id, objeto: 'Supervisión de la carretera Chuquicara – Pallasca', contratante: 'HOB Consultores', fecha_inicio: inicio, fecha_fin: fin,
  });
  const primero = tramo('EXP-A', '2019-10-23', '2020-03-15');
  const segundo = tramo('EXP-B', '2020-08-03', '2021-05-07');

  it('elige la obra cuyo inicio es exactamente el del papel', () => {
    expect(desempatarPorPeriodo([primero, segundo], '2020-08-03', '2021-05-07')).toEqual({ tipo: 'gana', valor: segundo });
  });

  it('elige por el fin cuando el papel no trae el inicio', () => {
    expect(desempatarPorPeriodo([primero, segundo], null, '2020-03-15')).toEqual({ tipo: 'gana', valor: primero });
  });

  it('avisa, en vez de elegir, cuando una sola hoja cubre los dos tramos', () => {
    const r = desempatarPorPeriodo([primero, segundo], '2019-10-23', '2021-05-07');
    expect(r?.tipo).toBe('cubre_varias');
    expect(r?.tipo === 'cubre_varias' && r.valores).toHaveLength(2);
  });

  it('no inventa un ganador cuando ninguna fecha calza', () => {
    expect(desempatarPorPeriodo([primero, segundo], '2018-01-01', '2018-12-31')).toBeNull();
  });

  it('sin fechas en el papel no desempata nada', () => {
    expect(desempatarPorPeriodo([primero, segundo], null, null)).toBeNull();
  });

  it('una obra abierta se reconoce por su inicio', () => {
    const abierta = tramo('EXP-C', '2022-10-01', null);
    const cerrada = tramo('EXP-D', '2022-03-01', '2022-10-01');
    expect(desempatarPorPeriodo([abierta, cerrada], '2022-10-01', '2023-12-31')).toEqual({ tipo: 'gana', valor: abierta });
  });
});
