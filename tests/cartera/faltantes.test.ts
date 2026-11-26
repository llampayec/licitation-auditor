import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { veredictoDe, veredictos } from '@/core/cartera/faltantes';

let db: DB;
const U = 'u-monica';
const HOY = '2026-11-19';
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
  n = 0;
});

/** Una convocatoria del SEACE con su fecha de presentación por delante. */
function convocatoria(presentacion: string | null = '2026-11-24'): string {
  const id = db.transaction(() =>
    crearProceso(db, { nomenclatura: `CP-${++n}-2026`, origen: 'SEACE', linea: 'CARRETERAS', objeto: 'SUPERVISIÓN DE LA OBRA' }, U),
  )();
  if (presentacion) {
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', ?, 'SEACE', 'CONFIRMADO', 'sistema')`).run(id, presentacion);
  }
  db.prepare('UPDATE procesos SET ultima_revision_ficha = ? WHERE id = ?').run('2026-11-19T09:00:00Z', id);
  return id;
}

const postular = (id: string) => {
  db.prepare("UPDATE procesos SET decision = 'PARTICIPAR' WHERE id = ?").run(id);
  sincronizarPostulacion(db, id, { autor: U });
};

const conPostor = (id: string) => {
  db.prepare(`INSERT INTO rep_empresas (id, nombre, creado_en) VALUES ('EMP-0001', 'CONSORCIO PRUEBA', '2026-11-01')`).run();
  db.prepare(`INSERT INTO candidatos_postor (proceso_id, empresa_id, estado, creado_en) VALUES (?, 'EMP-0001', 'CONFIRMADO', '2026-11-01')`).run(id);
};

const conPlantel = (id: string, cubiertos: number, porCubrir: number) => {
  db.prepare(`INSERT INTO planteles (id, proceso_id, nombre, creado_en) VALUES ('PLA-0001', ?, 'Plantel', '2026-11-01')`).run(id);
  db.prepare(`INSERT INTO rep_profesionales (id, nombres, creado_en) VALUES ('PRF-0001', 'Juan Pérez', '2026-11-01')`).run();
  let i = 0;
  for (let k = 0; k < cubiertos; k++)
    db.prepare(`INSERT INTO plantel_filas (id, plantel_id, orden, cargo, profesional_id) VALUES (?, 'PLA-0001', ?, 'Jefe de supervisión', 'PRF-0001')`).run(`PLF-${++i}`, i);
  for (let k = 0; k < porCubrir; k++)
    db.prepare(`INSERT INTO plantel_filas (id, plantel_id, orden, cargo) VALUES (?, 'PLA-0001', ?, 'Especialista')`).run(`PLF-${++i}`, i);
};

const hechasTodas = (id: string) => db.prepare(`UPDATE actividades SET hecha_en = '2026-11-18T10:00:00Z' WHERE paso_id IN (SELECT pp.id FROM pasos_postulacion pp JOIN postulaciones po ON po.id = pp.postulacion_id WHERE po.proceso_id = ?)`).run(id);

const claves = (id: string) => veredictoDe(db, id, HOY).faltantes.map((f) => f.clave);

describe('qué le falta a una convocatoria', () => {
  it('sin decidir: lo primero es decidir, y lo dice en una frase', () => {
    const p = convocatoria();
    const v = veredictoDe(db, p, HOY);
    expect(v.faltantes[0]!.clave).toBe('DECIDIR');
    expect(v.siguiente!.accion).toBe('Decidir si se postula');
    expect(v.texto).toBe('Decidir si se postula, elegir con quién se presenta, asignar responsable y una cosa más.');
  });

  it('encadena hasta tres y resume el resto', () => {
    const p = convocatoria();
    postular(p); // suma las tareas del expediente
    const v = veredictoDe(db, p, HOY);
    expect(v.faltantes.length).toBeGreaterThan(3);
    expect(v.texto).toMatch(/ y (una cosa|\d+ cosas) más\.$/);
  });

  it('el orden es el del trabajo: primero con quién, después quién la lleva, al final el expediente', () => {
    const p = convocatoria();
    postular(p);
    const c = claves(p);
    expect(c.indexOf('POSTOR')).toBeLessThan(c.indexOf('RESPONSABLE'));
    expect(c.indexOf('RESPONSABLE')).toBeLessThan(c.indexOf('PLANTEL'));
    expect(c.indexOf('PLANTEL')).toBeLessThan(c.indexOf('EXPEDIENTE'));
  });

  it('cuando ya está todo resuelto no le falta nada', () => {
    const p = convocatoria();
    postular(p);
    conPostor(p);
    conPlantel(p, 3, 0);
    hechasTodas(p);
    db.prepare('UPDATE procesos SET responsable_id = ? WHERE id = ?').run(U, p);
    const v = veredictoDe(db, p, HOY);
    expect(v.faltantes).toEqual([]);
    expect(v.texto).toBeNull();
    expect(v.siguiente).toBeNull();
  });

  it('cuenta los puestos del plantel que siguen sin cubrir', () => {
    const p = convocatoria();
    postular(p);
    conPlantel(p, 2, 3);
    const f = veredictoDe(db, p, HOY).faltantes.find((x) => x.clave === 'PLANTEL')!;
    expect(f.frase).toBe('cubrir 3 puestos del plantel');
  });

  it('el botón principal es el primero que impide presentar, no el primero de la lista', () => {
    const p = convocatoria();
    postular(p);
    conPostor(p);
    conPlantel(p, 2, 0);
    hechasTodas(p);
    // Solo queda el responsable, que no bloquea: igual es lo único que hay para hacer.
    const v = veredictoDe(db, p, HOY);
    expect(v.faltantes.map((x) => x.clave)).toEqual(['RESPONSABLE']);
    expect(v.siguiente!.clave).toBe('RESPONSABLE');
  });
});

describe('lista para presentar', () => {
  it('con cosas que bloquean, no está lista y las señala aparte', () => {
    const p = convocatoria();
    postular(p);
    const v = veredictoDe(db, p, HOY);
    expect(v.listo).toBe(false);
    expect(v.bloqueantes.map((f) => f.clave)).toContain('POSTOR');
    // El responsable falta, pero no impide presentar.
    expect(v.bloqueantes.map((f) => f.clave)).not.toContain('RESPONSABLE');
  });

  it('cuando lo único que falta no bloquea, queda lista para presentar', () => {
    const p = convocatoria();
    postular(p);
    conPostor(p);
    conPlantel(p, 2, 0);
    hechasTodas(p);
    const v = veredictoDe(db, p, HOY);
    expect(v.faltantes.map((f) => f.clave)).toEqual(['RESPONSABLE']);
    expect(v.listo).toBe(true);
    expect(v.bloqueantes).toEqual([]);
  });

  it('sin nada pendiente también está lista', () => {
    const p = convocatoria();
    postular(p);
    conPostor(p);
    conPlantel(p, 2, 0);
    hechasTodas(p);
    db.prepare('UPDATE procesos SET responsable_id = ? WHERE id = ?').run(U, p);
    expect(veredictoDe(db, p, HOY).listo).toBe(true);
  });
});

describe('cuando no hay nada que hacer', () => {
  it('elevada al OECE: no pide tareas y explica por qué', () => {
    const p = convocatoria();
    postular(p);
    db.prepare(
      `INSERT INTO acciones_seace (proceso_id, categoria, fecha, accion, leida_en, autor) VALUES (?, 'ELEVACION', '2026-11-16', 'Elevacion de observaciones', '2026-11-19T09:00:00Z', 'sistema')`,
    ).run(p);
    const v = veredictoDe(db, p, HOY);
    expect(v.faltantes).toEqual([]);
    expect(v.enSuspenso).toBe(true);
    expect(v.advertencias[0]).toContain('elevada al OECE');
    expect(v.advertencias[0]).toContain('16/11');
  });

  it('descartada o cerrada: silencio', () => {
    const p = convocatoria();
    db.prepare("UPDATE procesos SET decision = 'DESCARTADO' WHERE id = ?").run(p);
    expect(veredictoDe(db, p, HOY).texto).toBeNull();
  });

  it('ya presentada: se espera la buena pro y no se pide nada', () => {
    const p = convocatoria();
    postular(p);
    db.prepare("UPDATE postulaciones SET situacion = 'PRESENTADA' WHERE proceso_id = ?").run(p);
    expect(veredictoDe(db, p, HOY).faltantes).toEqual([]);
  });
});

describe('cuando la fecha ya pasó', () => {
  it('recién vencida sin decidir: sigue a la vista una semana, por si la fecha está mal', () => {
    const p = convocatoria('2026-11-17');
    const v = veredictoDe(db, p, HOY);
    expect(v.faltantes.map((f) => f.clave)).toEqual(['VERIFICAR_VENCIDA']);
    expect(v.bloqueantes).toEqual([]);
    expect(v.advertencias[0]).toContain('hace 2 días');
    expect(v.advertencias[0]).toContain('Si la fecha está mal');
  });

  it('pasada la semana de gracia ya no pide nada: el tren salió', () => {
    const p = convocatoria('2026-11-10');
    const v = veredictoDe(db, p, HOY);
    expect(v.faltantes).toEqual([]);
    expect(v.enSuspenso).toBe(true);
    expect(v.advertencias[0]).toContain('ya no se puede postular');
  });

  it('sin haber decidido postular, no pide nada: el tren ya salió', () => {
    const p = convocatoria('2025-11-17');
    const v = veredictoDe(db, p, HOY);
    expect(v.faltantes).toEqual([]);
    expect(v.texto).toBeNull();
    expect(v.enSuspenso).toBe(true);
    expect(v.advertencias[0]).toContain('ya no se puede postular');
  });

  it('lo único que importa es si se presentó o no', () => {
    const p = convocatoria('2026-11-17');
    postular(p);
    const v = veredictoDe(db, p, HOY);
    expect(v.faltantes.map((f) => f.clave)).toEqual(['CONFIRMAR_PRESENTACION']);
    expect(v.texto).toBe('Confirmar si se presentó.');
  });
});

describe('las fechas', () => {
  it('nunca revisada en el SEACE: lo pide, y no bloquea', () => {
    const p = convocatoria();
    db.prepare('UPDATE procesos SET ultima_revision_ficha = NULL WHERE id = ?').run(p);
    const f = veredictoDe(db, p, HOY).faltantes.find((x) => x.clave === 'REVISAR_SEACE')!;
    expect(f.bloquea).toBe(false);
  });

  it('revisada pero con el cronograma movido: pide confirmarlas', () => {
    const p = convocatoria();
    db.prepare("UPDATE procesos SET cambio_cronograma_en = '2026-11-19' WHERE id = ?").run(p);
    expect(claves(p)).toContain('CONFIRMAR_FECHAS');
  });

  it('las fechas van al final de la frase, después del trabajo', () => {
    const p = convocatoria();
    db.prepare("UPDATE procesos SET cambio_cronograma_en = '2026-11-19' WHERE id = ?").run(p);
    const c = claves(p);
    expect(c[c.length - 1]).toBe('CONFIRMAR_FECHAS');
  });
});

describe('varios veredictos de una vez', () => {
  it('devuelve uno por convocatoria pedida', () => {
    const a = convocatoria();
    const b = convocatoria();
    const r = veredictos(db, [a, b], HOY);
    expect(r.size).toBe(2);
    expect(r.get(a)!.texto).not.toBeNull();
  });
});
