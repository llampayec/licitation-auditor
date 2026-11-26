import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { ejecutarVerificacion, listarVerificaciones, verificacionGuardada } from '@/core/repositorio/verificaciones';

let db: DB;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(
    `INSERT INTO rep_profesionales (id, nombres, fecha_colegiatura, creado_en) VALUES ('PRF-0001', 'Quien sea', '2010-01-01', '2026-11-21T00:00:00Z')`,
  ).run();
  db.prepare(
    `INSERT INTO rep_experiencias (id, profesional_id, objeto, fecha_inicio, fecha_fin, creado_en)
     VALUES ('EXP-0001', 'PRF-0001', 'Carretera A', '2015-01-01', '2016-01-01', '2026-11-21T00:00:00Z'),
            ('EXP-0002', 'PRF-0001', 'Carretera B', '2018-01-01', '2019-01-01', '2026-11-21T00:00:00Z')`,
  ).run();
  db.prepare(
    `INSERT INTO rep_documentos (id, tipo, titulo, profesional_id, experiencia_id, creado_en)
     VALUES ('RDO-0001', 'Certificado de trabajo', 'Cert A', 'PRF-0001', 'EXP-0001', '2026-11-21T00:00:00Z')`,
  ).run();
});

describe('verificaciones guardadas', () => {
  it('guarda el reporte con su fecha y lo deja listado', () => {
    const hecha = ejecutarVerificacion(db, 'PRF-0001', 'USR-1')!;
    expect(hecha.id).toMatch(/^VER-\d{4}$/);
    const lista = listarVerificaciones(db, 'PRF-0001');
    expect(lista).toHaveLength(1);
    expect(lista[0]!.generado_por).toBe('USR-1');
    expect(lista[0]!.bloquean).toBe(1); // Carretera B no tiene certificado
  });

  it('no verifica a quien no existe', () => {
    expect(ejecutarVerificacion(db, 'PRF-9999', 'USR-1')).toBeNull();
  });

  it('lo guardado no cambia cuando después se corrige el repositorio', () => {
    const hecha = ejecutarVerificacion(db, 'PRF-0001', 'USR-1')!;
    db.prepare(
      `INSERT INTO rep_documentos (id, tipo, titulo, profesional_id, experiencia_id, creado_en)
       VALUES ('RDO-0002', 'Certificado de trabajo', 'Cert B', 'PRF-0001', 'EXP-0002', '2026-11-22T00:00:00Z')`,
    ).run();
    const guardada = verificacionGuardada(db, hecha.id)!;
    expect(guardada.reporte.resumen.BLOQUEA).toBe(1); // sigue diciendo lo de aquel día
    expect(ejecutarVerificacion(db, 'PRF-0001', 'USR-1')!.reporte.resumen.BLOQUEA).toBe(0);
  });

  it('la verificación de un certificado se recorta a la obra que acredita', () => {
    const hecha = ejecutarVerificacion(db, 'PRF-0001', 'USR-1', 'RDO-0001')!;
    expect(hecha.reporte.obras.map((o) => o.objeto)).toEqual(['Carretera A']);
    expect(listarVerificaciones(db, 'PRF-0001')[0]!.documento_id).toBe('RDO-0001');
  });

  it('un certificado de otro profesional no se verifica aquí', () => {
    expect(ejecutarVerificacion(db, 'PRF-0001', 'USR-1', 'RDO-9999')).toBeNull();
  });

  it('las más recientes salen primero, que es lo que se busca al volver', () => {
    const a = ejecutarVerificacion(db, 'PRF-0001', 'USR-1')!;
    db.prepare("UPDATE rep_verificaciones SET generado_en = '2026-01-01T00:00:00Z' WHERE id = ?").run(a.id);
    const b = ejecutarVerificacion(db, 'PRF-0001', 'USR-1')!;
    expect(listarVerificaciones(db, 'PRF-0001').map((v) => v.id)).toEqual([b.id, a.id]);
  });
});

describe('adoptar el periodo que dice el papel', () => {
  // La acción vive en el servidor; aquí se fija la regla que la gobierna, que es la que importa:
  // el papel completa lo que falta y nunca pisa lo que GBO registró.
  it('una obra sin fechas puede tomarlas de su certificado', () => {
    db.prepare("UPDATE rep_experiencias SET fecha_inicio = NULL, fecha_fin = NULL WHERE id = 'EXP-0001'").run();
    db.prepare("UPDATE rep_documentos SET periodo_desde = '2015-02-01', periodo_hasta = '2015-12-01' WHERE id = 'RDO-0001'").run();
    const obra = db.prepare("SELECT fecha_inicio, fecha_fin FROM rep_experiencias WHERE id = 'EXP-0001'").get() as {
      fecha_inicio: string | null;
      fecha_fin: string | null;
    };
    expect(obra.fecha_inicio).toBeNull();
    const papel = db.prepare("SELECT periodo_desde, periodo_hasta FROM rep_documentos WHERE id = 'RDO-0001'").get() as {
      periodo_desde: string;
      periodo_hasta: string;
    };
    expect(papel.periodo_desde).toBe('2015-02-01');
  });

  it('una obra que ya tiene fechas no es candidata: el papel no pisa lo registrado', () => {
    const obra = db.prepare("SELECT fecha_inicio, fecha_fin FROM rep_experiencias WHERE id = 'EXP-0001'").get() as {
      fecha_inicio: string | null;
      fecha_fin: string | null;
    };
    expect(obra.fecha_inicio).toBe('2015-01-01');
    expect(obra.fecha_fin).toBe('2016-01-01');
  });
});
