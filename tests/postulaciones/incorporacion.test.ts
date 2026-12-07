import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, migrar, type DB } from '@/lib/db';
import { buscarProceso, crearProceso, procesoPorNomenclatura } from '@/core/cartera/db/repo';
import { crearOportunidad, obtenerOportunidad } from '@/core/postulaciones/db/repo';
import { incorporarOportunidad, incorporarRadar } from '@/core/postulaciones/engine/incorporacion';
import { filasCartera } from '@/core/cartera/vista';

const HOY = '2026-12-06';
const SIN_FERIADOS = new Set<string>();
let db: DB;
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  n = 0;
});

/** Una supervisión del radar principal: fuera de Lima y más de S/ 900 mil. */
const detectada = (x: Partial<Parameters<typeof crearOportunidad>[1]> = {}, cuando = `${HOY}T12:00:00.000Z`) =>
  crearOportunidad(
    db,
    {
      ocid: `ocds-${++n}`,
      nomenclatura: `CP CON-SM-${n}-2026-GRP-1`,
      entidad: 'GOBIERNO REGIONAL DE PASCO',
      objeto: 'SUPERVISION DE LA OBRA MEJORAMIENTO DEL HOSPITAL',
      categoria: 'services',
      region: 'PASCO',
      valor_referencial: 2_000_000,
      publicada_en: '2026-11-20',
      ...x,
    },
    cuando,
  )!;

const proceso = (id: string) => db.prepare('SELECT * FROM procesos WHERE id = ?').get(id) as Record<string, string | number | null>;
const procesoDe = (o: { id: string }) => obtenerOportunidad(db, o.id)!.proceso_id!;
const presentacion = (procesoId: string, fecha: string) =>
  db
    .prepare(
      `INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', ?, 'FICHA_SEACE', 'CONFIRMADO', 'U-1')
       ON CONFLICT (proceso_id, tipo) DO UPDATE SET fecha = excluded.fecha`,
    )
    .run(procesoId, fecha);

describe('el radar principal entra solo a la cartera', () => {
  it('cada detección del radar principal es un proceso «Por evaluar», sin que nadie pulse nada', () => {
    const o = detectada({ presentacion: '2026-12-20' });
    expect(incorporarRadar(db, HOY)).toEqual({ nuevas: 1, enlazadas: 0, cerradas: 0, presentadas: 0, sinResultado: 0, postergadas: 0 });
    const p = proceso(procesoDe(o));
    expect(p).toMatchObject({ decision: 'POR_REVISAR', origen: 'SEACE', entidad: 'GOBIERNO REGIONAL DE PASCO', familia: 'CONSULTORIA', sector: 'HOSPITALES', canal: 'NACIONAL', linea: null, creado_por: 'sistema' });
    expect(obtenerOportunidad(db, o.id)!.estado).toBe('EN_CARTERA');
    expect(filasCartera(db, HOY, SIN_FERIADOS).map((f) => [f.id, f.estado])).toEqual([[p.id, 'POR_REVISAR']]);
  });

  it('no abre una postulación: «Por evaluar» no es preparar la propuesta', () => {
    detectada();
    incorporarRadar(db, HOY);
    expect((db.prepare('SELECT COUNT(*) n FROM postulaciones').get() as { n: number }).n).toBe(0);
  });

  it('lo de fuera del radar principal no entra solo', () => {
    detectada({ valor_referencial: 450_000 });
    detectada({ valor_referencial: 100_000 });
    expect(incorporarRadar(db, HOY).nuevas).toBe(0);
    expect((db.prepare('SELECT COUNT(*) n FROM procesos').get() as { n: number }).n).toBe(0);
  });

  it('correrla dos veces no duplica nada', () => {
    detectada();
    incorporarRadar(db, HOY);
    expect(incorporarRadar(db, HOY)).toEqual({ nuevas: 0, enlazadas: 0, cerradas: 0, presentadas: 0, sinResultado: 0, postergadas: 0 });
  });

  it('si la convocatoria ya estaba en la cartera, se enlaza a ese proceso y queda el rastro', () => {
    const ya = db.transaction(() =>
      crearProceso(db, { nomenclatura: 'CP CON-SM-1-2026-GRP-1', origen: 'SEACE', linea: 'Hospitales', entidad: 'GOBIERNO REGIONAL DE PASCO' }, 'U-1'),
    )();
    const o = detectada();
    expect(incorporarRadar(db, HOY)).toMatchObject({ nuevas: 0, enlazadas: 1 });
    expect(procesoDe(o)).toBe(ya);
    expect(db.prepare(`SELECT valor_nuevo FROM historial WHERE proceso_id = ? AND campo = ?`).get(ya, `oportunidad.${o.id}`)).toEqual({ valor_nuevo: 'EN_CARTERA' });
  });

  it('el proceso del Excel que se enlaza gana el tipo, el sector y el canal que le faltaban', () => {
    const ya = db.transaction(() =>
      crearProceso(db, { nomenclatura: 'CP CON-SM-1-2026-GRP-1', origen: 'SEACE', linea: 'Hospitales', entidad: 'GOBIERNO REGIONAL DE PASCO' }, 'U-1'),
    )();
    detectada();
    incorporarRadar(db, HOY);
    expect(proceso(ya)).toMatchObject({ familia: 'CONSULTORIA', sector: 'HOSPITALES', canal: 'NACIONAL', linea: 'Hospitales' });
  });

  it('lo de Obras por Impuestos entra por su canal; la entidad privada supervisora es consultoría', () => {
    const o = detectada({ fuente: 'OXI', nomenclatura: null, objeto: 'Convocatoria del proceso de selección de la entidad privada supervisora' });
    incorporarRadar(db, HOY);
    expect(proceso(procesoDe(o))).toMatchObject({ canal: 'OXI', familia: 'CONSULTORIA' });
  });

  it('una fila del Excel sin entidad se reconoce por la nomenclatura', () => {
    const ya = db.transaction(() => crearProceso(db, { nomenclatura: 'CP CON-SM-1-2026-GRP-1', origen: 'SEACE', linea: 'Hospitales' }, 'U-1'))();
    const o = detectada();
    incorporarRadar(db, HOY);
    expect(procesoDe(o)).toBe(ya);
  });

  it('la misma nomenclatura de dos entidades distintas son dos procesos', () => {
    const a = detectada({ nomenclatura: 'LP-SM-1-2026-MDQ-1', entidad: 'MUNICIPALIDAD DISTRITAL DE QUIRUVILCA' });
    const b = detectada({ nomenclatura: 'LP-SM-1-2026-MDQ-1', entidad: 'MUNICIPALIDAD DISTRITAL DE QUINCHES' });
    expect(incorporarRadar(db, HOY).nuevas).toBe(2);
    expect(procesoDe(a)).not.toBe(procesoDe(b));
  });

  it('la misma convocatoria detectada dos veces es un solo proceso', () => {
    const a = detectada({ nomenclatura: 'CP-REPETIDA-2026' });
    const b = detectada({ nomenclatura: 'CP-REPETIDA-2026' });
    expect(incorporarRadar(db, HOY)).toMatchObject({ nuevas: 1, enlazadas: 1 });
    expect(procesoDe(a)).toBe(procesoDe(b));
  });

  it('«Llevar a la cartera» hace lo mismo con algo de fuera del radar, a nombre de quien lo pidió', () => {
    const o = detectada({ valor_referencial: 450_000 });
    const { procesoId, nueva } = incorporarOportunidad(db, o, 'U-1', HOY);
    expect(nueva).toBe(true);
    expect(proceso(procesoId)).toMatchObject({ decision: 'POR_REVISAR', creado_por: 'U-1' });
  });
});

describe('y sale sola cuando se cierra sin GBO', () => {
  it('con la señal de cierre del registro, pasa al histórico con su motivo', () => {
    const o = detectada();
    incorporarRadar(db, HOY);
    db.prepare("UPDATE oportunidades SET senal_cierre = 'BUENA_PRO' WHERE id = ?").run(o.id);
    expect(incorporarRadar(db, HOY).cerradas).toBe(1);
    const p = procesoDe(o);
    expect(proceso(p).cerrado_en).toBe(HOY);
    expect(db.prepare(`SELECT valor_nuevo FROM historial WHERE proceso_id = ? AND campo = 'cierre'`).get(p)).toEqual({
      valor_nuevo: 'Cerrada sin GBO: el registro publicó la buena pro',
    });
  });

  it('con la presentación del proceso pasada hace más de una semana; antes, no', () => {
    const o = detectada();
    incorporarRadar(db, HOY);
    const p = procesoDe(o);
    presentacion(p, '2026-11-29'); // hace 7 días: todavía en la gracia
    expect(incorporarRadar(db, HOY).cerradas).toBe(0);
    presentacion(p, '2026-11-28'); // hace 8
    expect(incorporarRadar(db, HOY).cerradas).toBe(1);
  });

  it('manda la fecha del proceso, no la de la detección: una postergación leída en la ficha la mantiene abierta', () => {
    const o = detectada({ presentacion: '2026-11-20' });
    db.prepare("UPDATE oportunidades SET vigencia = 'VIGENTE_PROBABLE' WHERE id = ?").run(o.id);
    incorporarRadar(db, '2026-11-15');
    const p = procesoDe(o);
    presentacion(p, '2026-12-15');
    expect(incorporarRadar(db, HOY).cerradas).toBe(0);
  });

  it('lo que GBO tomó no se cierra solo: de eso importa el resultado', () => {
    const enPreparacion = detectada();
    const vieja = detectada();
    incorporarRadar(db, HOY);
    db.prepare("UPDATE procesos SET decision = 'PARTICIPAR' WHERE id = ?").run(procesoDe(enPreparacion));
    db.prepare(
      `INSERT INTO postulaciones (id, proceso_id, situacion, creado_en, actualizado_en) VALUES ('POS-1', ?, 'EN_PREPARACION', '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z')`,
    ).run(procesoDe(enPreparacion));
    // Una fila que quedó con el REVISAR retirado (EVALUANDO) figura como Por evaluar.
    db.prepare("UPDATE procesos SET decision = 'EVALUANDO' WHERE id = ?").run(procesoDe(vieja));
    db.prepare("UPDATE oportunidades SET senal_cierre = 'BUENA_PRO'").run();
    incorporarRadar(db, HOY);
    expect(proceso(procesoDe(enPreparacion)).cerrado_en).toBeNull();
    // Por evaluar no es tomarla: si se cierra sin propuesta, también pasa al histórico.
    expect(proceso(procesoDe(vieja)).cerrado_en).toBe(HOY);
  });

  it('una fila del Excel que nadie tomó también sale sola', () => {
    const p = db.transaction(() => crearProceso(db, { nomenclatura: 'CP-EXCEL-1', origen: 'SEACE', linea: 'Colegios' }, 'U-1'))();
    presentacion(p, '2026-11-10');
    expect(incorporarRadar(db, HOY).cerradas).toBe(1);
  });
});

describe('la nomenclatura ya no basta sola para encontrar un proceso', () => {
  const alta = (nomenclatura: string, entidad: string | null) =>
    db.transaction(() => crearProceso(db, { nomenclatura, origen: 'SEACE', linea: 'Colegios', entidad }, 'U-1'))();

  it('con una sola, la encuentra aunque la entidad venga escrita distinto', () => {
    const p = alta('AS-SM-1-2026-MDX-1', 'MUNICIPALIDAD DISTRITAL DE ACOCHACA');
    expect(procesoPorNomenclatura(db, 'AS-SM-1-2026-MDX-1', 'Municipalidad Distrital de Acochaca')!.id).toBe(p);
    expect(procesoPorNomenclatura(db, 'AS-SM-1-2026-MDX-1')!.id).toBe(p);
  });

  it('con dos entidades, la entidad desempata; sin entidad no elige y dice cuáles son', () => {
    const a = alta('AS-SM-1-2026-MDX-1', 'MUNICIPALIDAD DISTRITAL DE ACOCHACA');
    alta('AS-SM-1-2026-MDX-1', 'MUNICIPALIDAD DISTRITAL DE APATA');
    expect(procesoPorNomenclatura(db, 'AS-SM-1-2026-MDX-1', 'MUNICIPALIDAD DISTRITAL DE ACOCHACA')!.id).toBe(a);
    expect(procesoPorNomenclatura(db, 'AS-SM-1-2026-MDX-1')).toBeUndefined();
    expect(buscarProceso(db, 'AS-SM-1-2026-MDX-1')).toEqual({
      tipo: 'VARIOS',
      entidades: ['MUNICIPALIDAD DISTRITAL DE ACOCHACA', 'MUNICIPALIDAD DISTRITAL DE APATA'],
    });
  });

  it('la de otra entidad no es ésta', () => {
    alta('AS-SM-1-2026-MDX-1', 'MUNICIPALIDAD DISTRITAL DE ACOCHACA');
    expect(buscarProceso(db, 'AS-SM-1-2026-MDX-1', 'GOBIERNO REGIONAL DE PUNO').tipo).toBe('NINGUNO');
  });

  it('la misma nomenclatura y la misma entidad no se registran dos veces, tampoco sin entidad', () => {
    alta('AS-SM-1-2026-MDX-1', 'MUNICIPALIDAD DISTRITAL DE ACOCHACA');
    expect(() => alta('AS-SM-1-2026-MDX-1', 'MUNICIPALIDAD DISTRITAL DE ACOCHACA')).toThrow(/UNIQUE/);
    alta('CP-SIN-ENTIDAD', null);
    expect(() => alta('CP-SIN-ENTIDAD', null)).toThrow(/UNIQUE/);
  });
});

describe('la migración 049', () => {
  /** Vuelve a aplicar la 049 sobre una base con datos: es como la verá la base real. */
  const reaplicar = () => {
    db.prepare(`DELETE FROM _migraciones WHERE nombre = '049_cartera_unica.sql'`).run();
    expect(migrar(db)).toEqual(['049_cartera_unica.sql']);
  };

  it('lo que el Excel dejó «EVALUANDO» por omisión vuelve a «Por evaluar»; lo que decidió una persona, no', () => {
    const omision = db.transaction(() => crearProceso(db, { nomenclatura: 'CP-1', origen: 'SEACE', linea: 'Colegios', decision: 'EVALUANDO' }, 'sistema', 'MIGRACION'))();
    const persona = db.transaction(() => crearProceso(db, { nomenclatura: 'CP-2', origen: 'SEACE', linea: 'Colegios', decision: 'EVALUANDO' }, 'U-1'))();
    db.prepare(
      `INSERT INTO historial (fecha, autor, proceso_id, campo, valor_anterior, valor_nuevo, tipo) VALUES ('2026-12-01T10:00:00Z', 'U-1', ?, 'decision', 'POR_REVISAR', 'EVALUANDO', 'EDICION')`,
    ).run(persona);
    reaplicar();
    expect(proceso(omision).decision).toBe('POR_REVISAR');
    expect(proceso(persona).decision).toBe('EVALUANDO');
    expect(db.prepare(`SELECT valor_anterior, valor_nuevo, tipo FROM historial WHERE proceso_id = ? AND campo = 'decision'`).all(omision)).toEqual([
      { valor_anterior: 'EVALUANDO', valor_nuevo: 'POR_REVISAR', tipo: 'MIGRACION' },
    ]);
  });

  it('reconstruir la tabla no borra en cascada los planteles ni los postores', () => {
    const p = db.transaction(() => crearProceso(db, { nomenclatura: 'CP-1', origen: 'SEACE', linea: 'Colegios' }, 'U-1'))();
    db.prepare(`INSERT INTO rep_empresas (id, nombre, creado_en) VALUES ('EMP-0001', 'CONSORCIO PRUEBA', '2026-11-01')`).run();
    db.prepare(`INSERT INTO candidatos_postor (proceso_id, empresa_id, creado_en) VALUES (?, 'EMP-0001', '2026-11-01')`).run(p);
    db.prepare(`INSERT INTO planteles (id, proceso_id, nombre, creado_en) VALUES ('PLA-0001', ?, 'Plantel', '2026-11-01')`).run(p);
    reaplicar();
    expect((db.prepare('SELECT COUNT(*) n FROM candidatos_postor').get() as { n: number }).n).toBe(1);
    expect((db.prepare('SELECT COUNT(*) n FROM planteles').get() as { n: number }).n).toBe(1);
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
  });
});
