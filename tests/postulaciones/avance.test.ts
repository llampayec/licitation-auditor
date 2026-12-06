import { describe, it, expect, beforeEach } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso, editarEquipo } from '@/core/cartera/db/repo';
import { leerConfiguracion, guardarConfiguracion } from '@/core/cartera/db/configuracion';
import {
  corregirFecha,
  ErrorCorreccion,
  marcarPunto,
  pasosDe,
  paso,
  postulacionDe,
  terminarPaso,
  iniciarPaso,
  puntosDe,
  asignarResponsable,
} from '@/core/postulaciones/db/repo';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { diasEnCancha, pasoMasLento, periodo, tiempoTotal, tonoPaso } from '@/core/postulaciones/engine/tiempos';
import {
  descartarOportunidad,
  ErrorOportunidad,
  postularOportunidad,
} from '@/core/postulaciones/engine/oportunidades';
import { crearOportunidad, obtenerOportunidad } from '@/core/postulaciones/db/repo';
import type { PasoPostulacion, Postulacion } from '@/core/postulaciones/db/schema';

let db: DB;
const usuario = 'u-monica';
const CTX = (procesoId: string) => ({ autor: usuario, procesoId });

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'monica@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(usuario);
});

function proceso(nom = 'CP CON-SM-5-2026-CS-GRP-1'): string {
  return db.transaction(() => crearProceso(db, { nomenclatura: nom, origen: 'SEACE', linea: 'HOSPITALES' }, usuario))();
}
const estados = (postId: string) => Object.fromEntries(pasosDe(db, postId).map((p) => [p.numero, p.estado]));

describe('transiciones automáticas', () => {
  it('abre la postulación con el paso 1 cerrado y el paso 2 en curso', () => {
    const id = proceso();
    const post = sincronizarPostulacion(db, id, { ahora: '2026-11-09T12:00:00.000Z' })!;
    const e = estados(post.id);
    expect(e[1]).toBe('TERMINADO');
    expect(e[2]).toBe('EN_CURSO');
    expect(e[4]).toBe('PENDIENTE');
    expect(post.situacion).toBe('EVALUANDO');
  });

  it('al decidir participar cierra el paso 2 y abre los pasos 3, 4 y 5', () => {
    const id = proceso();
    sincronizarPostulacion(db, id, { ahora: '2026-11-09T12:00:00.000Z' });
    editarEquipo(db, id, { decision: 'PARTICIPAR' }, usuario);
    const post = sincronizarPostulacion(db, id, { ahora: '2026-11-10T12:00:00.000Z' })!;
    const e = estados(post.id);
    expect(e[2]).toBe('TERMINADO');
    expect([e[3], e[4], e[5]]).toEqual(['EN_CURSO', 'EN_CURSO', 'EN_CURSO']);
    expect(post.decidida_en).toBe('2026-11-10T12:00:00.000Z');
    expect(post.situacion).toBe('EN_PREPARACION');
  });

  it('al descartar deja la postulación como no postulada y los pasos 3 a 12 sin aplicar', () => {
    const id = proceso();
    sincronizarPostulacion(db, id, { ahora: '2026-11-09T12:00:00.000Z' });
    editarEquipo(db, id, { decision: 'DESCARTADO' }, usuario);
    const post = sincronizarPostulacion(db, id, { ahora: '2026-11-10T12:00:00.000Z' })!;
    expect(post.situacion).toBe('NO_POSTULADA');
    const e = estados(post.id);
    expect(e[2]).toBe('TERMINADO');
    for (const n of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) expect(e[n]).toBe('NO_APLICA');
  });

  it('el paso 6 se abre cuando terminan la técnica y la económica', () => {
    const id = proceso();
    sincronizarPostulacion(db, id, { ahora: '2026-11-09T12:00:00.000Z' });
    editarEquipo(db, id, { decision: 'PARTICIPAR' }, usuario);
    const post = sincronizarPostulacion(db, id, { ahora: '2026-11-09T12:00:00.000Z' })!;
    terminarPaso(db, post.id, 4, '2026-11-12T10:00:00.000Z', 'EQUIPO', CTX(id));
    sincronizarPostulacion(db, id, { ahora: '2026-11-12T10:00:00.000Z' });
    expect(estados(post.id)[6]).toBe('PENDIENTE');
    terminarPaso(db, post.id, 5, '2026-11-13T09:00:00.000Z', 'EQUIPO', CTX(id));
    sincronizarPostulacion(db, id, { ahora: '2026-11-13T09:00:00.000Z' });
    expect(estados(post.id)[6]).toBe('EN_CURSO');
    expect(paso(db, post.id, 6)!.inicio).toBe('2026-11-13T09:00:00.000Z');
  });

  it('al marcar presentado cierra el paso 6 y abre el seguimiento', () => {
    const id = proceso();
    sincronizarPostulacion(db, id, { ahora: '2026-11-09T12:00:00.000Z' });
    editarEquipo(db, id, { decision: 'PRESENTADO' }, usuario);
    const post = sincronizarPostulacion(db, id, { ahora: '2026-11-20T12:00:00.000Z' })!;
    expect(post.situacion).toBe('PRESENTADA');
    const e = estados(post.id);
    expect([e[4], e[5], e[6]]).toEqual(['TERMINADO', 'TERMINADO', 'TERMINADO']);
    expect(e[7]).toBe('EN_CURSO');
  });

  it('una transición automática no pisa una marca que hizo una persona', () => {
    const id = proceso();
    sincronizarPostulacion(db, id, { ahora: '2026-11-09T12:00:00.000Z' });
    editarEquipo(db, id, { decision: 'PARTICIPAR' }, usuario);
    const post = sincronizarPostulacion(db, id, { ahora: '2026-11-09T12:00:00.000Z' })!;
    terminarPaso(db, post.id, 4, '2026-11-12T10:00:00.000Z', 'EQUIPO', CTX(id));
    editarEquipo(db, id, { decision: 'PRESENTADO' }, usuario);
    sincronizarPostulacion(db, id, { ahora: '2026-11-20T12:00:00.000Z' });
    const p4 = paso(db, post.id, 4)!;
    expect(p4.fin).toBe('2026-11-12T10:00:00.000Z');
    expect(p4.origen_fin).toBe('EQUIPO');
  });

  it('deshacer un descarte devuelve los pasos a pendiente sin borrar el historial', () => {
    const id = proceso();
    sincronizarPostulacion(db, id, { ahora: '2026-11-09T12:00:00.000Z' });
    editarEquipo(db, id, { decision: 'DESCARTADO' }, usuario);
    const post = sincronizarPostulacion(db, id, { ahora: '2026-11-10T12:00:00.000Z' })!;
    expect(estados(post.id)[4]).toBe('NO_APLICA');
    editarEquipo(db, id, { decision: 'PARTICIPAR' }, usuario);
    sincronizarPostulacion(db, id, { ahora: '2026-11-11T12:00:00.000Z' });
    expect(estados(post.id)[4]).toBe('EN_CURSO');
    const n = (db.prepare('SELECT COUNT(*) n FROM historial WHERE campo LIKE ?').get('paso.4.%') as { n: number }).n;
    expect(n).toBeGreaterThanOrEqual(2);
  });

  it('los pasos 9 a 11 dependen de la modalidad cuando el cliente gana', () => {
    const id = proceso();
    sincronizarPostulacion(db, id, { ahora: '2026-11-09T12:00:00.000Z' });
    editarEquipo(db, id, { decision: 'PRESENTADO' }, usuario);
    const post = sincronizarPostulacion(db, id, { ahora: '2026-11-20T12:00:00.000Z' })!;
    db.prepare(`UPDATE postulaciones SET situacion = 'GANADA', modalidad = 'A' WHERE id = ?`).run(post.id);
    sincronizarPostulacion(db, id, { ahora: '2026-12-01T12:00:00.000Z' });
    const e = estados(post.id);
    expect(e[8]).toBe('EN_CURSO');
    expect(e[9]).toBe('PENDIENTE');
    expect(e[11]).toBe('NO_APLICA');
  });
});

describe('marcas del equipo', () => {
  function enPreparacion() {
    const id = proceso();
    sincronizarPostulacion(db, id, { ahora: '2026-11-09T12:00:00.000Z' });
    editarEquipo(db, id, { decision: 'PARTICIPAR' }, usuario);
    const post = sincronizarPostulacion(db, id, { ahora: '2026-11-09T12:00:00.000Z' })!;
    return { id, post };
  }

  it('iniciar un paso ya iniciado no cambia su fecha', () => {
    const { id, post } = enPreparacion();
    expect(iniciarPaso(db, post.id, 4, '2026-11-11T08:00:00.000Z', 'EQUIPO', CTX(id))).toBe(false);
    expect(paso(db, post.id, 4)!.inicio).toBe('2026-11-09T12:00:00.000Z');
  });

  it('corregir una fecha exige motivo y guarda el valor anterior', () => {
    const { id, post } = enPreparacion();
    terminarPaso(db, post.id, 4, '2026-11-12T10:00:00.000Z', 'EQUIPO', CTX(id));
    expect(() => corregirFecha(db, post.id, 4, 'fin', '2026-11-11T10:00:00.000Z', '  ', CTX(id))).toThrow(ErrorCorreccion);
    corregirFecha(db, post.id, 4, 'fin', '2026-11-11T10:00:00.000Z', 'se registró un día tarde', CTX(id));
    const p = paso(db, post.id, 4)!;
    expect(p.fin).toBe('2026-11-11T10:00:00.000Z');
    expect(p.origen_fin).toBe('CORRECCION');
    const h = db.prepare('SELECT * FROM historial WHERE campo = ? ORDER BY id DESC').get('paso.4.fin.correccion') as {
      valor_anterior: string;
      valor_nuevo: string;
    };
    expect(h.valor_anterior).toBe('2026-11-12T10:00:00.000Z');
    expect(h.valor_nuevo).toContain('se registró un día tarde');
  });

  it('no deja poner un fin anterior al inicio', () => {
    const { id, post } = enPreparacion();
    terminarPaso(db, post.id, 4, '2026-11-12T10:00:00.000Z', 'EQUIPO', CTX(id));
    expect(() => corregirFecha(db, post.id, 4, 'fin', '2026-11-01T10:00:00.000Z', 'error', CTX(id))).toThrow(ErrorCorreccion);
  });

  it('marca puntos de control y asigna responsables con historial', () => {
    const { id, post } = enPreparacion();
    marcarPunto(db, post.id, 4, 1, '2026-11-10T09:00:00.000Z', CTX(id), 'Plantel y experiencia');
    marcarPunto(db, post.id, 4, 1, '2026-11-10T09:30:00.000Z', CTX(id), 'Plantel y experiencia');
    const p4 = paso(db, post.id, 4)!;
    expect(puntosDe(db, p4.id)).toHaveLength(1);
    asignarResponsable(db, post.id, 4, 'Flavio', CTX(id));
    expect(paso(db, post.id, 4)!.responsable_nombre).toBe('Flavio');
    const n = (db.prepare('SELECT COUNT(*) n FROM historial WHERE campo LIKE ?').get('paso.4.%') as { n: number }).n;
    expect(n).toBeGreaterThanOrEqual(2);
  });
});

describe('tiempo en cancha y periodo', () => {
  const feriados = new Set(['2026-12-25']);
  const pasoFalso = (inicio: string | null, fin: string | null, estado = 'EN_CURSO'): PasoPostulacion => ({
    id: 1, postulacion_id: 'POS-0001', numero: 4, estado: estado as PasoPostulacion['estado'],
    responsable_id: null, responsable_nombre: null, inicio, fin, origen_inicio: null, origen_fin: null,
  });

  it('cuenta días hábiles y no cuenta fines de semana ni feriados', () => {
    expect(diasEnCancha(pasoFalso('2026-11-09T09:00:00Z', '2026-11-13T09:00:00Z'), '2026-11-20', feriados)).toBe(4);
    expect(diasEnCancha(pasoFalso('2026-11-06T09:00:00Z', '2026-11-09T09:00:00Z'), '2026-11-20', feriados)).toBe(1);
    expect(diasEnCancha(pasoFalso('2026-12-24T09:00:00Z', '2026-12-28T09:00:00Z'), '2026-12-30', feriados)).toBe(1);
  });

  it('un paso en curso cuenta hasta hoy y uno sin inicio no cuenta', () => {
    expect(diasEnCancha(pasoFalso('2026-11-09T09:00:00Z', null), '2026-11-11', feriados)).toBe(2);
    expect(diasEnCancha(pasoFalso(null, null), '2026-11-11', feriados)).toBeNull();
  });

  it('elige el paso en curso con más días', () => {
    const pasos = [pasoFalso('2026-11-09T09:00:00Z', null), { ...pasoFalso('2026-11-02T09:00:00Z', null), numero: 5 }];
    expect(pasoMasLento(pasos, '2026-11-13', feriados)!.numero).toBe(5);
  });

  it('el tono compara los días del paso con lo que falta para presentar', () => {
    expect(tonoPaso(1, 10)).toBe('VERDE');
    expect(tonoPaso(6, 10)).toBe('AMBAR');
    expect(tonoPaso(11, 10)).toBe('ROJO');
    expect(tonoPaso(3, null)).toBe('NEUTRO');
  });

  it('clasifica antes o después según la fecha de la decisión', () => {
    const post = { decidida_en: '2026-11-05T10:00:00Z' } as Postulacion;
    expect(periodo(post, '2026-11-10')).toBe('ANTES');
    expect(periodo({ decidida_en: '2026-11-11T10:00:00Z' } as Postulacion, '2026-11-10')).toBe('DESPUES');
    expect(periodo({ decidida_en: null } as Postulacion, '2026-11-10')).toBe('SIN_DECIDIR');
  });

  it('el tiempo total va de la decisión al envío', () => {
    const post = { decidida_en: '2026-11-09T10:00:00Z' } as Postulacion;
    const pasos = [{ ...pasoFalso('2026-11-09T10:00:00Z', '2026-11-16T10:00:00Z', 'TERMINADO'), numero: 6 }];
    expect(tiempoTotal(post, pasos, '2026-11-20', feriados)).toBe(5);
  });
});

describe('bandeja de oportunidades', () => {
  function unaOportunidad() {
    return crearOportunidad(
      db,
      {
        ocid: 'ocds-dgv273-seacev3-9',
        nomenclatura: 'CP CON-SM-9-2026-GRP-1',
        entidad: 'GOBIERNO REGIONAL DE PASCO',
        objeto: 'CONSULTORIA DE OBRA PARA LA SUPERVISION DEL HOSPITAL',
        tipo: 'Concurso Público para Consultoría',
        valor_referencial: 2_500_000,
        publicada_en: '2026-11-05',
        linea_sugerida: 'HOSPITALES',
        criterio_id: 1,
      },
      '2026-11-06T15:00:00.000Z',
    )!;
  }

  it('postular crea el proceso en la cartera con los pasos 1 y 2 cerrados', () => {
    const o = unaOportunidad();
    const procesoId = postularOportunidad(db, o.id, usuario);
    const post = postulacionDe(db, procesoId)!;
    const p1 = paso(db, post.id, 1)!;
    expect(p1.inicio?.slice(0, 10)).toBe('2026-11-05');
    expect(p1.fin).toBe('2026-11-06T15:00:00.000Z');
    expect(paso(db, post.id, 2)!.inicio).toBe('2026-11-06T15:00:00.000Z');
    expect(paso(db, post.id, 2)!.estado).toBe('TERMINADO');
    expect(post.situacion).toBe('EN_PREPARACION');
    expect(estados(post.id)[4]).toBe('EN_CURSO');
    const proc = db.prepare('SELECT * FROM procesos WHERE id = ?').get(procesoId) as { decision: string; linea: string; ocid: string };
    expect(proc.decision).toBe('PARTICIPAR');
    expect(proc.linea).toBe('HOSPITALES');
    expect(proc.ocid).toBe('ocds-dgv273-seacev3-9');
    expect(obtenerOportunidad(db, o.id)!.estado).toBe('EN_CARTERA');
  });

  it('descartar exige un motivo de la lista y no crea nada en la cartera', () => {
    const o = unaOportunidad();
    expect(() => descartarOportunidad(db, o.id, '', usuario)).toThrow(ErrorOportunidad);
    expect(() => descartarOportunidad(db, o.id, 'porque sí', usuario)).toThrow(ErrorOportunidad);
    descartarOportunidad(db, o.id, 'Monto fuera de rango', usuario, 'muy pequeño');
    const d = obtenerOportunidad(db, o.id)!;
    expect(d.estado).toBe('DESCARTADA');
    expect(d.motivo_descarte).toBe('Monto fuera de rango');
    expect(d.decidida_por).toBe(usuario);
    expect((db.prepare('SELECT COUNT(*) n FROM procesos').get() as { n: number }).n).toBe(0);
  });

  it('la fecha de corte decide el periodo y se puede cambiar', () => {
    const o = unaOportunidad();
    const procesoId = postularOportunidad(db, o.id, usuario);
    const post = postulacionDe(db, procesoId)!;
    // La decisión se toma «ahora»: un corte un año adelante la deja antes; uno de 2020, después.
    expect(periodo(post, '2099-01-01')).toBe('ANTES');
    guardarConfiguracion(db, 'postulacion_fecha_corte', '2020-01-01', usuario);
    const corte = (db.prepare(`SELECT valor FROM configuracion WHERE clave = 'postulacion_fecha_corte'`).get() as { valor: string }).valor;
    expect(periodo(post, corte)).toBe('DESPUES');
    expect(leerConfiguracion(db).umbrales.rojo).toBe(2);
  });
});
