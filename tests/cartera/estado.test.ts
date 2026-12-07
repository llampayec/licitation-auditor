import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso, obtenerProceso } from '@/core/cartera/db/repo';
import { anotarResultadoProceso, decidirProceso, pasarAPresentadas } from '@/core/cartera/decision';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { recalcular } from '@/core/cartera/engine/recalculo';
import { cicloDeVida } from '@/core/cartera/engine/lifecycle';
import { estadoDe, faltaResultado, motivoCierre } from '@/core/cartera/estado';
import { postulacionDe } from '@/core/postulaciones/db/repo';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { incorporarRadar } from '@/core/postulaciones/engine/incorporacion';
import { PASOS_CHECKLIST } from '@/core/postulaciones/db/schema';

let db: DB;
const U = 'u-monica';
const HOY = '2026-12-07';
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
  n = 0;
});

function convocatoria(presentacion: string | null): string {
  const id = db.transaction(() => crearProceso(db, { nomenclatura: `CP-${++n}-2026`, origen: 'SEACE', linea: 'HOSPITALES', objeto: 'SUPERVISIÓN' }, U))();
  if (presentacion) {
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', ?, 'SEACE', 'CONFIRMADO', 'sistema')`).run(id, presentacion);
  }
  return id;
}

const estado = (id: string) => {
  const p = obtenerProceso(db, id)!;
  return estadoDe(p.decision, p.cerrado_en);
};
const historial = (id: string, campo: string) =>
  (db.prepare('SELECT valor_nuevo, autor FROM historial WHERE proceso_id = ? AND campo = ? ORDER BY id').all(id, campo) as { valor_nuevo: string; autor: string }[]).map(
    (h) => h.valor_nuevo,
  );

describe('un solo estado por convocatoria', () => {
  it('la fecha de cierre manda sobre la decisión', () => {
    expect(estadoDe('PARTICIPAR', null)).toBe('PREPARANDO');
    expect(estadoDe('PARTICIPAR', '2026-12-01')).toBe('CERRADA');
    expect(estadoDe('PRESENTADO', null)).toBe('PRESENTADA');
    // El REVISAR retirado: la migración 050 lo pasó a Por evaluar y una fila que quedara se muestra así.
    expect(estadoDe('EVALUANDO', null)).toBe('POR_REVISAR');
    expect(estadoDe('POR_REVISAR', null)).toBe('POR_REVISAR');
  });

  it('el motivo de una cerrada es el resultado si lo hay, y si no, lo que la cerró', () => {
    expect(motivoCierre('PRESENTADO', 'GANO', null)).toBe('Ganada');
    expect(motivoCierre('DESCARTADO', null, null)).toBe('Descartada');
    expect(motivoCierre('PRESENTADO', null, null)).toBe('Presentada, sin resultado');
    expect(motivoCierre('POR_REVISAR', null, null)).toBe('Sin GBO');
    expect(motivoCierre('PARTICIPAR', null, 'CANCELADO')).toBe('En preparación, sin presentar: el proceso se canceló');
  });

  it('falta el resultado de una presentada cuando pasó la buena pro o se cerró, y nunca de otra', () => {
    const f = { decision: 'PRESENTADO', resultado: null, buenaPro: '2026-12-05', cerradoEn: null };
    expect(faltaResultado(f, HOY)).toBe(true);
    expect(faltaResultado({ ...f, buenaPro: '2026-12-10' }, HOY)).toBe(false);
    expect(faltaResultado({ ...f, buenaPro: null, cerradoEn: '2026-12-01' }, HOY)).toBe(true);
    expect(faltaResultado({ ...f, resultado: 'NO_GANO' }, HOY)).toBe(false);
    expect(faltaResultado({ ...f, decision: 'PARTICIPAR' }, HOY)).toBe(false);
  });
});

describe('decidir', () => {
  it('una por evaluar no tiene propuesta ni lista de tareas', () => {
    const p = convocatoria('2026-12-20');
    sincronizarPostulacion(db, p, { autor: U });
    expect(postulacionDe(db, p)).toBeUndefined();
  });

  it('la lista se carga una vez: lo que el estándar agregue después no aparece en una propuesta ya armada', () => {
    const p = convocatoria('2026-12-20');
    decidirProceso(db, p, 'PARTICIPAR', U, HOY);
    const cuenta = () => (db.prepare('SELECT COUNT(*) n FROM actividades a JOIN pasos_postulacion pp ON pp.id = a.paso_id WHERE pp.postulacion_id = ?').get(postulacionDe(db, p)!.id) as { n: number }).n;
    const antes = cuenta();
    db.prepare(`INSERT INTO actividades_catalogo (paso, nombre, orden, activo) VALUES (3, 'Tarea nueva del estándar', 999, 1)`).run();
    sincronizarPostulacion(db, p, { autor: U });
    expect(cuenta()).toBe(antes);
  });

  it('preparar la propuesta trae la lista de tareas completa', () => {
    const p = convocatoria('2026-12-20');
    decidirProceso(db, p, 'PARTICIPAR', U, HOY);
    expect(estado(p)).toBe('PREPARANDO');
    const post = postulacionDe(db, p)!;
    const pasos = (db.prepare('SELECT numero FROM pasos_postulacion WHERE postulacion_id = ? ORDER BY numero').all(post.id) as { numero: number }[]).map((x) => x.numero);
    expect(pasos).toEqual([...PASOS_CHECKLIST]);
    const tareas = db.prepare('SELECT COUNT(*) n FROM actividades a JOIN pasos_postulacion pp ON pp.id = a.paso_id WHERE pp.postulacion_id = ?').get(post.id) as { n: number };
    expect(tareas.n).toBeGreaterThan(0);
  });

  it('descartar la manda al histórico en el acto, y volver a evaluar la reabre', () => {
    const p = convocatoria('2026-12-20');
    decidirProceso(db, p, 'DESCARTADO', U, HOY);
    expect(estado(p)).toBe('CERRADA');
    expect(obtenerProceso(db, p)!.cerrado_en).toBe(HOY);
    decidirProceso(db, p, 'POR_REVISAR', U, HOY);
    expect(estado(p)).toBe('POR_REVISAR');
    expect(historial(p, 'cierre')).toEqual(['Cerrada: descartada', 'Reabierta: por evaluar']);
  });

  it('anotar el resultado cierra la convocatoria con ese motivo', () => {
    const p = convocatoria('2026-12-01');
    decidirProceso(db, p, 'PARTICIPAR', U, HOY);
    db.prepare("UPDATE procesos SET decision = 'PRESENTADO' WHERE id = ?").run(p);
    anotarResultadoProceso(db, p, { resultado: 'NO_GANO', fuente: 'MANUAL' }, U, HOY);
    expect(estado(p)).toBe('CERRADA');
    expect(postulacionDe(db, p)!.resultado).toBe('NO_GANO');
    expect(historial(p, 'cierre')).toEqual(['Cerrada: No ganada']);
  });
});

describe('una en preparación pasa sola a Presentada', () => {
  it('al día siguiente de su presentación, y lo deja en el historial a nombre del sistema', () => {
    const p = convocatoria('2026-12-06');
    decidirProceso(db, p, 'PARTICIPAR', U, '2026-12-01');
    expect(pasarAPresentadas(db, HOY)).toEqual([p]);
    expect(estado(p)).toBe('PRESENTADA');
    const h = db.prepare(`SELECT autor, valor_nuevo FROM historial WHERE proceso_id = ? AND campo = 'decision' ORDER BY id DESC LIMIT 1`).get(p);
    expect(h).toEqual({ autor: 'sistema', valor_nuevo: 'PRESENTADO' });
  });

  it('el mismo día de la presentación todavía no', () => {
    const p = convocatoria(HOY);
    decidirProceso(db, p, 'PARTICIPAR', U, HOY);
    expect(pasarAPresentadas(db, HOY)).toEqual([]);
    expect(estado(p)).toBe('PREPARANDO');
  });

  it('salvo que esté elevada al OECE sin pronunciamiento', () => {
    const p = convocatoria('2026-12-03');
    decidirProceso(db, p, 'PARTICIPAR', U, '2026-12-01');
    db.prepare(
      `INSERT INTO acciones_seace (proceso_id, categoria, fecha, accion, leida_en, autor) VALUES (?, 'ELEVACION', '2026-12-02', 'Elevacion de observaciones', '2026-12-02T09:00:00Z', 'sistema')`,
    ).run(p);
    expect(pasarAPresentadas(db, HOY)).toEqual([]);
    expect(estado(p)).toBe('PREPARANDO');
  });

  it('lo hace la misma pasada que trae el radar a la cartera, que dice cuántas movió', () => {
    const p = convocatoria('2026-12-04');
    decidirProceso(db, p, 'PARTICIPAR', U, '2026-12-01');
    expect(incorporarRadar(db, HOY).presentadas).toBe(1);
    expect(estado(p)).toBe('PRESENTADA');
  });
});

describe('lo que la pantalla ya no ofrece tampoco se acepta', () => {
  const presentar = (p: string) => {
    decidirProceso(db, p, 'PARTICIPAR', U, '2026-12-01');
    db.prepare("UPDATE procesos SET decision = 'PRESENTADO' WHERE id = ?").run(p);
  };

  it('una presentada sólo puede descartarse', () => {
    const p = convocatoria('2026-12-01');
    presentar(p);
    expect(() => decidirProceso(db, p, 'POR_REVISAR', U, HOY)).toThrow(/sólo se puede descartar/);
    expect(() => decidirProceso(db, p, 'PARTICIPAR', U, HOY)).toThrow(/sólo se puede descartar/);
    decidirProceso(db, p, 'DESCARTADO', U, HOY);
    expect(estado(p)).toBe('CERRADA');
  });

  it('con resultado anotado la decisión ya no cambia', () => {
    const p = convocatoria('2026-12-01');
    presentar(p);
    anotarResultadoProceso(db, p, { resultado: 'GANO', monto_adjudicado: 1_000_000, fuente: 'MANUAL' }, U, HOY);
    expect(() => decidirProceso(db, p, 'DESCARTADO', U, HOY)).toThrow(/ya tiene resultado/);
  });

  it('no se anota resultado en lo que GBO no presentó, aunque tenga una propuesta vieja', () => {
    const p = convocatoria('2026-12-01');
    decidirProceso(db, p, 'PARTICIPAR', U, '2026-11-20');
    db.prepare("UPDATE procesos SET decision = 'POR_REVISAR' WHERE id = ?").run(p);
    expect(() => anotarResultadoProceso(db, p, { resultado: 'GANO', fuente: 'SEACE' }, U, HOY)).toThrow(/Sólo una convocatoria presentada/);
    expect(estado(p)).toBe('POR_REVISAR');
  });

  it('corregir una ganada a no ganada borra el monto adjudicado', () => {
    const p = convocatoria('2026-12-01');
    presentar(p);
    anotarResultadoProceso(db, p, { resultado: 'GANO', monto_adjudicado: 1_000_000, fuente: 'MANUAL' }, U, HOY);
    anotarResultadoProceso(db, p, { resultado: 'NO_GANO', fuente: 'MANUAL' }, U, HOY);
    expect(postulacionDe(db, p)!.monto_adjudicado).toBeNull();
  });

  it('volver a evaluar no reabre una que ya terminó por fecha; preparar la propuesta sí', () => {
    const p = convocatoria('2026-11-20');
    decidirProceso(db, p, 'DESCARTADO', U, HOY);
    expect(() => decidirProceso(db, p, 'POR_REVISAR', U, HOY)).toThrow(/«Volver a evaluar» no la reabre/);
    expect(estado(p)).toBe('CERRADA');
    decidirProceso(db, p, 'PARTICIPAR', U, HOY);
    expect(estado(p)).toBe('PREPARANDO');
  });

  it('volver a evaluar no reabre lo que el registro cerró, aunque no tenga fecha de presentación', () => {
    const p = convocatoria(null);
    recalcular(db, p, HOY, leerConfiguracion(db), cicloDeVida({ estados: ['CONSENTIDO'], documentos: [], consultas_fin: null }, HOY));
    expect(estado(p)).toBe('CERRADA');
    expect(() => decidirProceso(db, p, 'POR_REVISAR', U, HOY)).toThrow(/«Volver a evaluar» no la reabre/);
  });

  it('volver a evaluar sí reabre una descartada cuya presentación está por delante', () => {
    const p = convocatoria('2026-12-20');
    decidirProceso(db, p, 'DESCARTADO', U, HOY);
    decidirProceso(db, p, 'POR_REVISAR', U, HOY);
    expect(estado(p)).toBe('POR_REVISAR');
  });
});

describe('la corrida diaria del registro no deshace los cierres de GBO', () => {
  const activo = cicloDeVida({ estados: ['CONVOCADO'], documentos: [{ tipo: 'awardNotice', titulo: 'Buena pro', fecha: null }], consultas_fin: null }, HOY);

  it('una cerrada sin GBO sigue cerrada aunque el registro la muestre activa', () => {
    const p = convocatoria('2026-11-20');
    incorporarRadar(db, HOY);
    expect(estado(p)).toBe('CERRADA');
    recalcular(db, p, HOY, leerConfiguracion(db), activo);
    expect(estado(p)).toBe('CERRADA');
  });

  it('una con resultado sigue cerrada aunque el registro vuelva a mostrarla activa', () => {
    const p = convocatoria('2026-12-01');
    const cfg = leerConfiguracion(db);
    decidirProceso(db, p, 'PARTICIPAR', U, '2026-11-20');
    db.prepare("UPDATE procesos SET decision = 'PRESENTADO' WHERE id = ?").run(p);
    // Cerrada por el registro primero: es el caso que la corrida sí reabriría si no mirara el resultado.
    recalcular(db, p, HOY, cfg, cicloDeVida({ estados: ['CONSENTIDO'], documentos: [], consultas_fin: null }, HOY));
    anotarResultadoProceso(db, p, { resultado: 'NO_GANO', fuente: 'MANUAL' }, U, HOY);
    recalcular(db, p, HOY, cfg, activo);
    expect(estado(p)).toBe('CERRADA');
  });

  it('una retrotracción no reabre lo que GBO no tomó y ya terminó por fecha', () => {
    const p = convocatoria('2026-11-20');
    incorporarRadar(db, HOY);
    const retrotraida = cicloDeVida({ estados: ['RETROTRAIDO_POR_RESOLUCION'], documentos: [], consultas_fin: null }, HOY);
    recalcular(db, p, HOY, leerConfiguracion(db), retrotraida);
    expect(estado(p)).toBe('CERRADA');
  });

  it('lo que cerró el registro sí se reabre si el registro vuelve a activarlo', () => {
    const p = convocatoria('2026-12-20');
    const cfg = leerConfiguracion(db);
    recalcular(db, p, HOY, cfg, cicloDeVida({ estados: ['CANCELADO'], documentos: [], consultas_fin: null }, HOY));
    expect(estado(p)).toBe('CERRADA');
    recalcular(db, p, HOY, cfg, cicloDeVida({ estados: ['CONVOCADO'], documentos: [], consultas_fin: null }, HOY));
    expect(estado(p)).toBe('POR_REVISAR');
  });
});
