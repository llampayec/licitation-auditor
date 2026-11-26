import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { loQueDiceElPapel } from '@/core/repositorio/papel';
import { guardarLectura } from '@/core/repositorio/lecturas';
import type { CertificadoLeido } from '@/core/repositorio/lecturaIA';

let db: DB;
const INSTR = 'certificate_reader@1.0.0+300c';

const leido = (persona: string, extra: Partial<CertificadoLeido> = {}): CertificadoLeido => ({
  es_certificado: true, persona, empleador: 'Consorcio Puentes del Norte',
  obra: 'Puente sobre el río Piura', cargo: 'Especialista en control de calidad',
  desde: '2015-01-01', hasta: '2016-01-01', colegiatura: null, cui: null, snip: null, dudosos: [],
  ...extra,
});

const doc = (desde: number, hasta: number, periodo: Partial<{ d: string; h: string; o: string }> = {}) => ({
  fuente_id: 'FTE-0001', pagina_desde: desde, pagina_hasta: hasta,
  periodo_desde: periodo.d ?? null, periodo_hasta: periodo.h ?? null, periodo_origen: periodo.o ?? null,
});

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO rep_fuentes (id, nombre, ruta, creado_en) VALUES ('FTE-0001','Oferta','x.pdf','2026-11-24T00:00:00Z')`).run();
});

describe('lo que dice el papel', () => {
  it('reúne los cuatro campos en un solo lugar', () => {
    guardarLectura(db, 'FTE-0001', 124, INSTR, 'qwen', leido('César Alfredo Ayala Vallenas'));
    const p = loQueDiceElPapel(db, doc(124, 124), INSTR, 'César Alfredo Ayala Vallenas');
    expect(p.persona).toBe('César Alfredo Ayala Vallenas');
    expect(p.cargo).toMatch(/control de calidad/);
    expect([p.desde, p.hasta]).toEqual(['2015-01-01', '2016-01-01']);
    expect(p.periodoDe).toBe('AUTOMATICA');  // salió de la lectura, no del documento
  });

  it('en un documento de varias páginas elige la que nombra a quien lo presenta', () => {
    // El caso real: una constancia de consorcio donde la primera página es de otro del equipo.
    guardarLectura(db, 'FTE-0001', 124, INSTR, 'qwen', leido('Elí Federico Córdova Vilela'));
    guardarLectura(db, 'FTE-0001', 126, INSTR, 'qwen', leido('César Alfredo Ayala Vallenas'));
    const p = loQueDiceElPapel(db, doc(124, 127), INSTR, 'César Alfredo Ayala Vallenas');
    expect(p.persona).toBe('César Alfredo Ayala Vallenas');
    expect(p.pagina).toBe(126);
  });

  it('dice qué páginas del documento nadie leyó', () => {
    guardarLectura(db, 'FTE-0001', 124, INSTR, 'qwen', leido('Quien sea'));
    expect(loQueDiceElPapel(db, doc(124, 127), INSTR).sinLeer).toEqual([125, 126, 127]);
  });

  it('lo que una persona confirmó manda sobre la lectura automática', () => {
    guardarLectura(db, 'FTE-0001', 10, INSTR, 'qwen', leido('Quien sea'));
    const p = loQueDiceElPapel(db, doc(10, 10, { d: '2015-03-01', h: '2016-03-01', o: 'PERSONA' }), INSTR);
    expect([p.desde, p.hasta]).toEqual(['2015-03-01', '2016-03-01']);
    expect(p.periodoDe).toBe('PERSONA');
  });

  it('sin lectura devuelve lo que haya en el documento, y no inventa persona ni cargo', () => {
    const p = loQueDiceElPapel(db, doc(10, 10, { d: '2015-03-01', o: 'OCR' }), INSTR);
    expect(p.persona).toBeNull();
    expect(p.cargo).toBeNull();
    expect(p.desde).toBe('2015-03-01');
    expect(p.periodoDe).toBe('AUTOMATICA');
  });

  it('el periodo anotado al armar el repositorio no es una lectura de máquina', () => {
    // Sin origen registrado el periodo lo transcribió una persona de la oferta. Tratarlo como
    // lectura automática degradaría en silencio todo lo cargado antes de que existiera el lector.
    const p = loQueDiceElPapel(db, doc(10, 10, { d: '2015-03-01', h: '2016-03-01' }), INSTR);
    expect(p.periodoDe).toBe('REGISTRADA');
  });

  it('una página que no es certificado no cuenta como lo que dice el papel', () => {
    guardarLectura(db, 'FTE-0001', 10, INSTR, 'qwen', leido('Quien sea', { es_certificado: false }));
    expect(loQueDiceElPapel(db, doc(10, 10), INSTR).persona).toBeNull();
  });
});
