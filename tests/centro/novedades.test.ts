import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { cuantasConNovedad, desdeCuando, marcarVisto, novedades } from '@/core/centro/novedades';

let db: DB;
const U = 'u-monica';
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
  n = 0;
});

function convocatoria(nomenclatura = `CP-${++n}-2026`): string {
  return db.transaction(() => crearProceso(db, { nomenclatura, origen: 'SEACE', linea: 'CARRETERAS', objeto: 'SUPERVISIÓN DE LA OBRA' }, U))();
}

function anotar(proceso: string, campo: string, nuevo: string | null, opciones: { anterior?: string; tipo?: string; fecha?: string; autor?: string } = {}) {
  db.prepare('INSERT INTO historial (fecha, autor, proceso_id, campo, valor_anterior, valor_nuevo, tipo) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    opciones.fecha ?? '2026-11-18T12:00:00Z',
    opciones.autor ?? 'sistema',
    proceso,
    campo,
    opciones.anterior ?? null,
    nuevo,
    opciones.tipo ?? 'CAMBIO',
  );
}

const DESDE = '2026-11-17T00:00:00Z';
const textos = (p?: string) => novedades(db, DESDE).filter((x) => !p || x.proceso === p).flatMap((x) => x.cambios.map((c) => c.texto));

describe('lo que cuenta como novedad', () => {
  it('traduce las acciones del SEACE a una frase corta', () => {
    const p = convocatoria();
    anotar(p, 'accion_seace', 'Integracion de bases (2026-11-13): Integración de Bases', { tipo: 'AVISO' });
    expect(textos(p)).toEqual(['Bases integradas el 13/11']);
  });

  it('se queda con el motivo cuando lo escribió el comité y lo deja fuera cuando el SEACE repite la acción', () => {
    const p = convocatoria();
    anotar(p, 'accion_seace', 'Postergación (2026-11-12): SE POSTERGA POR LA MAGNITUD DE CONSULTAS', { tipo: 'AVISO' });
    anotar(p, 'accion_seace', 'Elevacion de observaciones ante el OSCE (2026-11-18): Motivo Elevacion de Observación', { tipo: 'AVISO' });
    const t = textos(p);
    expect(t).toContain('Elevado al OECE el 18/11');
    expect(t.some((x) => x.startsWith('Postergado el 12/11: SE POSTERGA POR LA MAGNITUD'))).toBe(true);
  });

  it('muestra las fechas que se movieron, y calla cuando solo cambió la hora', () => {
    const p = convocatoria();
    anotar(p, 'hito.PRESENTACION', '2026-11-19', { anterior: '2026-11-20', tipo: 'DIFERENCIA' });
    anotar(p, 'hito.CONSULTAS', '2026-10-12 23:59', { anterior: '2026-10-12', tipo: 'DIFERENCIA' });
    expect(textos(p)).toEqual(['Presentación: 20/11 → 19/11']);
  });

  it('una nota del Excel guardada donde iba la fecha se muestra tal cual, sin recortarla', () => {
    const p = convocatoria();
    anotar(p, 'hito.PRESENTACION', '2026-12-11 23:59', { anterior: 'NO SE INTEGRA', tipo: 'DIFERENCIA' });
    expect(textos(p)).toEqual(['Presentación: NO SE INTEGRA → 11/12']);
  });

  it('deja fuera el andamiaje: el alta, la importación y los pasos que arrancan', () => {
    const p = convocatoria();
    anotar(p, 'importacion', 'Excel CARRETERAS fila 73', { tipo: 'MIGRACION' });
    anotar(p, 'paso.4.inicio', '2026-11-18T17:24:29.402Z');
    anotar(p, 'paso.4.actividad', 'Carátula (límite 12/11/2026)', { tipo: 'EDICION' });
    expect(textos(p)).toEqual([]);
  });

  it('una revisión del SEACE que no cambió nada no es novedad', () => {
    const p = convocatoria();
    anotar(p, 'captura_ficha', 'Ficha del SEACE revisada: 5 fechas leídas, 0 cambiadas');
    expect(textos(p)).toEqual([]);
  });

  it('junta en un renglón los pasos cerrados de corrido', () => {
    const p = convocatoria();
    for (const paso of [1, 2, 3, 4]) anotar(p, `paso.${paso}.fin`, '2026-11-18T17:24:29.402Z');
    expect(textos(p)).toEqual(['4 pasos terminados']);
  });
});

describe('cómo se ordenan y se agrupan', () => {
  it('agrupa por convocatoria y pone primero lo que vino del SEACE', () => {
    const tranquila = convocatoria('CP-TRANQUILA-2026');
    anotar(tranquila, 'decision', 'PARTICIPAR', { tipo: 'EDICION', fecha: '2026-11-18T18:00:00Z' });
    const movida = convocatoria('CP-MOVIDA-2026');
    anotar(movida, 'accion_seace', 'Postergación (2026-11-12): SE POSTERGA POR ACTA DEL COMITÉ', { tipo: 'AVISO', fecha: '2026-11-18T09:00:00Z' });

    const r = novedades(db, DESDE);
    expect(r).toHaveLength(2);
    // La postergación es más vieja, pero es la que nadie podía adivinar.
    expect(r[0]!.nomenclatura).toBe('CP-MOVIDA-2026');
  });

  it('recorta los cambios por convocatoria y dice cuántos quedaron', () => {
    const p = convocatoria();
    for (const d of ['09', '10', '11', '12', '13']) anotar(p, 'accion_seace', `Postergación (2026-11-${d}): ACTA DEL COMITÉ DEL ${d}`, { tipo: 'AVISO' });
    const uno = novedades(db, DESDE)[0]!;
    expect(uno.cambios).toHaveLength(3);
    expect(uno.mas).toBe(2);
  });

  it('cuenta todas las convocatorias con novedad, no solo las que se muestran', () => {
    for (let i = 0; i < 12; i++) anotar(convocatoria(), 'accion_seace', 'Postergación (2026-11-12): ACTA', { tipo: 'AVISO' });
    expect(novedades(db, DESDE)).toHaveLength(6);
    expect(cuantasConNovedad(db, DESDE)).toBe(12);
  });

  it('el mismo cambio anotado dos veces se cuenta una', () => {
    const p = convocatoria();
    anotar(p, 'accion_seace', 'Integracion de bases (2026-11-13): Integración de Bases', { tipo: 'AVISO' });
    anotar(p, 'accion_seace', 'Integracion de bases (2026-11-13): Integración de Bases', { tipo: 'AVISO', autor: U });
    expect(textos(p)).toEqual(['Bases integradas el 13/11']);
  });
});

describe('la marca de hasta dónde vi', () => {
  it('la primera vez mira la última semana', () => {
    const d = new Date(desdeCuando(db, U)).getTime();
    const dias = (Date.now() - d) / 86_400_000;
    expect(dias).toBeGreaterThan(6.5);
    expect(dias).toBeLessThan(7.5);
  });

  it('«ya lo vi» corta en ese momento y lo anterior deja de contarse', () => {
    const p = convocatoria();
    anotar(p, 'accion_seace', 'Postergación (2026-11-12): ACTA', { tipo: 'AVISO', fecha: '2026-11-18T09:00:00Z' });
    marcarVisto(db, U, '2026-11-18T10:00:00Z');
    expect(novedades(db, desdeCuando(db, U))).toHaveLength(0);

    anotar(p, 'accion_seace', 'Elevacion de observaciones ante el OSCE (2026-11-19): Motivo', { tipo: 'AVISO', fecha: '2026-11-19T08:00:00Z' });
    expect(novedades(db, desdeCuando(db, U))).toHaveLength(1);
  });

  it('cada persona tiene su propia marca', () => {
    db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES ('u-willy', 'w@gbo.pe', 'Willy', 'x', 'ADMIN')`).run();
    marcarVisto(db, U, '2026-11-18T10:00:00Z');
    expect(desdeCuando(db, U)).toBe('2026-11-18T10:00:00Z');
    expect(desdeCuando(db, 'u-willy')).not.toBe('2026-11-18T10:00:00Z');
  });
});

describe('solo lo que detectó la extensión', () => {
  it('deja fuera lo que escribió una persona en la plataforma', () => {
    const id = convocatoria();
    anotar(id, 'hito.PRESENTACION', '2026-11-27', { anterior: '2026-11-20' });
    anotar(id, 'decision', 'PARTICIPAR', { anterior: 'EVALUANDO', tipo: 'EDICION' });

    const todo = novedades(db, DESDE);
    const soloSeace = novedades(db, DESDE, { soloSeace: true });
    expect(todo[0]!.cambios.length).toBeGreaterThan(soloSeace[0]!.cambios.length);
    expect(soloSeace[0]!.cambios.every((c) => !c.porPersona)).toBe(true);
  });

  it('una convocatoria que solo cambió por mano propia desaparece de la lista', () => {
    const id = convocatoria();
    anotar(id, 'decision', 'PARTICIPAR', { anterior: 'EVALUANDO', tipo: 'EDICION' });
    expect(novedades(db, DESDE, { soloSeace: true })).toHaveLength(0);
  });
});
