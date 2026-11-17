import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { PALABRAS_INICIALES, accionesSinReconocer, categoriaDe, estadoSeace, procesosElevados, reclasificarAcciones, registrarAcciones } from '@/core/cartera/acciones_seace';

let db: DB;
const U = 'u-1';
beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
});
const nuevo = (nom: string) => db.transaction(() => crearProceso(db, { nomenclatura: nom, origen: 'SEACE', objeto: 'X', linea: 'Hospitales' }, U))();

// Tal como aparecen en el SEACE (capturas del 16/11/2026).
const PRONIS = [
  ['Publicación de convocatoria', '2026-06-05 18:09:00.0', 'Publicacion de Convocatoria'],
  ['Publicación de Presupuesto', '2026-06-05 18:09:00.0', 'Registro de Presupuesto'],
  ['Postergación', '2026-07-06 10:45:56.0', 'con ocasión al registro del pliego absolutorio de consultas y observaciones'],
  ['Postergación', '2026-07-07 18:32:05.0', 'con ocasión al registro de las bases integradas'],
  ['Nueva publicación de documentos de Rectificación de Expediente', '2026-07-07 18:40:55.0', 'Rectificación de Expediente'],
  ['Integracion de bases', '2026-07-07 18:49:52.0', 'Integración de Bases'],
  ['Elevacion de observaciones ante el OSCE', '2026-07-15 11:22:13.0', 'Motivo Elevacion de Observación'],
  ['Elevacion de observaciones ante el OSCE', '2026-07-15 11:23:13.0', 'Motivo Elevacion de Observación'],
  ['Elevacion de observaciones ante el OSCE', '2026-07-15 11:24:01.0', 'Motivo Elevacion de Observación'],
  ['Pronunciamiento de la Entidad', '2026-08-12 23:13:17.0', 'Publicar pronunciamiento'],
  ['Publicación de Presupuesto', '2026-08-14 16:52:54.0', 'Actualización de Presupuesto'],
].map(([accion, fecha, motivo], i) => ({ nro: i + 1, accion: accion!, fecha, motivo }));

describe('acciones del procedimiento en el SEACE', () => {
  it('reconoce las acciones por su nombre', () => {
    expect(PRONIS.map((a) => categoriaDe(a.accion))).toEqual([
      'RUTINA', 'RUTINA', 'POSTERGACION', 'POSTERGACION', 'RUTINA', 'INTEGRACION',
      'ELEVACION', 'ELEVACION', 'ELEVACION', 'PRONUNCIAMIENTO', 'RUTINA',
    ]);
    expect(categoriaDe('Suspensión del procedimiento')).toBe('SUSPENSION');
    expect(categoriaDe('Declaratoria de desierto')).toBe('DESIERTO');
    expect(categoriaDe('Algo que el SEACE aún no usaba')).toBe('OTRA');
  });

  it('elevado mientras no haya pronunciamiento después; con pronunciamiento deja de estarlo', () => {
    const id = nuevo('CP CON-SM-3-2026-PRONIS-1');
    registrarAcciones(db, id, PRONIS.slice(0, 9), U);
    expect(estadoSeace(db, id).elevado?.fecha).toBe('2026-07-15 11:24:01');
    expect(procesosElevados(db).has(id)).toBe(true);
    const r = registrarAcciones(db, id, PRONIS, U);
    expect(r.nuevas).toHaveLength(2);
    const e = estadoSeace(db, id);
    expect(e.elevado).toBeNull();
    expect(e.pronunciamiento).toBe('2026-08-12 23:13:17');
    expect(e.integradas).toBe('2026-07-07 18:49:52');
    expect(procesosElevados(db).has(id)).toBe(false);
  });

  it('no duplica al volver a leer y una postergación nueva pide revisar la ficha', () => {
    const id = nuevo('CP SER-SM-47-2026-SEDAPAL-1');
    const base = [{ accion: 'Publicación de convocatoria', fecha: '2026-09-30 15:53:00.0', motivo: 'Publicacion de Convocatoria' }];
    registrarAcciones(db, id, base, U);
    db.prepare('UPDATE procesos SET revision_pendiente = 0').run();
    const r = registrarAcciones(db, id, [...base, { accion: 'Postergación', fecha: '2026-10-28 08:25:01.0', motivo: 'se reprograma la integración de bases para el 04.11.26' }], U);
    expect(r.nuevas.map((a) => a.categoria)).toEqual(['POSTERGACION']);
    const p = db.prepare('SELECT revision_pendiente, motivo_revision FROM procesos WHERE id = ?').get(id) as { revision_pendiente: number; motivo_revision: string };
    expect(p.revision_pendiente).toBe(1);
    expect(p.motivo_revision).toMatch(/Postergación.*04\.11\.26/);
    expect(registrarAcciones(db, id, [...base], U).nuevas).toHaveLength(0);
  });

  it('las palabras se configuran: una acción desconocida se reconoce al agregar su palabra y se reclasifica lo guardado', () => {
    const id = nuevo('CP CON-SM-9-2026-X-1');
    registrarAcciones(db, id, [{ accion: 'Remisión de expediente al OECE', fecha: '2026-11-10 10:00:00.0', motivo: 'Cuestionamiento al pliego' }], U);
    // El motivo ya delata la elevación aunque el nombre no.
    expect(estadoSeace(db, id).elevado).not.toBeNull();
    registrarAcciones(db, id, [{ accion: 'Remisión de bases observadas', fecha: '2026-11-11 10:00:00.0', motivo: 'Trámite' }], U);
    expect(accionesSinReconocer(db).map((a) => a.accion)).toEqual(['Remisión de bases observadas']);
    const palabras = { ...PALABRAS_INICIALES, ELEVACION: [...PALABRAS_INICIALES.ELEVACION, 'remision de bases'] };
    db.prepare(`INSERT INTO configuracion (clave, valor) VALUES ('acciones_palabras', ?)`).run(JSON.stringify(palabras));
    expect(reclasificarAcciones(db)).toBe(1);
    expect(accionesSinReconocer(db)).toHaveLength(0);
    expect(categoriaDe('Solicitud de emisión de pronunciamiento', null)).toBe('ELEVACION');
    expect(categoriaDe('Pronunciamiento de la Entidad', 'por elevación de observaciones')).toBe('PRONUNCIAMIENTO');
  });
});

