import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import {
  agregarItemCatalogo,
  agregarItemChecklist,
  aplicarChecklist,
  avanceDe,
  catalogo,
  desangrarActividad,
  editarItemCatalogo,
  marcarNoAplica,
  moverActividad,
  renombrarActividad,
  reordenarChecklist,
  sangrarActividad,
} from '@/core/postulaciones/checklist';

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
    const c = catalogo(db, true);
    expect(c.length).toBeGreaterThan(20);
    const pasos = [...new Set(c.map((x) => x.paso))].sort();
    expect(pasos).toEqual([3, 4, 6]);
  });

  it('marca como «si aplica» lo que no toda convocatoria pide', () => {
    const opcionales = catalogo(db, true).filter((x) => x.opcional).map((x) => x.nombre);
    expect(opcionales).toContain('Condición de MYPE');
    expect(opcionales).toContain('Metodología');
  });
});

describe('al decidir postular', () => {
  it('carga solo el checklist del paso, en el orden del catálogo', () => {
    const { postulacion } = postular();
    const tecnica = items(postulacion, 4);
    expect(tecnica[0]!.nombre).toBe('Personal clave');
    expect(tecnica.every((x) => x.catalogo_id !== null)).toBe(true);
    expect(items(postulacion, 3)[0]!.nombre).toBe('Requisitos del procedimiento');
  });

  it('no mete el checklist de un paso en otro', () => {
    const { postulacion } = postular();
    const nombres3 = items(postulacion, 3).map((x) => x.nombre);
    expect(nombres3).not.toContain('Elaborar la carátula');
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
    const uno = db.prepare('SELECT id FROM actividades WHERE paso_id = ? AND padre_id IS NOT NULL LIMIT 1').get(id) as { id: number };
    marcarNoAplica(db, uno.id, '2026-11-18T10:00:00Z');
    expect(avanceDe(db, id).total).toBe(total - 1);
  });

  it('marcar que no aplica borra el tilde de hecho, para que no cuente dos veces', () => {
    const { postulacion } = postular();
    const id = pasoId(postulacion, 4);
    const uno = db.prepare('SELECT id FROM actividades WHERE paso_id = ? AND padre_id IS NOT NULL LIMIT 1').get(id) as { id: number };
    db.prepare('UPDATE actividades SET hecha_en = ? WHERE id = ?').run('2026-11-18T09:00:00Z', uno.id);
    marcarNoAplica(db, uno.id, '2026-11-18T10:00:00Z');
    const r = db.prepare('SELECT hecha_en FROM actividades WHERE id = ?').get(uno.id) as { hecha_en: string | null };
    expect(r.hecha_en).toBeNull();
  });
});

describe('administrar el estándar', () => {
  it('un ítem desactivado deja de entrar en las convocatorias nuevas', () => {
    const uno = catalogo(db, true).find((x) => x.paso === 4 && x.padreId !== null)!;
    editarItemCatalogo(db, uno.id, { activo: false });
    const { postulacion } = postular();
    expect(items(postulacion, 4).map((x) => x.nombre)).not.toContain(uno.nombre);
  });

  it('lo que se agrega al estándar va al final de su paso', () => {
    const id = agregarItemCatalogo(db, 4, 'Adjuntar la carta de compromiso del socio');
    const delPaso = catalogo(db, true).filter((x) => x.paso === 4);
    expect(delPaso[delPaso.length - 1]!.id).toBe(id);
  });

  it('cambiar el estándar no toca las convocatorias ya cargadas', () => {
    const { postulacion } = postular();
    const uno = catalogo(db, true).find((x) => x.paso === 4 && x.padreId !== null)!;
    editarItemCatalogo(db, uno.id, { nombre: 'Otro nombre' });
    expect(items(postulacion, 4).map((x) => x.nombre)).toContain(uno.nombre);
  });
});

describe('los dos niveles', () => {
  it('los títulos no cuentan como tarea: su avance es el de sus hijos', () => {
    const { postulacion } = postular();
    const id = pasoId(postulacion, 4);
    const titulos = db.prepare('SELECT COUNT(*) c FROM actividades WHERE paso_id = ? AND padre_id IS NULL').get(id) as { c: number };
    const todas = db.prepare('SELECT COUNT(*) c FROM actividades WHERE paso_id = ?').get(id) as { c: number };
    expect(titulos.c).toBeGreaterThan(0);
    expect(avanceDe(db, id).total).toBe(todas.c - titulos.c);
  });

  it('cada tarea cuelga de su título', () => {
    const { postulacion } = postular();
    const id = pasoId(postulacion, 4);
    const sueltas = db.prepare('SELECT COUNT(*) c FROM actividades WHERE paso_id = ? AND padre_id IS NULL AND NOT EXISTS (SELECT 1 FROM actividades h WHERE h.padre_id = actividades.id)').get(id) as { c: number };
    expect(sueltas.c).toBe(0);
  });

  it('«lo que da puntaje» y sus cuatro factores entran como «si aplica»', () => {
    const { postulacion } = postular();
    const nombres = items(postulacion, 4).filter((x) => x.opcional).map((x) => x.nombre);
    expect(nombres).toContain('Documentación que otorga puntaje (factores de evaluación)');
    expect(nombres).toContain('Certificados ISO');
    expect(nombres).toContain('Condición de MYPE');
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

describe('editar el checklist de una convocatoria', () => {
  const hijos = (paso: number, postulacion: string) =>
    db
      .prepare('SELECT id, nombre, orden FROM actividades WHERE paso_id = ? AND padre_id IS NOT NULL ORDER BY orden, id')
      .all(pasoId(postulacion, paso)) as { id: number; nombre: string; orden: number }[];

  it('se renombra un ítem sin tocar el estándar', () => {
    const { postulacion } = postular();
    const uno = hijos(4, postulacion)[0]!;
    renombrarActividad(db, uno.id, '  Confirmar el plantel con Mónica  ');
    const ahora = db.prepare('SELECT nombre FROM actividades WHERE id = ?').get(uno.id) as { nombre: string };
    expect(ahora.nombre).toBe('Confirmar el plantel con Mónica');
    expect(catalogo(db, true).some((x) => x.nombre === 'Confirmar el plantel con Mónica')).toBe(false);
  });

  it('se mueve entre hermanos, y no se sale del grupo', () => {
    const { postulacion } = postular();
    const antes = hijos(4, postulacion).slice(0, 2).map((x) => x.id);
    expect(moverActividad(db, antes[1]!, 'ARRIBA')).toBe(true);
    expect(hijos(4, postulacion).slice(0, 2).map((x) => x.id)).toEqual([antes[1], antes[0]]);
  });

  it('el primero no sube y el último no baja', () => {
    const { postulacion } = postular();
    const lista = hijos(4, postulacion);
    expect(moverActividad(db, lista[0]!.id, 'ARRIBA')).toBe(false);
  });

  it('se agrega un ítem suelto y se lo cuelga de un título', () => {
    const { postulacion } = postular();
    const paso = pasoId(postulacion, 4);
    const titulo = db.prepare('SELECT id FROM actividades WHERE paso_id = ? AND padre_id IS NULL ORDER BY orden LIMIT 1').get(paso) as { id: number };
    const id = agregarItemChecklist(db, paso, 'Pedir la carta de compromiso del socio', '2026-11-20T10:00:00Z', titulo.id, U);
    const r = db.prepare('SELECT padre_id, nombre FROM actividades WHERE id = ?').get(id) as { padre_id: number; nombre: string };
    expect(r.padre_id).toBe(titulo.id);
    expect(r.nombre).toBe('Pedir la carta de compromiso del socio');
  });

  it('sangrar cuelga el ítem del hermano de arriba, y desangrar lo devuelve', () => {
    const { postulacion } = postular();
    const paso = pasoId(postulacion, 4);
    const a = agregarItemChecklist(db, paso, 'Primero', '2026-11-20T10:00:00Z', null, U);
    const b = agregarItemChecklist(db, paso, 'Segundo', '2026-11-20T10:00:00Z', null, U);
    expect(sangrarActividad(db, b)).toBe(true);
    expect((db.prepare('SELECT padre_id FROM actividades WHERE id = ?').get(b) as { padre_id: number }).padre_id).toBe(a);
    expect(desangrarActividad(db, b)).toBe(true);
    expect((db.prepare('SELECT padre_id FROM actividades WHERE id = ?').get(b) as { padre_id: number | null }).padre_id).toBeNull();
  });

  it('no se sangra más de dos niveles', () => {
    const { postulacion } = postular();
    const paso = pasoId(postulacion, 4);
    const titulo = db.prepare('SELECT id FROM actividades WHERE paso_id = ? AND padre_id IS NULL ORDER BY orden LIMIT 1').get(paso) as { id: number };
    const hijo = agregarItemChecklist(db, paso, 'Un hijo', '2026-11-20T10:00:00Z', titulo.id, U);
    const otro = agregarItemChecklist(db, paso, 'Otro hijo', '2026-11-20T10:00:00Z', titulo.id, U);
    void hijo;
    // «Otro hijo» ya está en el segundo nivel: sangrarlo lo pondría en un tercero.
    expect(sangrarActividad(db, otro)).toBe(false);
  });

  it('un título con hijos no se puede sangrar', () => {
    const { postulacion } = postular();
    const paso = pasoId(postulacion, 4);
    const titulos = db.prepare('SELECT id FROM actividades WHERE paso_id = ? AND padre_id IS NULL ORDER BY orden').all(paso) as { id: number }[];
    expect(sangrarActividad(db, titulos[1]!.id)).toBe(false);
  });
});

describe('guardar el orden entero después de arrastrar', () => {
  const arbol = (postulacion: string, numero: number) =>
    db
      .prepare('SELECT id, padre_id FROM actividades WHERE paso_id = ? ORDER BY orden, id')
      .all(pasoId(postulacion, numero)) as { id: number; padre_id: number | null }[];

  it('reescribe orden y jerarquía de una sola vez', () => {
    const { postulacion } = postular();
    const antes = arbol(postulacion, 3);
    const alReves = [...antes].reverse().map((x) => ({ id: x.id, padre: null }));
    reordenarChecklist(db, pasoId(postulacion, 3), alReves);
    expect(arbol(postulacion, 3).map((x) => x.id)).toEqual(alReves.map((x) => x.id));
    expect(arbol(postulacion, 3).every((x) => x.padre_id === null)).toBe(true);
  });

  it('rechaza una lista a la que le falta un ítem', () => {
    const { postulacion } = postular();
    const lista = arbol(postulacion, 3)
      .slice(1)
      .map((x) => ({ id: x.id, padre: null }));
    expect(() => reordenarChecklist(db, pasoId(postulacion, 3), lista)).toThrow(/mismos ítems/);
  });

  it('rechaza una tarea de otro paso', () => {
    const { postulacion } = postular();
    const lista = arbol(postulacion, 3).map((x) => ({ id: x.id, padre: null }));
    const ajeno = arbol(postulacion, 4)[0]!.id;
    lista[0] = { id: ajeno, padre: null };
    expect(() => reordenarChecklist(db, pasoId(postulacion, 3), lista)).toThrow(/no es de este paso/);
  });

  it('rechaza un tercer nivel', () => {
    const { postulacion } = postular();
    const lista = arbol(postulacion, 3).map((x) => ({ id: x.id, padre: null as number | null }));
    lista[1] = { id: lista[1]!.id, padre: lista[0]!.id };
    lista[2] = { id: lista[2]!.id, padre: lista[1]!.id };
    expect(() => reordenarChecklist(db, pasoId(postulacion, 3), lista)).toThrow(/dos niveles/);
  });

  it('rechaza una lista que repite una tarea', () => {
    const { postulacion } = postular();
    const lista = arbol(postulacion, 3).map((x) => ({ id: x.id, padre: null }));
    lista[1] = { id: lista[0]!.id, padre: null };
    expect(() => reordenarChecklist(db, pasoId(postulacion, 3), lista)).toThrow(/repite/);
  });

  it('una tarea no puede colgar de sí misma', () => {
    const { postulacion } = postular();
    const lista = arbol(postulacion, 3).map((x) => ({ id: x.id, padre: null as number | null }));
    lista[0] = { id: lista[0]!.id, padre: lista[0]!.id };
    expect(() => reordenarChecklist(db, pasoId(postulacion, 3), lista)).toThrow(/sí misma/);
  });
});
