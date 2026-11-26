import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { candidatos, crearPlantel, filas, plantillaDeSector, sugeridosParaCargo } from '@/core/plantel/repo';
import { canonico, cargos } from '@/core/plantel/cargos';
import { tipologiaDeObra } from '@/core/repositorio/contrasteCertificados';

const T = '2026-11-26T00:00:00Z';
let db: DB;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO plantel_plantillas (id, nombre, creado_en, sector, origen) VALUES ('PLT-0001', 'Vial', ?, 'CARRETERA', 'Anexo 15'), ('PLT-0002', 'Educativa', ?, 'COLEGIOS', 'Anexo 15')`).run(T, T);
  const c = db.prepare(`INSERT INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo) VALUES (?, ?, ?, ?)`);
  c.run('PTC-0001', 'PLT-0001', 10, 'Supervisor de obra');
  c.run('PTC-0002', 'PLT-0001', 20, 'Especialista en topografía');
  c.run('PTC-0003', 'PLT-0002', 10, 'Supervisor de obra');
});

describe('el plantel tipo según la tipología de la obra', () => {
  it('cada tipología encuentra su plantilla', () => {
    expect(plantillaDeSector(db, 'CARRETERA')).toBe('PLT-0001');
    expect(plantillaDeSector(db, 'COLEGIOS')).toBe('PLT-0002');
    expect(plantillaDeSector(db, 'HOSPITALES')).toBeNull();
    expect(plantillaDeSector(db, null)).toBeNull();
  });

  it('un plantel con la plantilla de su tipología nace con sus cargos, en su nombre estándar', () => {
    const id = crearPlantel(db, { nombre: 'Carretera X', plantilla_id: plantillaDeSector(db, 'CARRETERA') }, null);
    const lista = cargos(db);
    expect(filas(db, id).map((f) => f.cargo)).toEqual(['Supervisor de obra', 'Especialista en topografía'].map((c) => canonico(lista, c)));
  });

  it('entre candidatos del mismo cargo, primero los de la tipología de la obra', () => {
    const p = db.prepare(`INSERT INTO rep_profesionales (id, nombres, cargo_habitual, sectores, creado_en) VALUES (?, ?, ?, ?, ?)`);
    p.run('PRF-0001', 'Ana Colegios', 'Supervisor de obra', 'COLEGIOS', T);
    p.run('PRF-0002', 'Beto Carreteras', 'Supervisor de obra', 'CARRETERA', T);
    p.run('PRF-0003', 'Ceci Topógrafa', 'Especialista en topografía', 'CARRETERA', T);
    expect(candidatos(db, 'Supervisor de obra', '', 'CARRETERA').map((x) => x.id)).toEqual(['PRF-0002', 'PRF-0001', 'PRF-0003']);
    expect(candidatos(db, 'Supervisor de obra', '', 'COLEGIOS').map((x) => x.id)).toEqual(['PRF-0001', 'PRF-0002', 'PRF-0003']);
  });
});

describe('la tipología de una obra por su nombre', () => {
  it.each([
    ['Supervisión de la Construcción del Puente Kutuctay y Accesos', 'CARRETERA'],
    ['Rehabilitación y Mejoramiento de la Carretera Casma – Yaután – Huaraz', 'CARRETERA'],
    ['Saldo de obra de la I.E. Honorio Delgado, Cayma', 'COLEGIOS'],
    ['Paquete 07: Emblemáticos Norte', 'COLEGIOS'],
    ['Mejoramiento de la capacidad resolutiva del Centro de Salud', 'HOSPITALES'],
    ['Responsable de seguridad y salud ocupacional', null],
  ])('%s', (nombre, tipo) => {
    expect(tipologiaDeObra(nombre)).toBe(tipo);
  });
});

describe('la lista corta de cada cargo', () => {
  it('ofrece solo a quien ocupó el cargo, por propuesta o por obra certificada', () => {
    const p = db.prepare(`INSERT INTO rep_profesionales (id, nombres, cargo_habitual, sectores, creado_en) VALUES (?, ?, ?, ?, ?)`);
    p.run('PRF-0001', 'Ana Supervisora', 'Supervisor de obra', 'CARRETERA', T);
    p.run('PRF-0002', 'Beto Topógrafo', 'Especialista en topografía', 'CARRETERA', T);
    p.run('PRF-0003', 'Ceci Sin Cargo', null, 'CARRETERA', T);
    db.prepare(`INSERT INTO rep_experiencias (id, profesional_id, objeto, cargo, creado_en) VALUES ('EXP-0001', 'PRF-0003', 'Carretera Z', 'Supervisor de obra', ?)`).run(T);
    expect(sugeridosParaCargo(db, 'Supervisor de obra', 'CARRETERA').map((x) => x.id).sort()).toEqual(['PRF-0001', 'PRF-0003']);
    expect(sugeridosParaCargo(db, 'Especialista en arqueología', 'CARRETERA')).toEqual([]);
  });
});
