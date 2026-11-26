import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { comprobacionesDe, desmarcar, marcar } from '@/core/repositorio/comprobaciones';
import { reporteDe } from '@/core/repositorio/reporte';

let db: DB;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(
    `INSERT INTO rep_profesionales (id, nombres, fecha_colegiatura, creado_en) VALUES ('PRF-0001', 'Quien sea', '2010-01-01', '2026-11-22T00:00:00Z')`,
  ).run();
  db.prepare(
    `INSERT INTO rep_experiencias (id, profesional_id, objeto, fecha_inicio, fecha_fin, creado_en)
     VALUES ('EXP-0001', 'PRF-0001', 'Carretera A', '2015-01-01', '2016-01-01', '2026-11-22T00:00:00Z')`,
  ).run();
  db.prepare(
    `INSERT INTO rep_documentos (id, tipo, titulo, profesional_id, experiencia_id, creado_en)
     VALUES ('RDO-0001', 'Certificado de trabajo', 'Cert A', 'PRF-0001', 'EXP-0001', '2026-11-22T00:00:00Z')`,
  ).run();
});

describe('marcas de revisión manual', () => {
  it('guarda quién revisó y cuándo', () => {
    expect(marcar(db, 'EXP-0001', 'REGISTRO_OFICIAL', 'CONFORME', null, 'USR-1')).toBe(true);
    const m = comprobacionesDe(db, 'EXP-0001')[0]!;
    expect(m.estado).toBe('CONFORME');
    expect(m.autor).toBe('USR-1');
    expect(m.fecha).toBeTruthy();
  });

  it('una observación guarda lo que se observó', () => {
    marcar(db, 'EXP-0001', 'PARALIZACIONES', 'OBSERVADA', 'Parada tres meses por COVID', 'USR-1');
    const m = comprobacionesDe(db, 'EXP-0001')[0]!;
    expect(m.estado).toBe('OBSERVADA');
    expect(m.nota).toContain('COVID');
  });

  it('volver a marcar reemplaza, no acumula: vale el estado actual', () => {
    marcar(db, 'EXP-0001', 'ROL_CONSORCIO', 'CONFORME', null, 'USR-1');
    marcar(db, 'EXP-0001', 'ROL_CONSORCIO', 'OBSERVADA', 'Era el ejecutor', 'USR-2');
    const todas = comprobacionesDe(db, 'EXP-0001');
    expect(todas).toHaveLength(1);
    expect(todas[0]!.estado).toBe('OBSERVADA');
    expect(todas[0]!.autor).toBe('USR-2');
  });

  it('los tres puntos conviven sin pisarse', () => {
    marcar(db, 'EXP-0001', 'REGISTRO_OFICIAL', 'CONFORME', null, 'USR-1');
    marcar(db, 'EXP-0001', 'PARALIZACIONES', 'CONFORME', null, 'USR-1');
    marcar(db, 'EXP-0001', 'ROL_CONSORCIO', 'CONFORME', null, 'USR-1');
    expect(comprobacionesDe(db, 'EXP-0001')).toHaveLength(3);
  });

  it('se puede quitar una marca puesta por error', () => {
    marcar(db, 'EXP-0001', 'REGISTRO_OFICIAL', 'CONFORME', null, 'USR-1');
    desmarcar(db, 'EXP-0001', 'REGISTRO_OFICIAL');
    expect(comprobacionesDe(db, 'EXP-0001')).toHaveLength(0);
  });

  it('no marca una obra que no existe', () => {
    expect(marcar(db, 'EXP-9999', 'REGISTRO_OFICIAL', 'CONFORME', null, 'USR-1')).toBe(false);
  });

  it('el reporte trae las marcas pegadas a su obra', () => {
    marcar(db, 'EXP-0001', 'REGISTRO_OFICIAL', 'CONFORME', null, 'USR-1');
    expect(reporteDe(db, 'PRF-0001')!.obras[0]!.manuales).toHaveLength(1);
  });
});

describe('lo que la plataforma dice haber comprobado', () => {
  it('declara cada comprobación con su veredicto y contra qué se comparó', () => {
    // Sin número fijo a propósito: la lista crece, y lo que tiene que valer siempre es que cada
    // comprobación diga qué miró, cómo salió y si eso se contrastó fuera de la oferta o dentro.
    const c = reporteDe(db, 'PRF-0001')!.comprobado;
    expect(c.length).toBeGreaterThanOrEqual(6);
    for (const x of c) {
      expect(x.titulo).toBeTruthy();
      expect(['CUMPLE', 'FALLA', 'NO_COMPROBABLE']).toContain(x.estado);
      expect(['INTERNO', 'EXTERNO']).toContain(x.contraste);
    }
    expect(c.some((x) => x.contraste === 'EXTERNO')).toBe(true);
    expect(c.some((x) => x.contraste === 'INTERNO')).toBe(true);
  });

  it('dice que cumple lo que está bien, no solo lo que falla', () => {
    const c = reporteDe(db, 'PRF-0001')!.comprobado;
    expect(c.find((x) => x.titulo === 'Respaldo documental')!.estado).toBe('CUMPLE');
    expect(c.find((x) => x.titulo === 'Traslapes de fechas')!.estado).toBe('CUMPLE');
    expect(c.find((x) => x.titulo === 'Colegiatura')!.estado).toBe('CUMPLE');
  });

  it('distingue lo que no se pudo comprobar de lo que está conforme', () => {
    const c = reporteDe(db, 'PRF-0001')!.comprobado;
    // Nadie anotó el periodo del papel ni consultó el registro: eso no es un aprobado.
    expect(c.find((x) => x.titulo === 'Fechas del papel contra lo registrado')!.estado).toBe('NO_COMPROBABLE');
    expect(c.find((x) => x.titulo === 'Plazo oficial de la obra')!.estado).toBe('NO_COMPROBABLE');
  });

  it('una obra sin certificado hace fallar el respaldo documental', () => {
    db.prepare(
      `INSERT INTO rep_experiencias (id, profesional_id, objeto, fecha_inicio, fecha_fin, creado_en)
       VALUES ('EXP-0002', 'PRF-0001', 'Carretera B', '2018-01-01', '2019-01-01', '2026-11-22T00:00:00Z')`,
    ).run();
    const c = reporteDe(db, 'PRF-0001')!.comprobado;
    expect(c.find((x) => x.titulo === 'Respaldo documental')!.estado).toBe('FALLA');
    expect(c.find((x) => x.titulo === 'Respaldo documental')!.detalle).toContain('1 de 2');
  });

  it('sin fecha de colegiatura, esa comprobación falla y lo dice', () => {
    db.prepare("UPDATE rep_profesionales SET fecha_colegiatura = NULL WHERE id = 'PRF-0001'").run();
    const c = reporteDe(db, 'PRF-0001')!.comprobado.find((x) => x.titulo === 'Colegiatura')!;
    expect(c.estado).toBe('FALLA');
    expect(c.detalle).toContain('computar');
  });
});

import { historialDe } from '@/core/repositorio/comprobaciones';

describe('el historial de decisiones no se borra', () => {
  it('cambiar o deshacer una marca deja las anteriores en el historial', () => {
    const db2 = abrirBase(':memory:');
    db2.prepare(`INSERT INTO rep_profesionales (id, nombres, creado_en) VALUES ('PRF-0001', 'Ana', '2026-11-26T00:00:00Z')`).run();
    db2.prepare(`INSERT INTO rep_experiencias (id, profesional_id, objeto, creado_en) VALUES ('EXP-0001', 'PRF-0001', 'Obra', '2026-11-26T00:00:00Z')`).run();
    marcar(db2, 'EXP-0001', 'REGISTRO_OFICIAL', 'CONFORME', null, 'Mónica');
    marcar(db2, 'EXP-0001', 'REGISTRO_OFICIAL', 'OBSERVADA', 'Es otro tramo', 'Willy');
    desmarcar(db2, 'EXP-0001', 'REGISTRO_OFICIAL', 'Willy');
    const h = historialDe(db2, 'EXP-0001');
    expect(h.map((x) => [x.estado, x.autor])).toEqual([['QUITADA', 'Willy'], ['OBSERVADA', 'Willy'], ['CONFORME', 'Mónica']]);
  });
});
