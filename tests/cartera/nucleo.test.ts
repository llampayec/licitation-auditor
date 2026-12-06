import { describe, it, expect, beforeEach } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { calcularPlazo, diasHabiles, hoyLima, semaforoPorDias } from '@/core/cartera/engine/deadlines';
import { cicloDeVida, nomenclaturaSiguiente } from '@/core/cartera/engine/lifecycle';
import { aplicarFuente, type DatosFuente } from '@/core/cartera/engine/diff';
import { recalcular } from '@/core/cartera/engine/recalculo';
import { crearProceso, editarEquipo, ErrorPropiedad, hitosDe, obtenerProceso } from '@/core/cartera/db/repo';
import { leerConfiguracion, guardarConfiguracion } from '@/core/cartera/db/configuracion';

const feriados = new Set(['2026-12-08', '2026-12-09', '2026-12-25']);
const U = { rojo: 2, ambar: 5 };

let db: DB;
const usuario = 'u-monica';

function proceso(nom = 'CP CON-SM-5-2026-CS-GRP-1') {
  return db.transaction(() => crearProceso(db, { nomenclatura: nom, origen: 'SEACE', linea: 'CARRETERAS' }, usuario))();
}
const ficha = (presentacion: string, extra: Partial<DatosFuente> = {}): DatosFuente => ({
  fuente: 'FICHA_SEACE',
  campos: { entidad: 'GOBIERNO REGIONAL DE PASCO', estado: 'CONVOCADO' },
  hitos: [
    { tipo: 'CONVOCATORIA', fecha: '2026-11-02' },
    { tipo: 'CONSULTAS', fecha: '2026-11-10' },
    { tipo: 'PRESENTACION', fecha: presentacion },
  ],
  ...extra,
});
const contar = (sql: string, ...p: unknown[]) => (db.prepare(sql).get(...p) as { n: number }).n;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'monica@gbo.pe', 'Mónica', 'x', 'USUARIO')`).run(usuario);
});

describe('días hábiles y semáforo', () => {
  it('cruza fin de semana y feriados (viernes 4 → jueves 10 de diciembre)', () => {
    // sáb 5, dom 6 no cuentan; lun 7 sí; 8 y 9 feriados; jue 10 sí → 2
    expect(diasHabiles('2026-12-04', '2026-12-10', feriados)).toBe(2);
  });
  it('vence hoy = 0, mañana hábil = 1, vencido = -1', () => {
    expect(diasHabiles('2026-11-05', '2026-11-05', feriados)).toBe(0);
    expect(diasHabiles('2026-11-05', '2026-11-06', feriados)).toBe(1);
    expect(diasHabiles('2026-11-05', '2026-11-04', feriados)).toBe(-1);
  });
  it('umbrales del semáforo', () => {
    expect(semaforoPorDias(2, U)).toBe('ROJO');
    expect(semaforoPorDias(5, U)).toBe('AMBAR');
    expect(semaforoPorDias(6, U)).toBe('VERDE');
  });
  it('próximo plazo en el orden consultas → integración → presentación → buena pro', () => {
    const p = calcularPlazo(
      [
        { tipo: 'CONSULTAS', fecha: '2026-11-01' },
        { tipo: 'PRESENTACION', fecha: '2026-11-06' },
        { tipo: 'BUENA_PRO', fecha: '2026-11-03' }, // anterior a hoy: no cuenta
      ],
      '2026-11-05', feriados, U,
    );
    expect(p).toMatchObject({ proximo_hito: 'PRESENTACION', dias_habiles: 1, semaforo: 'ROJO', confirmar_en_seace: true });
  });
  it('hoy se calcula en hora de Lima', () => {
    // 03:00 UTC del 6 de noviembre = 22:00 del 5 en Lima
    expect(hoyLima(new Date('2026-11-06T03:00:00Z'))).toBe('2026-11-05');
  });
});

describe('ciclo de vida', () => {
  const s = (estados: string[], docs: { tipo: string; titulo: string }[] = []) => ({
    estados, consultas_fin: '2026-11-10', documentos: docs.map((d) => ({ ...d, fecha: '2026-11-01' })),
  });
  it('convocado avanza según los documentos publicados', () => {
    expect(cicloDeVida(s(['CONVOCADO']), '2026-11-05').etapa).toBe('CONSULTAS_OBSERVACIONES');
    expect(cicloDeVida(s(['CONVOCADO'], [{ tipo: 'biddingDocuments', titulo: 'Bases Integradas' }]), '2026-11-05').etapa).toBe('PRESENTACION');
    expect(cicloDeVida(s(['CONVOCADO'], [{ tipo: 'awardNotice', titulo: 'Documentos de Otorgamiento de Buena Pro' }]), '2026-11-05').etapa).toBe('BUENA_PRO_OTORGADA');
  });
  it('consentido y cancelado cierran en GRIS', () => {
    expect(cicloDeVida(s(['CONSENTIDO']), '2026-11-05')).toMatchObject({ etapa: 'BUENA_PRO_CONSENTIDA', activo: false, semaforo_forzado: 'GRIS' });
    expect(cicloDeVida(s(['CANCELADO']), '2026-11-05')).toMatchObject({ etapa: 'CANCELADO', semaforo_forzado: 'GRIS' });
  });
  it('NULO no cierra el proceso y pide revisión', () => {
    expect(cicloDeVida(s(['NULO']), '2026-11-05')).toMatchObject({ etapa: 'NULO', activo: true, requiere_revision: true });
  });
  it('estado desconocido nunca cierra', () => {
    expect(cicloDeVida(s(['OTRO_ESTADO']), '2026-11-05')).toMatchObject({ activo: true, requiere_revision: true });
  });
  it('reconvocatoria tras desierto', () => {
    expect(nomenclaturaSiguiente('CP CON-SM-5-2026-CS-GRP-1')).toBe('CP CON-SM-5-2026-CS-GRP-2');
  });
});

describe('aplicación de la fuente', () => {
  it('primera lectura crea hitos; la segunda igual no cambia nada (idempotente)', () => {
    const id = proceso();
    const ctx = { autor: usuario, hoy: '2026-11-05' };
    const r1 = aplicarFuente(db, id, ficha('2026-11-20'), ctx);
    expect(r1.cambios).toBeGreaterThan(0);
    const historialAntes = contar('SELECT COUNT(*) n FROM historial WHERE proceso_id = ?', id);
    const r2 = aplicarFuente(db, id, ficha('2026-11-20'), ctx);
    expect(r2).toMatchObject({ cambios: 0, diferencias: 0, cronograma_cambio: false });
    expect(contar('SELECT COUNT(*) n FROM historial WHERE proceso_id = ?', id)).toBe(historialAntes);
  });

  it('el detalle separa fechas nuevas, cambiadas e iguales', () => {
    const id = proceso();
    const r1 = aplicarFuente(db, id, ficha('2026-11-20'), { autor: usuario, hoy: '2026-11-05' });
    expect(r1.detalle.every((d) => d.clase === 'NUEVA')).toBe(true);
    const r2 = aplicarFuente(db, id, ficha('2026-11-27'), { autor: usuario, hoy: '2026-11-06' });
    expect(r2.detalle.filter((d) => d.clase === 'CAMBIO')).toEqual([{ tipo: 'PRESENTACION', clase: 'CAMBIO', antes: '2026-11-20', despues: '2026-11-27' }]);
    expect(r2.detalle.filter((d) => d.clase === 'IGUAL').length).toBe(r2.detalle.length - 1);
  });

  it('prórroga de presentación: fecha nueva, cambio_cronograma_en = hoy, historial CAMBIO con autor', () => {
    const id = proceso();
    aplicarFuente(db, id, ficha('2026-11-20'), { autor: usuario, hoy: '2026-11-05' });
    const r = aplicarFuente(db, id, ficha('2026-11-27'), { autor: usuario, hoy: '2026-11-06' });
    expect(r.cronograma_cambio).toBe(true);
    expect(obtenerProceso(db, id)?.cambio_cronograma_en).toBe('2026-11-06');
    const h = db.prepare(`SELECT * FROM historial WHERE campo = 'hito.PRESENTACION' ORDER BY id DESC`).get() as Record<string, string>;
    expect(h).toMatchObject({ tipo: 'CAMBIO', autor: usuario, valor_anterior: '2026-11-20', valor_nuevo: '2026-11-27' });
    recalcular(db, id, '2026-11-06', leerConfiguracion(db));
    expect(obtenerProceso(db, id)?.proximo_plazo).toBe('2026-11-10');
  });

  it('hito migrado que la fuente publica con otro valor: prevalece la fuente y queda DIFERENCIA', () => {
    const id = proceso();
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', '2026-11-18', 'MIGRACION', 'MANUAL', 'sistema')`).run(id);
    const r = aplicarFuente(db, id, ficha('2026-11-20'), { autor: 'sistema', hoy: '2026-11-05' });
    expect(r.diferencias).toBe(1);
    const h = hitosDe(db, id).find((x) => x.tipo === 'PRESENTACION');
    expect(h).toMatchObject({ fecha: '2026-11-20', fuente: 'FICHA_SEACE', estado_dato: 'CONFIRMADO' });
    expect(contar(`SELECT COUNT(*) n FROM historial WHERE tipo = 'DIFERENCIA'`)).toBe(1);
  });

  it('los datos abiertos no sobrescriben una fecha tomada de la ficha: generan aviso', () => {
    const id = proceso();
    aplicarFuente(db, id, ficha('2026-11-20'), { autor: usuario, hoy: '2026-11-05' });
    const r = aplicarFuente(db, id, { fuente: 'SEACE', campos: {}, hitos: [{ tipo: 'CONSULTAS', fecha: '2026-11-07' }] }, { autor: 'sistema', hoy: '2026-11-05' });
    expect(r.avisos).toHaveLength(1);
    expect(hitosDe(db, id).find((x) => x.tipo === 'CONSULTAS')?.fecha).toBe('2026-11-10');
  });

  it('los datos abiertos tampoco sobrescriben una fecha migrada del Excel: avisan y la cuentan', () => {
    // El hueco que costó 53 fechas el 02/12/2026: la guarda cubría la ficha y no lo migrado.
    const id = proceso();
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'INTEGRACION', '2026-11-13', 'MIGRACION', 'MANUAL', 'sistema')`).run(id);
    const r = aplicarFuente(db, id, { fuente: 'SEACE', campos: {}, hitos: [{ tipo: 'INTEGRACION', fecha: '2026-08-12' }] }, { autor: 'sistema', hoy: '2026-12-02' });
    expect(hitosDe(db, id).find((x) => x.tipo === 'INTEGRACION')?.fecha).toBe('2026-11-13');
    expect(r.diferencias).toBe(1);
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]).toContain('el registro del equipo');
  });

  it('un monto en cero no borra el valor referencial que ya existía', () => {
    const id = proceso();
    db.prepare('UPDATE procesos SET valor_referencial = 3902255.55 WHERE id = ?').run(id);
    aplicarFuente(db, id, { fuente: 'SEACE', campos: { valor_referencial: 0 }, hitos: [] }, { autor: 'sistema', hoy: '2026-12-02' });
    expect(obtenerProceso(db, id)?.valor_referencial).toBe(3902255.55);
  });

  it('los datos abiertos no pisan un monto que ya existe: avisan', () => {
    // GRL/UELS, 02/12/2026: el monto del Excel (el de la convocatoria vigente) fue reemplazado por
    // el de una convocatoria anulada que repetía la nomenclatura.
    const id = proceso();
    db.prepare('UPDATE procesos SET valor_referencial = 2311691.38 WHERE id = ?').run(id);
    const r = aplicarFuente(db, id, { fuente: 'SEACE', campos: { valor_referencial: 2499125.8 }, hitos: [] }, { autor: 'sistema', hoy: '2026-12-05' });
    expect(obtenerProceso(db, id)?.valor_referencial).toBe(2311691.38);
    expect(r.cambios).toBe(0);
    expect(r.avisos).toEqual(['MONTO: la plataforma dice 2311691.38 y los datos abiertos 2499125.8']);
  });

  it('una diferencia de céntimos en el monto no es un aviso', () => {
    const id = proceso();
    db.prepare('UPDATE procesos SET valor_referencial = 2000731 WHERE id = ?').run(id);
    const r = aplicarFuente(db, id, { fuente: 'SEACE', campos: { valor_referencial: 2000731.3 }, hitos: [] }, { autor: 'sistema', hoy: '2026-12-05' });
    expect(obtenerProceso(db, id)?.valor_referencial).toBe(2000731);
    expect(r.avisos).toEqual([]);
  });

  it('los datos abiertos sí rellenan un monto vacío', () => {
    const id = proceso();
    db.prepare('UPDATE procesos SET valor_referencial = NULL WHERE id = ?').run(id);
    const r = aplicarFuente(db, id, { fuente: 'SEACE', campos: { valor_referencial: 1500000 }, hitos: [] }, { autor: 'sistema', hoy: '2026-12-05' });
    expect(obtenerProceso(db, id)?.valor_referencial).toBe(1500000);
    expect(r.cambios).toBe(1);
  });

  it('el objeto que escribió el equipo no se pisa con el texto del portal', () => {
    const id = proceso();
    db.prepare('UPDATE procesos SET objeto = ? WHERE id = ?').run('Supervisión de la obra "Carretera Carpa"', id);
    const r = aplicarFuente(db, id, { fuente: 'SEACE', campos: { objeto: 'Supervisión de la obra ¿Carretera Carpa¿' }, hitos: [] }, { autor: 'sistema', hoy: '2026-12-02' });
    expect(obtenerProceso(db, id)?.objeto).toBe('Supervisión de la obra "Carretera Carpa"');
    // Tampoco avisa: difieren por construcción y el aviso diario enterraría a los que sí importan.
    expect(r.avisos).toHaveLength(0);
  });

  it('pero sí rellena el objeto cuando está vacío', () => {
    const id = proceso();
    db.prepare('UPDATE procesos SET objeto = NULL WHERE id = ?').run(id);
    aplicarFuente(db, id, { fuente: 'SEACE', campos: { objeto: 'Texto del portal' }, hitos: [] }, { autor: 'sistema', hoy: '2026-12-02' });
    expect(obtenerProceso(db, id)?.objeto).toBe('Texto del portal');
  });

  it('un dato ausente en la fuente no borra el último confirmado', () => {
    const id = proceso();
    aplicarFuente(db, id, ficha('2026-11-20'), { autor: usuario, hoy: '2026-11-05' });
    aplicarFuente(db, id, ficha('2026-11-20', { campos: { entidad: null } }), { autor: usuario, hoy: '2026-11-05' });
    expect(obtenerProceso(db, id)?.entidad).toBe('GOBIERNO REGIONAL DE PASCO');
  });

  it('plazo a un día hábil queda «Confirmar en el SEACE» si no viene de la ficha', () => {
    const id = proceso();
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', '2026-11-06', 'MIGRACION', 'MANUAL', 'sistema')`).run(id);
    recalcular(db, id, '2026-11-05', leerConfiguracion(db));
    expect(hitosDe(db, id)[0]?.estado_dato).toBe('CONFIRMAR_EN_SEACE');
    expect(obtenerProceso(db, id)).toMatchObject({ semaforo: 'ROJO', dias_habiles: 1 });
  });

  it('nulidad que retrotrae un proceso cerrado: se reactiva', () => {
    const id = proceso();
    const cfg = leerConfiguracion(db);
    recalcular(db, id, '2026-11-01', cfg, cicloDeVida({ estados: ['CANCELADO'], documentos: [], consultas_fin: null }, '2026-11-01'));
    expect(obtenerProceso(db, id)).toMatchObject({ semaforo: 'GRIS', cerrado_en: '2026-11-01' });
    recalcular(db, id, '2026-11-05', cfg, cicloDeVida({ estados: ['RETROTRAIDO_POR_RESOLUCION'], documentos: [], consultas_fin: null }, '2026-11-05'));
    expect(obtenerProceso(db, id)?.cerrado_en).toBeNull();
    expect(contar(`SELECT COUNT(*) n FROM historial WHERE tipo = 'REACTIVACION'`)).toBe(1);
  });
});

describe('propiedad de los campos y trazabilidad', () => {
  it('editar un campo de la fuente desde el tablero se rechaza sin escribir nada', () => {
    const id = proceso();
    expect(() => editarEquipo(db, id, { entidad: 'OTRA', cliente: 'TEC 4' }, usuario)).toThrow(ErrorPropiedad);
    expect(obtenerProceso(db, id)).toMatchObject({ entidad: null, cliente: null });
  });
  it('editar un campo del equipo queda en el historial con el usuario', () => {
    const id = proceso();
    expect(editarEquipo(db, id, { decision: 'PARTICIPAR', responsable_id: usuario }, usuario)).toBe(2);
    const h = db.prepare(`SELECT * FROM historial WHERE tipo = 'EDICION' AND campo = 'decision'`).get() as Record<string, string>;
    expect(h).toMatchObject({ autor: usuario, valor_anterior: 'POR_REVISAR', valor_nuevo: 'PARTICIPAR' });
  });
  it('el historial no admite UPDATE ni DELETE', () => {
    proceso();
    expect(() => db.prepare(`UPDATE historial SET autor = 'otro'`).run()).toThrow(/solo agregado/);
    expect(() => db.prepare(`DELETE FROM historial`).run()).toThrow(/solo agregado/);
  });
  it('dos ejecuciones simultáneas: la segunda no arranca', () => {
    const ins = db.prepare(`INSERT INTO ejecuciones (id, inicio, resultado, modo) VALUES (?, ?, 'EN_CURSO', 'PROGRAMADA')`);
    ins.run('E1', new Date().toISOString());
    expect(() => ins.run('E2', new Date().toISOString())).toThrow();
  });
  it('nomenclatura duplicada no se puede registrar dos veces', () => {
    proceso();
    expect(() => proceso()).toThrow(/UNIQUE/);
  });
  it('los cambios de configuración quedan en el historial sin proceso', () => {
    guardarConfiguracion(db, 'umbral_rojo', '3', usuario);
    expect(leerConfiguracion(db).umbrales.rojo).toBe(3);
    expect(contar(`SELECT COUNT(*) n FROM historial WHERE tipo = 'CONFIGURACION' AND proceso_id IS NULL`)).toBe(1);
  });
  it('feriados nacionales cargados al crear la base', () => {
    expect(leerConfiguracion(db).feriadosSet.has('2026-12-09')).toBe(true);
  });
});

import { limitesDiaLima } from '@/core/cartera/engine/deadlines';
describe('límites del día de Lima en UTC', () => {
  it('el 5 de noviembre en Lima va de 05:00 UTC del 5 a 05:00 UTC del 6', () => {
    expect(limitesDiaLima('2026-11-05')).toEqual({ desde: '2026-11-05T05:00:00.000Z', hasta: '2026-11-06T05:00:00.000Z' });
  });
});

describe('foco en procesos abiertos a postulación (decisión 34)', () => {
  it('separa abiertos de en evaluación según la fecha de presentación', async () => {
    const { contarTarjetas, listarCartera } = await import('@/core/cartera/db/consultas');
    const abierto = proceso('CP CON-SM-5-2026-CS-GRP-1');
    const pasado = proceso('CP CON-SM-6-2026-CS-GRP-1');
    aplicarFuente(db, abierto, ficha('2026-11-20'), { autor: usuario, hoy: '2026-11-09' });
    aplicarFuente(db, pasado, ficha('2026-11-06'), { autor: usuario, hoy: '2026-11-05' });
    const t = contarTarjetas(db, '2026-11-09');
    expect(t.abiertos).toBe(1);
    expect(t.enEvaluacion).toBe(1);
    expect(listarCartera(db, {}, '2026-11-09').map((p) => p.id)).toEqual([abierto]);
    expect(listarCartera(db, { vista: 'evaluacion' }, '2026-11-09').map((p) => p.id)).toEqual([pasado]);
    expect(listarCartera(db, { vista: 'todos' }, '2026-11-09')).toHaveLength(2);
  });

  it('no pide revisar la ficha de un proceso cuya presentación ya pasó', async () => {
    const { motivoRevision } = await import('@/core/cartera/engine/revision');
    const id = proceso();
    aplicarFuente(db, id, { ...ficha('2026-11-06'), hitos: [...ficha('2026-11-06').hitos, { tipo: 'BUENA_PRO', fecha: '2026-11-12' }] }, { autor: usuario, hoy: '2026-11-05' });
    recalcular(db, id, '2026-11-10', leerConfiguracion(db));
    expect(motivoRevision(db, id, '2026-11-10', leerConfiguracion(db))).toBeNull();
  });
});
