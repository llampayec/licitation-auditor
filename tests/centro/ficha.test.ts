import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso, obtenerProceso } from '@/core/cartera/db/repo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { historialProceso } from '@/core/cartera/db/consultas';
import { centroDeControl, confirmarFechasSeace } from '@/core/centro/plan';
import { editarDatosProceso } from '@/core/cartera/ficha';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';

let db: DB;
const U = 'u-monica';
const HOY = '2026-11-12';

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
});

function proceso(nom: string, presentacion: string): string {
  const id = db.transaction(() => crearProceso(db, { nomenclatura: nom, origen: 'SEACE', linea: 'COLEGIOS', objeto: 'MEJORAMIENTO' }, U))();
  db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', ?, 'SEACE', 'CONFIRMADO', 'sistema')`).run(id, presentacion);
  db.prepare('UPDATE procesos SET revision_pendiente = 0').run();
  return id;
}

describe('ficha de la convocatoria', () => {
  it('una ficha abierta desde antes no pisa lo que cambió por detrás', () => {
    const id = proceso('CP-9', '2026-11-23');
    // La ficha se dibujó con el 20/11; mientras estaba abierta, la extensión leyó el 19/11 del SEACE.
    editarDatosProceso(db, id, { campos: {}, fechas: { PRESENTACION: '2026-11-20' } }, U);
    editarDatosProceso(db, id, { campos: {}, fechas: { PRESENTACION: '2026-11-19' } }, 'sistema');
    // Ahora alguien guarda esa ficha vieja sin haber tocado la fecha.
    const r = editarDatosProceso(
      db,
      id,
      { campos: {}, fechas: { PRESENTACION: '2026-11-20' }, previo: { PRESENTACION: '2026-11-20' } },
      U,
    );
    expect(r.guardados).toBe(0);
    expect(r.desactualizados).toBe(1);
    const hito = db.prepare("SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = 'PRESENTACION'").get(id) as { fecha: string };
    expect(hito.fecha).toBe('2026-11-19');
  });

  it('lo que la persona sí cambia se guarda aunque haya cambiado por detrás', () => {
    const id = proceso('CP-10', '2026-11-23');
    editarDatosProceso(db, id, { campos: {}, fechas: { PRESENTACION: '2026-11-20' } }, U);
    const r = editarDatosProceso(
      db,
      id,
      { campos: {}, fechas: { PRESENTACION: '2026-11-26' }, previo: { PRESENTACION: '2026-11-20' } },
      U,
    );
    expect(r.guardados).toBe(1);
    const hito = db.prepare("SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = 'PRESENTACION'").get(id) as { fecha: string };
    expect(hito.fecha).toBe('2026-11-26');
  });

  it('guarda solo lo que cambia y deja quién lo cambió', () => {
    const id = proceso('CP-1', '2026-11-23');
    const r = editarDatosProceso(db, id, { campos: { valor_referencial: 1500000, linea: 'COLEGIOS', entidad: 'GORE Puno' }, fechas: { PRESENTACION: '2026-11-25', CONSULTAS: '' } }, U);
    expect(r.guardados).toBe(3);
    expect(obtenerProceso(db, id)!.valor_referencial).toBe(1500000);
    const h = historialProceso(db, id).filter((x) => x.tipo === 'EDICION');
    expect(h.map((x) => x.campo).sort()).toEqual(['entidad', 'hito.PRESENTACION', 'valor_referencial']);
    expect(h.every((x) => x.autor === U && x.autor_nombre === 'Mónica')).toBe(true);
  });

  it('no deja repetir una nomenclatura', () => {
    proceso('CP-1', '2026-11-23');
    const otro = proceso('CP-2', '2026-11-23');
    expect(() => editarDatosProceso(db, otro, { campos: { nomenclatura: 'CP-1' }, fechas: {} }, U)).toThrow(/ya es de/);
  });
});

describe('revisión diaria en el SEACE', () => {
  it('pide revisar cada día lo que vence en dos semanas, hasta que se revisa ese día', () => {
    const cerca = proceso('CP-CERCA', '2026-11-20');
    proceso('CP-LEJOS', '2026-12-15');
    const cfg = leerConfiguracion(db);
    let ids = centroDeControl(db, HOY, cfg).decisiones.filter((d) => d.tipo === 'SEACE').map((d) => d.id);
    expect(ids).toEqual([cerca]);
    confirmarFechasSeace(db, cerca, { usuario: U });
    db.prepare('UPDATE procesos SET ultima_revision_ficha = ? WHERE id = ?').run('2026-11-12T15:00:00.000Z', cerca); // revisada el 12 a las 10:00 de Lima
    ids = centroDeControl(db, HOY, cfg).decisiones.filter((d) => d.tipo === 'SEACE').map((d) => d.id);
    expect(ids).toEqual([]);
    // Al día siguiente vuelve a aparecer.
    ids = centroDeControl(db, '2026-11-13', cfg).decisiones.filter((d) => d.tipo === 'SEACE').map((d) => d.id);
    expect(ids).toEqual([cerca]);
  });
});

describe('próximas a vencer', () => {
  it('incluye lo que no tiene propuesta y la buena pro de lo presentado', () => {
    const libre = proceso('CP-LIBRE', '2026-11-19');
    const pres = proceso('CP-PRES', '2026-11-10');
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'BUENA_PRO', '2026-11-18', 'SEACE', 'CONFIRMADO', 'sistema')`).run(pres);
    editarDatosProceso(db, pres, { campos: { decision: 'PRESENTADO' }, fechas: {} }, U);
    sincronizarPostulacion(db, pres, { autor: U });
    const c = centroDeControl(db, HOY, leerConfiguracion(db));
    expect(c.proximos.map((x) => [x.proceso, x.presentada, x.primera])).toEqual([
      [pres, true, '2026-11-18'],
      [libre, false, '2026-11-19'],
    ]);
  });

  it('ordena por la fecha de presentación más próxima y no por bases integradas u otros hitos intermedios', () => {
    // Proceso A: bases integradas mañana (13/11), pero presenta el 28/11.
    const procA = proceso('CP-BASES-CERCA', '2026-11-28');
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'INTEGRACION', '2026-11-13', 'SEACE', 'CONFIRMADO', 'sistema')`).run(procA);
    // Proceso B: presenta antes (20/11), aunque no tenga bases integradas registradas.
    const procB = proceso('CP-PRESENTA-ANTES', '2026-11-20');
    // Proceso C: sin fecha de presentación definida aún en el SEACE.
    const procC = db.transaction(() => crearProceso(db, { nomenclatura: 'CP-SIN-FECHA', origen: 'SEACE', linea: 'COLEGIOS', objeto: 'MEJORAMIENTO' }, U))();
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'INTEGRACION', '2026-11-14', 'SEACE', 'CONFIRMADO', 'sistema')`).run(procC);

    const c = centroDeControl(db, HOY, leerConfiguracion(db));
    const orden = c.proximos.map((x) => x.proceso);
    // ProcB debe aparecer antes que ProcA porque presenta antes (20/11 vs 28/11), a pesar de que ProcA tenía bases integradas el 13/11.
    // ProcC (sin fecha de presentación) va al final.
    expect(orden.indexOf(procB)).toBeLessThan(orden.indexOf(procA));
    expect(orden.indexOf(procA)).toBeLessThan(orden.indexOf(procC));

    const pB = c.proximos.find((x) => x.proceso === procB)!;
    expect(pB.presentacion).toBe('2026-11-20');
    const pA = c.proximos.find((x) => x.proceso === procA)!;
    expect(pA.presentacion).toBe('2026-11-28');
    const pC = c.proximos.find((x) => x.proceso === procC)!;
    expect(pC.presentacion).toBeNull();
  });
});

describe('filtro de la cartera por fecha y monto', () => {
  it('filtra por rango de presentación y valor referencial, y ordena por monto', async () => {
    const { filtrarCartera } = await import('@/core/cartera/vista');
    const fila = (id: string, presentacion: string | null, vr: number | null) => ({ id, presentacion, valorReferencial: vr }) as never;
    const filas = [fila('a', '2026-11-18', 900_000), fila('b', '2026-11-25', 4_000_000), fila('c', null, 6_000_000), fila('d', '2026-12-20', 2_000_000)];
    const ids = (r: { id: string }[]) => r.map((x) => x.id);
    expect(ids(filtrarCartera(filas, { desde: '2026-11-16', hasta: '2026-11-30' }))).toEqual(['a', 'b']);
    // Sin orden elegido, manda la fecha: la presentación más cercana primero y sin fecha al final.
    expect(ids(filtrarCartera(filas, { min: 1_000_000 }))).toEqual(['b', 'd', 'c']);
    expect(ids(filtrarCartera(filas, { min: 1_000_000, max: 5_000_000, orden: 'monto' }))).toEqual(['b', 'd']);
    expect(ids(filtrarCartera(filas, { orden: 'monto' }))).toEqual(['c', 'b', 'd', 'a']);
  });
});

describe('color de la revisión en el SEACE', () => {
  it('azul hoy, amarillo al día hábil siguiente, rojo después o si nunca se revisó', async () => {
    const { estadoRevision } = await import('@/core/centro/plan');
    const id = proceso('CP-R', '2026-11-25');
    const f = new Set<string>();
    expect(estadoRevision(db, id, HOY, f).tono).toBe('ROJO');
    db.prepare('UPDATE procesos SET ultima_revision_ficha = ? WHERE id = ?').run('2026-11-12T15:00:00.000Z', id); // jueves 12, 10:00 Lima
    expect(estadoRevision(db, id, '2026-11-12', f).tono).toBe('AZUL');
    expect(estadoRevision(db, id, '2026-11-13', f).tono).toBe('AMARILLO');
    expect(estadoRevision(db, id, '2026-11-16', f).tono).toBe('ROJO');
    db.prepare('UPDATE procesos SET ultima_revision_ficha = ? WHERE id = ?').run('2026-11-13T15:00:00.000Z', id); // viernes
    expect(estadoRevision(db, id, '2026-11-16', f).tono).toBe('AMARILLO'); // el lunes siguiente
  });
});
