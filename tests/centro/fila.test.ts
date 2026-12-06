import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { fila } from '@/core/centro/fila';
import { porAnotar, porRevisar } from '@/core/centro/hoy';
import { accionInmediata, filasCartera } from '@/core/cartera/vista';

let db: DB;
const U = 'u-monica';
let n = 0;
const HOY = '2026-11-20';
const SIN_FERIADOS: ReadonlySet<string> = new Set();

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
  n = 0;
});

function convocatoria(hitos: { presentacion?: string; buenaPro?: string } = {}): string {
  const id = db.transaction(() =>
    crearProceso(db, { nomenclatura: `CP-${++n}-2026`, origen: 'SEACE', linea: 'COLEGIOS', objeto: 'MEJORAMIENTO' }, U),
  )();
  db.prepare('UPDATE procesos SET valor_referencial = 1000000 WHERE id = ?').run(id);
  const hito = db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, ?, ?, 'SEACE', 'CONFIRMADO', 'sistema')`);
  if (hitos.presentacion) hito.run(id, 'PRESENTACION', hitos.presentacion);
  if (hitos.buenaPro) hito.run(id, 'BUENA_PRO', hitos.buenaPro);
  return id;
}

function presentada(buenaPro: string, resultado: string | null): string {
  const id = convocatoria({ presentacion: '2026-09-01', buenaPro });
  db.prepare("UPDATE procesos SET decision = 'PRESENTADO' WHERE id = ?").run(id);
  db.prepare(
    `INSERT INTO postulaciones (id, proceso_id, situacion, resultado, creado_en, actualizado_en)
     VALUES (?, ?, 'PRESENTADA', ?, '2026-09-02T10:00:00Z', '2026-09-02T10:00:00Z')`,
  ).run(`POS-${n}`, id, resultado);
  return id;
}

const deLaCartera = (id: string) => filasCartera(db, HOY, SIN_FERIADOS).find((f) => f.id === id)!;

/** Alguien la marcó REVISAR: desde ahí pide cosas. Una «Por evaluar» no pide nada. */
const enRevision = (id: string) => {
  db.prepare("UPDATE procesos SET decision = 'EVALUANDO' WHERE id = ?").run(id);
  return id;
};

describe('la fila de decidir', () => {
  it('toma las que no tienen decisión y todavía no vencen', () => {
    convocatoria({ presentacion: '2026-12-10' });
    const f = fila(db, 'decidir', HOY, SIN_FERIADOS);
    expect(f.total).toBe(1);
    expect(f.pendientes[0]!.presentacion).toBe('2026-12-10');
  });

  it('una ya descartada no vuelve a la fila', () => {
    const id = convocatoria({ presentacion: '2026-12-10' });
    db.prepare("UPDATE procesos SET decision = 'DESCARTADO' WHERE id = ?").run(id);
    expect(fila(db, 'decidir', HOY, SIN_FERIADOS).total).toBe(0);
  });

  it('trae lo necesario para decidir sin abrir la ficha', () => {
    convocatoria({ presentacion: '2026-12-10' });
    const c = fila(db, 'decidir', HOY, SIN_FERIADOS).pendientes[0]!;
    expect(c.valor).toBe(1_000_000);
    expect(c.nomenclatura).toBe('CP-1-2026');
    expect(c.faltan).toBeGreaterThan(0);
  });

  it('se explica sola', () => {
    const f = fila(db, 'decidir', HOY, SIN_FERIADOS);
    expect(f.verbo).toBe('Decidir');
    expect(f.explicacion.length).toBeGreaterThan(20);
  });
});

describe('qué convocatorias piden una acción inmediata', () => {
  it('una presentada cuya buena pro ya pasó: falta anotar el resultado', () => {
    const id = presentada('2026-07-03', null);
    expect(accionInmediata(deLaCartera(id), HOY)!.clave).toBe('RESULTADO');
  });

  it('la que todavía no llega a su buena pro no pide nada', () => {
    const id = presentada('2026-12-15', null);
    expect(accionInmediata(deLaCartera(id), HOY)).toBeNull();
  });

  it('la que ya tiene resultado no pide nada', () => {
    const id = presentada('2026-07-03', 'GANO');
    expect(accionInmediata(deLaCartera(id), HOY)).toBeNull();
  });

  it('una abierta que nadie miró hoy pide que se revise la ficha', () => {
    const id = enRevision(convocatoria({ presentacion: '2026-12-10' }));
    expect(accionInmediata(deLaCartera(id), HOY)!.clave).toBe('REVISAR');
  });

  it('revisada hoy, la misma convocatoria no pide nada', () => {
    const id = convocatoria({ presentacion: '2026-12-10' });
    db.prepare('UPDATE procesos SET ultima_revision_ficha = ? WHERE id = ?').run(`${HOY}T09:00:00Z`, id);
    expect(accionInmediata(deLaCartera(id), HOY)).toBeNull();
  });

  it('una ya vencida no pide revisar la ficha: pide decidir qué pasó con ella', () => {
    const id = enRevision(convocatoria({ presentacion: '2026-11-18' }));
    expect(accionInmediata(deLaCartera(id), HOY)!.clave).toBe('VENCIO');
  });

  it('una «Por evaluar» no pide nada: ni mirar la ficha, ni decidir antes de que venza, ni el cronograma', () => {
    const abierta = convocatoria({ presentacion: '2026-12-10' });
    const vencida = convocatoria({ presentacion: '2026-11-18' });
    db.prepare("UPDATE procesos SET cambio_cronograma_en = '2026-11-19' WHERE id = ?").run(abierta);
    expect(accionInmediata(deLaCartera(abierta), HOY)).toBeNull();
    expect(accionInmediata(deLaCartera(vencida), HOY)).toBeNull();
    expect(deLaCartera(vencida).incidencia).toContain('Pasa sola al histórico');
  });

  it('ninguna acción da por hecho que se postula: solo dice qué pasó y qué mirar', () => {
    const id = presentada('2026-07-03', null);
    const a = accionInmediata(deLaCartera(id), HOY)!;
    expect(a.que.length).toBeGreaterThan(5);
    expect(a.siguiente.length).toBeGreaterThan(5);
  });
});

describe('el tablero y la cartera no se contradicen', () => {
  it('una vencida a la que además le movieron el cronograma cuenta como vencida, no como cronograma', () => {
    const id = enRevision(convocatoria({ presentacion: '2026-11-18' }));
    db.prepare("UPDATE procesos SET cambio_cronograma_en = '2026-11-19' WHERE id = ?").run(id);
    expect(accionInmediata(deLaCartera(id), HOY)!.clave).toBe('VENCIO');
  });

  it('con el cronograma movido y la fecha por delante, sí es cosa del cronograma', () => {
    const id = enRevision(convocatoria({ presentacion: '2026-12-10' }));
    db.prepare("UPDATE procesos SET cambio_cronograma_en = '2026-11-19' WHERE id = ?").run(id);
    expect(accionInmediata(deLaCartera(id), HOY)!.clave).toBe('CRONOGRAMA');
  });
});

describe('la cola de fichas por revisar del tablero', () => {
  it('la más próxima va primero', () => {
    convocatoria({ presentacion: '2026-12-10' });
    convocatoria({ presentacion: '2026-11-25' });
    expect(porRevisar(db, HOY).map((x) => x.fecha)).toEqual(['2026-11-25', '2026-12-10']);
  });

  it('muestra cinco: el resto espera su turno', () => {
    for (let i = 0; i < 8; i++) convocatoria({ presentacion: `2026-12-0${i + 1}` });
    expect(porRevisar(db, HOY)).toHaveLength(5);
  });

  it('una revisada hoy sale de la cola', () => {
    const id = convocatoria({ presentacion: '2026-12-10' });
    expect(porRevisar(db, HOY)).toHaveLength(1);
    db.prepare('UPDATE procesos SET ultima_revision_ficha = ? WHERE id = ?').run(`${HOY}T10:00:00Z`, id);
    expect(porRevisar(db, HOY)).toHaveLength(0);
  });

  it('una ya vencida no está en la cola: no hay ficha que mirar para hoy', () => {
    convocatoria({ presentacion: '2026-11-18' });
    expect(porRevisar(db, HOY)).toHaveLength(0);
  });

  it('trae lo necesario para abrirla sin entrar', () => {
    convocatoria({ presentacion: '2026-12-10' });
    const c = porRevisar(db, HOY)[0]!;
    expect(c.nomenclatura).toBe('CP-1-2026');
    expect(c.valor).toBe(1_000_000);
  });
});

describe('la cola de buenas pro por anotar', () => {
  it('la más vieja primero: es la que lleva más tiempo sin respuesta', () => {
    presentada('2026-09-09', null);
    presentada('2026-07-03', null);
    expect(porAnotar(db, HOY).map((x) => x.fecha)).toEqual(['2026-07-03', '2026-09-09']);
  });

  it('la que todavía no llega a su buena pro no está', () => {
    presentada('2026-12-15', null);
    expect(porAnotar(db, HOY)).toHaveLength(0);
  });

  it('la que ya tiene resultado sale de la cola', () => {
    presentada('2026-07-03', 'GANO');
    expect(porAnotar(db, HOY)).toHaveLength(0);
  });
});
