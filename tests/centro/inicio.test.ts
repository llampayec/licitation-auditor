import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { detectadas, detectadasEntre, enPreparacion, motivoUtil, notificaciones, presentaciones, rangoDe } from '@/core/centro/inicio';
import { incorporarRadar } from '@/core/postulaciones/engine/incorporacion';

let db: DB;
const U = 'u-monica';
const OTRA = 'u-johvany';
const HOY = '2026-11-20';
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'j@gbo.pe', 'Johvany', 'x', 'USUARIO')`).run(OTRA);
  n = 0;
});

const feriados = () => leerConfiguracion(db).feriadosSet;

function convocatoria(hitos: Record<string, string> = {}, monto: number | null = 2_000_000): string {
  const id = db.transaction(() =>
    crearProceso(db, { nomenclatura: `CP-${++n}-2026`, origen: 'SEACE', linea: 'CARRETERAS', objeto: `SUPERVISIÓN DE LA OBRA ${n}` }, U),
  )();
  db.prepare('UPDATE procesos SET valor_referencial = ?, ultima_revision_ficha = ? WHERE id = ?').run(monto, '2026-11-20T09:00:00Z', id);
  for (const [tipo, fecha] of Object.entries(hitos)) {
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, ?, ?, 'SEACE', 'CONFIRMADO', 'sistema')`).run(id, tipo, fecha);
  }
  return id;
}

const postular = (id: string) => {
  db.prepare("UPDATE procesos SET decision = 'PARTICIPAR' WHERE id = ?").run(id);
  sincronizarPostulacion(db, id, { autor: U });
};
const presentar = (id: string) => {
  postular(id);
  db.prepare("UPDATE procesos SET decision = 'PRESENTADO' WHERE id = ?").run(id);
  db.prepare("UPDATE postulaciones SET situacion = 'PRESENTADA' WHERE proceso_id = ?").run(id);
};

function anota(proceso: string, campo: string, antes: string | null, ahora: string | null, tipo: string, autor: string, fecha = '2026-11-20T10:00:00.000Z') {
  db.prepare(`INSERT INTO historial (proceso_id, campo, valor_anterior, valor_nuevo, tipo, fecha, autor) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(proceso, campo, antes, ahora, tipo, fecha, autor);
}

/** Mueve una fecha como lo hace el sistema: deja el hito en su valor nuevo y la línea en el historial. */
function mueve(proceso: string, tipo: string, antes: string | null, ahora: string, fecha = '2026-11-20T10:00:00.000Z', autor = 'sistema') {
  db.prepare(
    `INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, ?, ?, 'SEACE', 'CONFIRMADO', 'sistema')
     ON CONFLICT (proceso_id, tipo) DO UPDATE SET fecha = excluded.fecha`,
  ).run(proceso, tipo, ahora);
  anota(proceso, `hito.${tipo}`, antes, ahora, 'CAMBIO', autor, fecha);
}

let o = 0;
function oportunidad(campos: Record<string, string | number | null> = {}): string {
  const id = `OPO-${String(++o).padStart(4, '0')}`;
  const f: Record<string, string | number | null> = {
    id, ocid: `ocds-${id}`, nomenclatura: `CP-CON-${o}-2026`, entidad: 'GOBIERNO REGIONAL', objeto: `SUPERVISIÓN DE LA OBRA ${o}`,
    valor_referencial: 3_000_000, moneda: 'PEN', detectada_en: '2026-11-15T12:00:00.000Z', estado: 'NUEVA', fuente: 'SEACE',
    tramo: 'PRINCIPAL', rol: 'CONSULTORIA', vigencia: 'VIGENTE_PROBABLE', ...campos,
  };
  const cols = Object.keys(f);
  db.prepare(`INSERT INTO oportunidades (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...Object.values(f));
  return id;
}

/** Una acción del SEACE como la anota la extensión: `leida_en` es cuándo la vio la plataforma. */
let a = 0;
function accion(proceso: string, categoria: string, texto: string, publicada: string | null = '2026-11-19 10:00:00', leida = '2026-11-20T10:00:00.000Z', motivo: string | null = null) {
  db.prepare(`INSERT INTO acciones_seace (proceso_id, nro, accion, fecha, motivo, categoria, leida_en, autor) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
    proceso, ++a, texto, publicada, motivo, categoria, leida, U,
  );
}

describe('las presentaciones del período', () => {
  it('14 días si no se pide otra cosa; 7 y 30 son las otras opciones', () => {
    expect(rangoDe(undefined)).toBe(14);
    expect(rangoDe('7')).toBe(7);
    expect(rangoDe('30')).toBe(30);
    expect(rangoDe('90')).toBe(14);
  });

  it('el filtro decide qué entra: hoy incluido, hasta hoy más el período', () => {
    convocatoria({ PRESENTACION: '2026-11-20' });
    convocatoria({ PRESENTACION: '2026-11-27' });
    convocatoria({ PRESENTACION: '2026-11-30' });
    convocatoria({ PRESENTACION: '2026-12-15' });
    convocatoria({ PRESENTACION: '2026-11-19' });
    expect(presentaciones(db, HOY, 7).filas.map((f) => f.fecha)).toEqual(['2026-11-20', '2026-11-27']);
    expect(presentaciones(db, HOY, 14).filas.map((f) => f.fecha)).toEqual(['2026-11-20', '2026-11-27', '2026-11-30']);
    expect(presentaciones(db, HOY, 30).filas).toHaveLength(4);
  });

  it('lo que el radar trajo a la cartera está como «Por evaluar»; lo de fuera del radar, no está', () => {
    oportunidad({ presentacion: '2026-11-26', ficha_leida_en: '2026-11-19T10:00:00.000Z' });
    oportunidad();
    oportunidad({ tramo: 'FUERA_DE_SEGUIMIENTO', presentacion: '2026-11-26' });
    oportunidad({ fuente: 'OXI', tramo: null });
    incorporarRadar(db, HOY);
    const p = presentaciones(db, HOY);
    expect(p.filas).toHaveLength(1);
    expect(p.filas[0]).toMatchObject({ estado: 'POR_REVISAR', revisadaEn: '2026-11-19T10:00:00.000Z', fecha: '2026-11-26' });
    expect(p.filas[0]!.href).toMatch(/^\/convocatorias\/PRO-/);
    expect(p.sinFecha).toEqual({ seace: 1, otras: 1 });
  });

  it('una fila vieja marcada REVISAR se cuenta como Por evaluar, igual que en la cartera', () => {
    const revisar = convocatoria({ PRESENTACION: '2026-11-25' });
    db.prepare("UPDATE procesos SET decision = 'EVALUANDO' WHERE id = ?").run(revisar);
    convocatoria({ PRESENTACION: '2026-11-25' });
    expect(presentaciones(db, HOY).filas.map((f) => f.estado)).toEqual(['POR_REVISAR', 'POR_REVISAR']);
  });

  it('el mismo día, primero lo que se prepara y después el monto mayor', () => {
    const grande = convocatoria({ PRESENTACION: '2026-11-25' }, 30_000_000);
    const chica = convocatoria({ PRESENTACION: '2026-11-25' }, 1_500_000);
    const nuestra = convocatoria({ PRESENTACION: '2026-11-25' }, 1_100_000);
    postular(nuestra);
    const p = presentaciones(db, HOY);
    expect(p.filas.map((f) => f.clave)).toEqual([nuestra, grande, chica]);
    expect(p.filas.map((f) => f.estado)).toEqual(['PREPARANDO', 'POR_REVISAR', 'POR_REVISAR']);
  });

  it('trae la última revisión de la ficha y si está elevada', () => {
    const p = convocatoria({ PRESENTACION: '2026-11-25' });
    accion(p, 'ELEVACION', 'Elevacion de observaciones ante el OSCE', '2026-11-18 11:00:00');
    expect(presentaciones(db, HOY).filas[0]).toMatchObject({ revisadaEn: '2026-11-20T09:00:00Z', elevadaEl: '2026-11-18 11:00:00' });
  });

  it('una presentada ya no vence; una descartada o cerrada, tampoco', () => {
    presentar(convocatoria({ PRESENTACION: '2026-11-25' }));
    const d = convocatoria({ PRESENTACION: '2026-11-25' });
    db.prepare("UPDATE procesos SET decision = 'DESCARTADO' WHERE id = ?").run(d);
    const c = convocatoria({ PRESENTACION: '2026-11-25' });
    db.prepare("UPDATE procesos SET cerrado_en = '2026-11-19' WHERE id = ?").run(c);
    expect(presentaciones(db, HOY).filas).toHaveLength(0);
  });

  it('lo que no tiene fecha no se calla: se cuenta', () => {
    convocatoria();
    convocatoria({ PRESENTACION: 'NO SE INTEGRA' });
    presentar(convocatoria());
    const p = presentaciones(db, HOY);
    expect(p.filas).toHaveLength(0);
    expect(p.sinFecha).toEqual({ seace: 2, otras: 0 });
  });
});

describe('en preparación', () => {
  it('cuenta y suma; las sin monto, las de otra moneda y las de fecha pasada se dicen aparte', () => {
    postular(convocatoria({ PRESENTACION: '2026-11-18' }, 2_000_000));
    postular(convocatoria({ PRESENTACION: '2026-11-25' }, 3_000_000));
    postular(convocatoria({}, null));
    const dolares = convocatoria({}, 500_000);
    db.prepare("UPDATE procesos SET moneda = 'USD' WHERE id = ?").run(dolares);
    postular(dolares);
    convocatoria({}, 9_000_000);
    const prep = enPreparacion(db, HOY);
    expect(prep).toMatchObject({ n: 4, monto: 5_000_000, sinMonto: 1, otraMoneda: 1, fechaPasada: { elevadas: 0, porPasar: 1 } });
    // La franja: sólo las de soles con monto, la mayor primero, y suman lo mismo que la cifra.
    expect(prep.partes.map((x) => x.monto)).toEqual([3_000_000, 2_000_000]);
  });
});

describe('detectadas', () => {
  it('cuenta por el día de Lima lo que entró a la cartera: el radar principal, no lo complementario', () => {
    oportunidad({ detectada_en: '2026-11-20T06:00:00.000Z' });
    oportunidad({ detectada_en: '2026-11-21T03:00:00.000Z' });
    // Las 4 de la mañana en UTC son las 11 de la noche del día anterior en Lima.
    oportunidad({ detectada_en: '2026-11-20T04:00:00.000Z' });
    oportunidad({ detectada_en: '2026-11-15T12:00:00.000Z' });
    oportunidad({ detectada_en: '2026-11-20T12:00:00.000Z', tramo: 'COMPLEMENTARIO' });
    incorporarRadar(db, HOY);
    const d = detectadas(db, HOY);
    expect(d).toMatchObject({ hoy: 2, ayer: 1, semana: 4 });
    // Los siete días, con los vacíos, y suman la cifra de la semana.
    expect(d.porDia.map((x) => x.n)).toEqual([0, 1, 0, 0, 0, 1, 2]);
    expect(d.porDia[6]!.dia).toBe(HOY);
  });

  it('la misma convocatoria detectada dos veces cuenta una, el día de la primera', () => {
    oportunidad({ detectada_en: '2026-11-19T12:00:00.000Z', nomenclatura: 'CP-REPETIDA-2026', ocid: 'ocds-repetida' });
    oportunidad({ detectada_en: '2026-11-20T12:00:00.000Z', nomenclatura: 'CP-REPETIDA-2026', ocid: 'ocds-repetida-2' });
    incorporarRadar(db, HOY);
    expect(detectadas(db, HOY)).toMatchObject({ hoy: 0, ayer: 1, semana: 1 });
  });

  it('la lista de la semana son los mismos procesos que la cifra: el día más reciente primero y, dentro, el monto mayor', () => {
    oportunidad({ detectada_en: '2026-11-19T12:00:00.000Z', valor_referencial: 2_000_000 });
    oportunidad({ detectada_en: '2026-11-20T12:00:00.000Z', valor_referencial: 1_000_000 });
    oportunidad({ detectada_en: '2026-11-20T13:00:00.000Z', valor_referencial: 9_000_000 });
    oportunidad({ detectada_en: '2026-11-10T12:00:00.000Z' }); // más de 7 días: fuera
    incorporarRadar(db, HOY);
    const lista = detectadasEntre(db, '2026-11-14', HOY);
    expect(lista).toHaveLength(detectadas(db, HOY).semana);
    expect(lista.map((f) => [f.detectadaEl, f.monto])).toEqual([
      ['2026-11-20', 9_000_000],
      ['2026-11-20', 1_000_000],
      ['2026-11-19', 2_000_000],
    ]);
    expect(lista[0]!.href).toMatch(/^\/convocatorias\/PRO-/);
    expect(detectadasEntre(db, '2026-11-19', '2026-11-19').map((f) => f.monto)).toEqual([2_000_000]);
    expect(detectadasEntre(db, '2026-11-01', '2026-11-30')).toHaveLength(4);
  });
});

describe('notificaciones', () => {
  const de = () => notificaciones(db, U, HOY).filas;

  it('elevaciones, bases y buena pro sí; la postergación y la publicación de rutina, no', () => {
    const p = convocatoria({ PRESENTACION: '2026-11-25' });
    accion(p, 'ELEVACION', 'Elevacion de observaciones ante el OSCE', '2026-11-18 11:00:00', '2026-11-20T10:00:00.000Z', 'Observa los TDR');
    accion(p, 'INTEGRACION', 'Integracion de bases', '2026-11-19 09:00:00', '2026-11-20T11:00:00.000Z');
    accion(p, 'BUENA_PRO', 'Otorgamiento de la buena pro', '2026-11-19 12:00:00', '2026-11-20T12:00:00.000Z');
    accion(p, 'POSTERGACION', 'Postergación', '2026-11-19 13:00:00');
    accion(p, 'RUTINA', 'Publicación de convocatoria', '2026-11-19 14:00:00');
    const n = de();
    expect(n.map((x) => x.tipo)).toEqual(['BUENA_PRO', 'INTEGRACION', 'ELEVACION']);
    expect(n[2]!.detalle).toBe('Elevacion de observaciones ante el OSCE, publicada el 18/11. Observa los TDR');
    expect(n[2]).toMatchObject({ proceso: p, nomenclatura: 'CP-1-2026', href: `/convocatorias/${p}` });
  });

  it('lo que la plataforma supo antes del período, o lo publicado hace más de un mes, no es noticia', () => {
    const p = convocatoria();
    accion(p, 'ELEVACION', 'Elevacion vieja', '2026-11-01 10:00:00', '2026-11-02T10:00:00.000Z');
    accion(p, 'INTEGRACION', 'Integracion de bases', '2026-10-01 10:00:00', '2026-11-20T10:00:00.000Z');
    expect(de()).toEqual([]);
  });

  it('la buena pro de un proceso ya cerrado se notifica: es justo lo que lo cierra', () => {
    const p = convocatoria();
    db.prepare("UPDATE procesos SET cerrado_en = '2026-11-20' WHERE id = ?").run(p);
    accion(p, 'BUENA_PRO', 'Otorgamiento de la buena pro');
    expect(de().map((x) => x.tipo)).toEqual(['BUENA_PRO']);
  });

  it('una fecha que movió el SEACE se notifica, de la anterior a la que rige', () => {
    const p = convocatoria();
    mueve(p, 'PRESENTACION', '2026-11-24', '2026-12-02');
    expect(de()).toMatchObject([{ tipo: 'FECHAS', detalle: 'Presentación: 24/11 → 02/12', proceso: p }]);
  });

  it('las fechas de un mismo proceso van juntas, la presentación primero', () => {
    const p = convocatoria();
    mueve(p, 'CONSULTAS', '2026-11-21', '2026-11-23', '2026-11-20T09:00:00.000Z');
    mueve(p, 'PRESENTACION', '2026-11-24', '2026-12-02', '2026-11-20T08:00:00.000Z');
    expect(de()).toMatchObject([{ tipo: 'FECHAS', detalle: 'Presentación: 24/11 → 02/12 · Consultas: 21/11 → 23/11', cuando: '2026-11-20T09:00:00.000Z' }]);
  });

  it('la migración, las reversiones, las diferencias de los datos abiertos y lo editado por uno mismo no son noticia', () => {
    const [a1, a2, a3, a4] = [convocatoria(), convocatoria(), convocatoria(), convocatoria()];
    for (const [p, tipo, autor] of [[a1, 'MIGRACION', 'sistema'], [a2, 'CAMBIO', 'reversion'], [a3, 'DIFERENCIA', 'sistema'], [a4, 'EDICION', U]] as const) {
      db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', '2026-12-02', 'SEACE', 'CONFIRMADO', 'sistema')`).run(p);
      anota(p, 'hito.PRESENTACION', '2026-11-24', '2026-12-02', tipo, autor);
    }
    expect(de()).toEqual([]);
  });

  it('lo que movió otra persona o leyó la extensión, sí', () => {
    const [a1, a2] = [convocatoria(), convocatoria()];
    mueve(a1, 'PRESENTACION', '2026-11-24', '2026-12-02', '2026-11-20T10:00:00.000Z', OTRA);
    anota(a1, 'hito.PRESENTACION', '2026-11-24', '2026-12-02', 'EDICION', OTRA);
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', '2026-12-03', 'FICHA_SEACE', 'CONFIRMADO', ?)`).run(a2, U);
    anota(a2, 'hito.PRESENTACION', '2026-11-24', '2026-12-03', 'DIFERENCIA', U);
    expect(de().map((x) => x.proceso).sort()).toEqual([a1, a2].sort());
  });

  it('una fecha movida dos veces se dice una vez; una que volvió a su sitio, o que sólo apareció, no se dice', () => {
    const [dos, vuelta, nueva] = [convocatoria(), convocatoria(), convocatoria()];
    mueve(dos, 'PRESENTACION', '2026-11-24', '2026-11-28', '2026-11-19T10:00:00.000Z');
    mueve(dos, 'PRESENTACION', '2026-11-28', '2026-12-02', '2026-11-20T10:00:00.000Z');
    mueve(vuelta, 'PRESENTACION', '2026-11-24', '2026-11-28', '2026-11-19T10:00:00.000Z');
    mueve(vuelta, 'PRESENTACION', '2026-11-28', '2026-11-24', '2026-11-20T10:00:00.000Z');
    mueve(nueva, 'PRESENTACION', null, '2026-11-28');
    expect(de()).toMatchObject([{ proceso: dos, detalle: 'Presentación: 24/11 → 02/12' }]);
  });

  it('lo que movió el Excel antes no se suma a la lectura, y una lectura revertida no deja aviso', () => {
    const [leida, revertida] = [convocatoria(), convocatoria()];
    const hito = db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', ?, 'FICHA_SEACE', 'CONFIRMADO', 'sistema')`);
    hito.run(leida, '2026-12-07');
    hito.run(revertida, '2026-12-10');
    for (const p of [leida, revertida]) {
      anota(p, 'hito.PRESENTACION', '2026-11-24', '2026-12-10', 'MIGRACION', 'sistema', '2026-11-18T10:00:00.000Z');
      anota(p, 'hito.PRESENTACION', '2026-12-10', '2026-12-07 23:59', 'DIFERENCIA', U, '2026-11-20T10:00:00.000Z');
    }
    anota(revertida, 'hito.PRESENTACION', '2026-12-07 23:59', '2026-12-10', 'CAMBIO', 'reversion', '2026-11-20T11:00:00.000Z');
    expect(de()).toMatchObject([{ proceso: leida, detalle: 'Presentación: 10/12 → 07/12' }]);
  });

  it('de un proceso cerrado o descartado no se notifican fechas', () => {
    const c = convocatoria();
    mueve(c, 'PRESENTACION', '2026-11-24', '2026-12-02');
    db.prepare("UPDATE procesos SET cerrado_en = '2026-11-20' WHERE id = ?").run(c);
    const d = convocatoria();
    mueve(d, 'PRESENTACION', '2026-11-24', '2026-12-02');
    db.prepare("UPDATE procesos SET decision = 'DESCARTADO' WHERE id = ?").run(d);
    expect(de()).toEqual([]);
  });

  it('lo más reciente primero', () => {
    const [p, q] = [convocatoria(), convocatoria()];
    mueve(p, 'PRESENTACION', '2026-11-24', '2026-12-02', '2026-11-18T10:00:00.000Z');
    accion(q, 'INTEGRACION', 'Integracion de bases', '2026-11-19 09:00:00', '2026-11-19T10:00:00.000Z');
    expect(de().map((x) => x.proceso)).toEqual([q, p]);
  });
});

describe('el motivo de una acción', () => {
  it('se calla cuando sólo repite la acción, con o sin tildes ni «Motivo»', () => {
    expect(motivoUtil('Integracion de bases', 'Integración de Bases')).toBeNull();
    expect(motivoUtil('Elevacion de observaciones ante el OSCE', 'Motivo Elevacion de Observaciones')).toBeNull();
    expect(motivoUtil('Postergación', '  ')).toBeNull();
  });

  it('se dice cuando agrega algo', () => {
    expect(motivoUtil('Suspensión del procedimiento', 'Por recurso de apelación')).toBe('Por recurso de apelación');
  });
});
