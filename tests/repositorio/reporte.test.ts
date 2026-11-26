import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { reporteDe } from '@/core/repositorio/reporte';

let db: DB;
let n = 0;
let e = 0;
let d = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  n = 0;
  e = 0;
  d = 0;
});

function profesional(colegiatura: string | null = '2010-01-01'): string {
  const id = `PRF-${String(++n).padStart(4, '0')}`;
  db.prepare(
    `INSERT INTO rep_profesionales (id, nombres, fecha_colegiatura, creado_en) VALUES (?, ?, ?, '2026-11-21T00:00:00Z')`,
  ).run(id, `Profesional ${n}`, colegiatura);
  return id;
}

function experiencia(prof: string, inicio: string | null, fin: string | null, objeto = 'Carretera X'): string {
  const id = `EXP-${String(++e).padStart(4, '0')}`;
  db.prepare(
    `INSERT INTO rep_experiencias (id, profesional_id, objeto, contratante, fecha_inicio, fecha_fin, creado_en)
     VALUES (?, ?, ?, 'Consorcio Supervisor', ?, ?, '2026-11-21T00:00:00Z')`,
  ).run(id, prof, objeto, inicio, fin);
  return id;
}

function certificado(prof: string, experiencia_id: string | null, periodo?: { desde: string; hasta: string }): string {
  const id = `RDO-${String(++d).padStart(4, '0')}`;
  db.prepare(
    `INSERT INTO rep_documentos (id, tipo, titulo, profesional_id, experiencia_id, periodo_desde, periodo_hasta, creado_en)
     VALUES (?, 'Certificado de trabajo', ?, ?, ?, ?, ?, '2026-11-21T00:00:00Z')`,
  ).run(id, `Certificado ${d}`, prof, experiencia_id, periodo?.desde ?? null, periodo?.hasta ?? null);
  return id;
}

describe('reporte de verificación', () => {
  it('no existe para un profesional que no existe', () => {
    expect(reporteDe(db, 'PRF-9999')).toBeNull();
  });

  it('cada obra lleva su certificado y sus reparos, no los de otra obra', () => {
    const p = profesional();
    const a = experiencia(p, '2015-01-01', '2016-01-01', 'Carretera A');
    experiencia(p, '2018-01-01', '2019-01-01', 'Carretera B');
    certificado(p, a);

    const r = reporteDe(db, p)!;
    const obras = new Map(r.obras.map((o) => [o.objeto, o]));
    expect(obras.get('Carretera A')!.certificados).toHaveLength(1);
    expect(obras.get('Carretera B')!.certificados).toHaveLength(0);
    expect(obras.get('Carretera B')!.reparos.map((x) => x.clave)).toContain('SIN_RESPALDO');
    expect(obras.get('Carretera A')!.reparos.map((x) => x.clave)).not.toContain('SIN_RESPALDO');
  });

  it('ordena las obras por la más reciente, que es por donde se empieza a revisar', () => {
    const p = profesional();
    experiencia(p, '2012-01-01', '2013-01-01', 'La vieja');
    experiencia(p, '2020-01-01', '2021-01-01', 'La nueva');
    expect(reporteDe(db, p)!.obras.map((o) => o.objeto)).toEqual(['La nueva', 'La vieja']);
  });

  it('el reparo que no es de una obra va aparte, no colgado de la primera', () => {
    const p = profesional(null);
    const a = experiencia(p, '2015-01-01', '2016-01-01');
    certificado(p, a);

    const r = reporteDe(db, p)!;
    expect(r.generales.map((x) => x.clave)).toContain('SIN_COLEGIATURA');
    expect(r.obras[0]!.reparos.map((x) => x.clave)).not.toContain('SIN_COLEGIATURA');
  });

  it('un certificado sin obra queda en los sueltos y no se pierde', () => {
    const p = profesional();
    experiencia(p, '2015-01-01', '2016-01-01');
    certificado(p, null);

    const r = reporteDe(db, p)!;
    expect(r.sueltos).toHaveLength(1);
    expect(r.obras.every((o) => o.certificados.length === 0)).toBe(true);
  });

  it('cuenta los reparos por gravedad para el encabezado', () => {
    const p = profesional(null);
    experiencia(p, '2015-01-01', '2016-01-01');

    const r = reporteDe(db, p)!;
    expect(r.resumen.BLOQUEA).toBe(1); // sin certificado que la acredite
    expect(r.resumen.FALTA_DATO).toBe(1); // sin fecha de colegiatura
    expect(r.resumen.BLOQUEA + r.resumen.RESTA + r.resumen.FALTA_DATO).toBe(2);
  });

  it('trae el periodo del papel para poder contrastarlo con el registrado', () => {
    const p = profesional();
    const a = experiencia(p, '2015-01-01', '2016-01-01');
    certificado(p, a, { desde: '2015-03-01', hasta: '2016-01-01' });

    const c = reporteDe(db, p)!.obras[0]!.certificados[0]!;
    expect(c.periodo_desde).toBe('2015-03-01');
    expect(reporteDe(db, p)!.obras[0]!.reparos.map((x) => x.clave)).toContain('FECHAS_NO_COINCIDEN');
  });

  it('sin obras no hay nada que verificar y el reporte lo dice sin reventar', () => {
    const r = reporteDe(db, profesional())!;
    expect(r.obras).toHaveLength(0);
    expect(r.resumen.BLOQUEA).toBe(0);
  });
});
