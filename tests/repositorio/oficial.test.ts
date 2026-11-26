import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { coberturaDeContraste, guardarOficial, oficialDe, pendientesDeContraste, porConsultar } from '@/core/repositorio/oficial';
import { reporteDe } from '@/core/repositorio/reporte';

let db: DB;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(
    `INSERT INTO rep_profesionales (id, nombres, fecha_colegiatura, creado_en) VALUES ('PRF-0001', 'Quien sea', '2010-01-01', '2026-11-21T00:00:00Z')`,
  ).run();
  db.prepare(
    `INSERT INTO rep_experiencias (id, profesional_id, objeto, contratante, fecha_inicio, fecha_fin, creado_en)
     VALUES ('EXP-0001', 'PRF-0001', 'Carretera Ingenio', 'Consorcio Vial', '2015-01-01', '2016-01-01', '2026-11-21T00:00:00Z')`,
  ).run();
});

const consulta = {
  codigo: '5294',
  cui: '2472689',
  snip: null,
  nombre: 'CONSTRUCCION Y MEJORAMIENTO CARRETERA INGENIO',
  estado: 'EN EJECUCION',
  fuente: 'INFOBRAS' as const,
};

describe('registro oficial de la obra', () => {
  it('guarda la consulta con su fuente y la fecha en que se hizo', () => {
    expect(guardarOficial(db, 'EXP-0001', consulta, 'USR-1')).toBe(true);
    const o = oficialDe(db, 'EXP-0001')!;
    expect(o.cui).toBe('2472689');
    expect(o.fuente).toBe('INFOBRAS');
    expect(o.consultado_por).toBe('USR-1');
    expect(o.consultado_en).toBeTruthy();
  });

  it('no inventa una obra que no existe', () => {
    expect(guardarOficial(db, 'EXP-9999', consulta, 'USR-1')).toBe(false);
  });

  it('sin consultar no devuelve nada, en vez de devolver una consulta vacía', () => {
    expect(oficialDe(db, 'EXP-0001')).toBeNull();
  });

  it('una fuente no borra lo que sabe la otra', () => {
    guardarOficial(db, 'EXP-0001', consulta, 'USR-1');
    // Invierte.pe solo aporta el CUI: no tiene por qué perderse el código ni el nombre de Infobras.
    guardarOficial(db, 'EXP-0001', { codigo: null, cui: '2472689', snip: null, nombre: null, estado: null, fuente: 'INVIERTE' }, 'USR-2');
    const o = oficialDe(db, 'EXP-0001')!;
    expect(o.codigo).toBe('5294');
    expect(o.nombre).toContain('CARRETERA INGENIO');
    expect(o.fuente).toBe('INVIERTE');
  });

  it('lista las obras que todavía nadie contrastó, y las deja de listar al contrastarlas', () => {
    expect(porConsultar(db, 'PRF-0001').map((x) => x.id)).toEqual(['EXP-0001']);
    guardarOficial(db, 'EXP-0001', consulta, 'USR-1');
    expect(porConsultar(db, 'PRF-0001')).toHaveLength(0);
  });

  it('el reporte trae la consulta pegada a su obra', () => {
    guardarOficial(db, 'EXP-0001', consulta, 'USR-1');
    const obra = reporteDe(db, 'PRF-0001')!.obras[0]!;
    expect(obra.oficial?.cui).toBe('2472689');
  });
});

describe('cola de contraste externo', () => {
  beforeEach(() => {
    db.prepare(
      `UPDATE rep_profesionales SET sectores = 'CARRETERA' WHERE id = 'PRF-0001'`,
    ).run();
    db.prepare(
      `INSERT INTO rep_profesionales (id, nombres, sectores, creado_en) VALUES ('PRF-0002', 'Otro cualquiera', 'COLEGIOS', '2026-11-21T00:00:00Z')`,
    ).run();
    db.prepare(
      `INSERT INTO rep_experiencias (id, profesional_id, objeto, creado_en)
       VALUES ('EXP-0002', 'PRF-0002', 'Colegio en Chota', '2026-11-21T00:00:00Z')`,
    ).run();
    // una obra de empresa, no de una persona: no es personal clave y no entra en la cola
    db.prepare(
      `INSERT INTO rep_empresas (id, nombre, rol, creado_en) VALUES ('EMP-0001', 'Constructora cualquiera', 'SOCIO', '2026-11-21T00:00:00Z')`,
    ).run();
    db.prepare(
      `INSERT INTO rep_experiencias (id, empresa_id, objeto, creado_en)
       VALUES ('EXP-0003', 'EMP-0001', 'Obra de la empresa', '2026-11-21T00:00:00Z')`,
    ).run();
  });

  it('atraviesa el repositorio entero, no un profesional a la vez', () => {
    const cola = pendientesDeContraste(db);
    expect(cola.map((o) => o.id).sort()).toEqual(['EXP-0001', 'EXP-0002']);
    expect(cola.find((o) => o.id === 'EXP-0001')!.profesional).toBe('Quien sea');
  });

  it('filtra por tipo de obra, que es como se arma un plantel', () => {
    expect(pendientesDeContraste(db, 'CARRETERA').map((o) => o.id)).toEqual(['EXP-0001']);
    expect(pendientesDeContraste(db, 'COLEGIOS').map((o) => o.id)).toEqual(['EXP-0002']);
  });

  it('cuenta la cobertura sin contar las obras de empresa', () => {
    expect(coberturaDeContraste(db)).toEqual({ total: 2, contrastadas: 0 });
    guardarOficial(db, 'EXP-0001', consulta, 'USR-1');
    expect(coberturaDeContraste(db)).toEqual({ total: 2, contrastadas: 1 });
    expect(coberturaDeContraste(db, 'CARRETERA')).toEqual({ total: 1, contrastadas: 1 });
    expect(coberturaDeContraste(db, 'COLEGIOS')).toEqual({ total: 1, contrastadas: 0 });
  });

  it('una obra contrastada sale de la cola', () => {
    guardarOficial(db, 'EXP-0001', consulta, 'USR-1');
    expect(pendientesDeContraste(db).map((o) => o.id)).toEqual(['EXP-0002']);
  });
});
