import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { tablero, type ClaveGrupo } from '@/core/centro/tablero';

let db: DB;
const U = 'u-monica';
const HOY = '2026-11-20';
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
  n = 0;
});

const feriados = () => leerConfiguracion(db).feriadosSet;
const arma = () => tablero(db, HOY, feriados());
const claves = (): ClaveGrupo[] => arma().grupos.map((g) => g.clave);
const grupo = (c: ClaveGrupo) => arma().grupos.find((g) => g.clave === c);

function convocatoria(presentacion: string | null, opciones: { revisada?: string | null } = {}): string {
  const id = db.transaction(() =>
    crearProceso(db, { nomenclatura: `CP-${++n}-2026`, origen: 'SEACE', linea: 'CARRETERAS', objeto: 'SUPERVISIÓN DE LA OBRA' }, U),
  )();
  if (presentacion) {
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', ?, 'SEACE', 'CONFIRMADO', 'sistema')`).run(id, presentacion);
  }
  db.prepare('UPDATE procesos SET ultima_revision_ficha = ? WHERE id = ?').run(opciones.revisada === undefined ? '2026-11-20T09:00:00Z' : opciones.revisada, id);
  return id;
}

const postular = (id: string) => {
  db.prepare("UPDATE procesos SET decision = 'PARTICIPAR' WHERE id = ?").run(id);
  sincronizarPostulacion(db, id, { autor: U });
};

describe('los montones del tablero', () => {
  it('una propuesta en marcha va a preparación, con su avance y el paso abierto', () => {
    const p = convocatoria('2026-11-27');
    postular(p);
    const g = grupo('PREPARACION')!;
    expect(g.verbo).toBe('Abrir el expediente');
    expect(g.filas[0]!.proceso).toBe(p);
    expect(g.filas[0]!.avance!.total).toBeGreaterThan(0);
    expect(g.filas[0]!.avance!.hechas).toBe(0);
    expect(g.filas[0]!.avance!.pasoAbierto).toBeTruthy();
  });

  it('una sin decidir va a «por decidir» y no trae avance', () => {
    convocatoria('2026-11-27');
    const g = grupo('DECIDIR')!;
    expect(g.verbo).toBe('Decidir');
    expect(g.filas[0]!.avance).toBeNull();
  });

  it('una decidida cuya fecha pasó va a «se presentó o no»', () => {
    const p = convocatoria('2026-11-18');
    postular(p);
    expect(grupo('CONFIRMAR')!.filas.map((f) => f.proceso)).toEqual([p]);
    expect(grupo('PREPARACION')).toBeUndefined();
  });

  it('una recién vencida sin decidir va a «¿venció de verdad?»', () => {
    const p = convocatoria('2026-11-18');
    expect(grupo('VERIFICAR')!.filas.map((f) => f.proceso)).toEqual([p]);
  });

  it('los montones van en orden de importancia del trabajo, no de urgencia del reloj', () => {
    const prep = convocatoria('2026-12-15');
    postular(prep);
    convocatoria('2026-11-27'); // por decidir
    const p = convocatoria('2026-11-18'); // recién vencida
    void p;
    expect(claves()).toEqual(['PREPARACION', 'VERIFICAR', 'DECIDIR']);
  });

  it('un montón vacío no se dibuja', () => {
    convocatoria('2026-11-27');
    expect(claves()).toEqual(['DECIDIR']);
  });

  it('una elevada al OECE no entra en ningún montón: no hay nada que hacer con ella', () => {
    const p = convocatoria('2026-11-27');
    postular(p);
    db.prepare(
      `INSERT INTO acciones_seace (proceso_id, categoria, fecha, accion, leida_en, autor) VALUES (?, 'ELEVACION', '2026-11-16', 'Elevacion', '2026-11-20T09:00:00Z', 'sistema')`,
    ).run(p);
    expect(claves()).toEqual([]);
  });
});

describe('los dos gráficos', () => {
  it('el calendario cuenta las presentaciones de cada uno de los próximos catorce días', () => {
    convocatoria('2026-11-24');
    convocatoria('2026-11-24');
    convocatoria('2026-11-27');
    const c = arma().calendario;
    expect(c).toHaveLength(14);
    expect(c[0]!.dia).toBe(HOY);
    expect(c.find((x) => x.dia === '2026-11-24')!.n).toBe(2);
    expect(c.find((x) => x.dia === '2026-11-27')!.n).toBe(1);
    expect(c.find((x) => x.dia === '2026-11-25')!.n).toBe(0);
  });

  it('los movimientos cuentan las fechas que movió el SEACE, no las corregidas a mano', () => {
    const p = convocatoria('2026-11-27');
    const anotar = (campo: string, tipo: string, fecha: string) =>
      db
        .prepare('INSERT INTO historial (fecha, autor, proceso_id, campo, valor_anterior, valor_nuevo, tipo) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(fecha, 'sistema', p, campo, '2026-11-20', '2026-11-27', tipo);
    anotar('hito.PRESENTACION', 'DIFERENCIA', '2026-11-19T10:00:00Z');
    anotar('hito.CONSULTAS', 'DIFERENCIA', '2026-11-19T11:00:00Z');
    anotar('hito.BUENA_PRO', 'EDICION', '2026-11-19T12:00:00Z');
    const m = arma().movimientos;
    expect(m).toHaveLength(14);
    expect(m[m.length - 1]!.dia).toBe(HOY);
    expect(m.find((x) => x.dia === '2026-11-19')!.n).toBe(2);
  });
});

describe('el monto', () => {
  it('viene con el tablero, para mostrarlo sin pedirlo aparte', () => {
    const p = convocatoria('2026-11-27');
    db.prepare('UPDATE procesos SET valor_referencial = 1000000 WHERE id = ?').run(p);
    postular(p);
    expect(arma().dinero.enJuego.monto).toBe(1000000);
  });
});
