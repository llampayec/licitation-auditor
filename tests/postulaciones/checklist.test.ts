import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { agregarItemCatalogo, aplicarChecklist, avanceDe, catalogo, editarItemCatalogo, marcarNoAplica } from '@/core/postulaciones/checklist';

let db: DB;
const U = 'u-monica';

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
});

/** Una convocatoria que el equipo decidió postular, con sus pasos ya abiertos. */
function postular(): { proceso: string; postulacion: string } {
  const proceso = db.transaction(() =>
    crearProceso(db, { nomenclatura: 'CP-1-2026', origen: 'SEACE', linea: 'CARRETERAS', objeto: 'SUPERVISIÓN' }, U),
  )();
  db.prepare("UPDATE procesos SET decision = 'PARTICIPAR' WHERE id = ?").run(proceso);
  const post = sincronizarPostulacion(db, proceso, { autor: U });
  return { proceso, postulacion: post!.id };
}

const pasoId = (postulacion: string, numero: number) =>
  (db.prepare('SELECT id FROM pasos_postulacion WHERE postulacion_id = ? AND numero = ?').get(postulacion, numero) as { id: number }).id;

const items = (postulacion: string, numero: number) =>
  db.prepare('SELECT nombre, opcional, catalogo_id FROM actividades WHERE paso_id = ? ORDER BY id').all(pasoId(postulacion, numero)) as {
    nombre: string;
    opcional: number;
    catalogo_id: number | null;
  }[];

describe('el catálogo', () => {
  it('trae el checklist de GBO repartido en los pasos que corresponden', () => {
    const c = catalogo(db);
    expect(c.length).toBeGreaterThan(20);
    const pasos = [...new Set(c.map((x) => x.paso))].sort();
    expect(pasos).toEqual([3, 4, 6]);
  });

  it('marca como «si aplica» lo que no toda convocatoria pide', () => {
    const opcionales = catalogo(db).filter((x) => x.opcional).map((x) => x.nombre);
    expect(opcionales).toContain('MYPE');
    expect(opcionales).toContain('Metodología');
  });
});

describe('al decidir postular', () => {
  it('carga solo el checklist del paso, en el orden del catálogo', () => {
    const { postulacion } = postular();
    const tecnica = items(postulacion, 4);
    expect(tecnica[0]!.nombre).toBe('Personal clave: confirmar a quién tenemos y buscar a quien falte');
    expect(tecnica.every((x) => x.catalogo_id !== null)).toBe(true);
    expect(items(postulacion, 3)[0]!.nombre).toBe('Revisar las bases');
  });

  it('no mete el checklist de un paso en otro', () => {
    const { postulacion } = postular();
    const nombres3 = items(postulacion, 3).map((x) => x.nombre);
    expect(nombres3).not.toContain('Carátula');
  });

  it('una convocatoria que solo se evalúa no recibe nada', () => {
    const proceso = db.transaction(() =>
      crearProceso(db, { nomenclatura: 'CP-2-2026', origen: 'SEACE', linea: 'COLEGIOS', objeto: 'MEJORAMIENTO' }, U),
    )();
    const post = sincronizarPostulacion(db, proceso, { autor: U });
    const n = db
      .prepare('SELECT COUNT(*) c FROM actividades a JOIN pasos_postulacion pp ON pp.id = a.paso_id WHERE pp.postulacion_id = ?')
      .get(post!.id) as { c: number };
    expect(n.c).toBe(0);
  });

  it('volver a sincronizar no duplica el checklist', () => {
    const { proceso, postulacion } = postular();
    const antes = items(postulacion, 4).length;
    sincronizarPostulacion(db, proceso, { autor: U });
    sincronizarPostulacion(db, proceso, { autor: U });
    expect(items(postulacion, 4).length).toBe(antes);
  });
});

describe('el avance del paso', () => {
  it('cuenta lo hecho y deja los «si aplica» fuera de lo que bloquea', () => {
    const { postulacion } = postular();
    const id = pasoId(postulacion, 4);
    const a = avanceDe(db, id);
    expect(a.hechas).toBe(0);
    expect(a.opcionalesSinTocar).toBeGreaterThan(0);
    expect(a.pendientes).toBe(a.total - a.opcionalesSinTocar);
  });

  it('lo marcado como que no aplica sale de la cuenta', () => {
    const { postulacion } = postular();
    const id = pasoId(postulacion, 4);
    const total = avanceDe(db, id).total;
    const uno = db.prepare('SELECT id FROM actividades WHERE paso_id = ? LIMIT 1').get(id) as { id: number };
    marcarNoAplica(db, uno.id, '2026-11-18T10:00:00Z');
    expect(avanceDe(db, id).total).toBe(total - 1);
  });

  it('marcar que no aplica borra el tilde de hecho, para que no cuente dos veces', () => {
    const { postulacion } = postular();
    const id = pasoId(postulacion, 4);
    const uno = db.prepare('SELECT id FROM actividades WHERE paso_id = ? LIMIT 1').get(id) as { id: number };
    db.prepare('UPDATE actividades SET hecha_en = ? WHERE id = ?').run('2026-11-18T09:00:00Z', uno.id);
    marcarNoAplica(db, uno.id, '2026-11-18T10:00:00Z');
    const r = db.prepare('SELECT hecha_en FROM actividades WHERE id = ?').get(uno.id) as { hecha_en: string | null };
    expect(r.hecha_en).toBeNull();
  });
});

describe('administrar el estándar', () => {
  it('un ítem desactivado deja de entrar en las convocatorias nuevas', () => {
    const uno = catalogo(db).find((x) => x.paso === 4)!;
    editarItemCatalogo(db, uno.id, { activo: false });
    const { postulacion } = postular();
    expect(items(postulacion, 4).map((x) => x.nombre)).not.toContain(uno.nombre);
  });

  it('lo que se agrega al estándar va al final de su paso', () => {
    const id = agregarItemCatalogo(db, 4, 'Adjuntar la carta de compromiso del socio');
    const delPaso = catalogo(db).filter((x) => x.paso === 4);
    expect(delPaso[delPaso.length - 1]!.id).toBe(id);
  });

  it('cambiar el estándar no toca las convocatorias ya cargadas', () => {
    const { postulacion } = postular();
    const uno = catalogo(db).find((x) => x.paso === 4)!;
    editarItemCatalogo(db, uno.id, { nombre: 'Otro nombre' });
    expect(items(postulacion, 4).map((x) => x.nombre)).toContain(uno.nombre);
  });
});

describe('aplicar el checklist a mano', () => {
  it('es inofensivo repetirlo: no agrega lo que ya está', () => {
    const { postulacion } = postular();
    const id = pasoId(postulacion, 4);
    expect(aplicarChecklist(db, id, 4, '2026-11-18T10:00:00Z', null)).toBe(0);
  });

  it('un paso sin checklist en el catálogo no recibe nada', () => {
    const { postulacion } = postular();
    const id = pasoId(postulacion, 3);
    expect(aplicarChecklist(db, id, 99, '2026-11-18T10:00:00Z', null)).toBe(0);
  });
});
