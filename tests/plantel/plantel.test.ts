import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { cargos, canonico, porCargo } from '@/core/plantel/cargos';
import { agregarFila, asignar, candidatos, crearPlantel, filas, guardarComoPlantilla, plantillas, reparos } from '@/core/plantel/repo';
import { leerRequisitosDePersonal } from '@/core/plantel/requisitos';
import { crearExperiencia, crearProfesional } from '@/core/repositorio/repo';

let db: DB;

beforeEach(() => {
  db = abrirBase(':memory:');
});

describe('cargos canónicos', () => {
  it('resuelve las variantes de escritura a un solo nombre', () => {
    const lista = cargos(db);
    expect(canonico(lista, 'Especialista de estructuras')).toBe('Especialista en estructuras');
    expect(canonico(lista, 'especialista en estructuras')).toBe('Especialista en estructuras');
    expect(canonico(lista, 'Ingeniera de calidad')).toBe('Especialista en calidad');
    expect(canonico(lista, 'Supervisor de obras civiles')).toBe('Jefe de supervisión');
  });

  it('deja pasar un cargo que no conoce en vez de inventarle uno', () => {
    expect(canonico(cargos(db), 'Especialista en voladura controlada')).toBe('Especialista en voladura controlada');
    expect(canonico(cargos(db), '   ')).toBeNull();
  });

  it('agrupa por el cargo canónico, en el orden en que se arma un plantel', () => {
    const gente = [
      { n: 'Ana', c: 'Especialista de estructuras' },
      { n: 'Beto', c: 'Especialista en estructuras' },
      { n: 'Carmen', c: 'Jefe de supervisión' },
    ];
    const g = porCargo(cargos(db), gente, (x) => x.c);
    expect([...g.keys()]).toEqual(['Jefe de supervisión', 'Especialista en estructuras']);
    expect(g.get('Especialista en estructuras')!.map((x) => x.n)).toEqual(['Ana', 'Beto']);
  });
});

describe('armado del plantel', () => {
  const conAnios = (nombres: string, cargo: string, anios: number) => {
    const id = crearProfesional(db, { nombres, colegiatura: 'CIP 1', cargo_habitual: cargo } as never, 'u1');
    const hoy = new Date();
    const inicio = new Date(hoy.getTime() - anios * 365 * 86_400_000).toISOString().slice(0, 10);
    crearExperiencia(db, { profesional_id: id, objeto: 'Obra de prueba', cargo, fecha_inicio: inicio, fecha_fin: hoy.toISOString().slice(0, 10) }, 'u1');
    return id;
  };

  it('ordena los candidatos poniendo primero a los del cargo, y después por años', () => {
    const jefe = conAnios('Rosa Jefe', 'Jefe de supervisión', 12);
    conAnios('Luis Estructuras', 'Especialista en estructuras', 20);
    const otroJefe = conAnios('Max Supervisor', 'Supervisor de obras civiles', 4);
    const c = candidatos(db, 'Jefe de supervisión');
    expect(c.slice(0, 2).map((x) => x.id)).toEqual([jefe, otroJefe]);
  });

  it('dice qué le falta a la persona asignada, sin inventar reparos', () => {
    const id = conAnios('Rosa Jefe', 'Jefe de supervisión', 6);
    const plantel = crearPlantel(db, { nombre: 'Prueba' }, 'u1');
    const fila = agregarFila(db, plantel, { cargo: 'Jefe de supervisión', anios_min: 10 });
    asignar(db, fila, id);
    const f = filas(db, plantel)[0]!;
    expect(f.reparos.some((r) => /de los 10 años/.test(r))).toBe(true);
    expect(f.reparos).toContain('sin datos de contacto');
    expect(f.estado).toBe('propuesto');
  });

  it('no pone reparos cuando la persona cumple', () => {
    const id = crearProfesional(db, { nombres: 'Ana Completa', colegiatura: 'CIP 9', correo: 'ana@gbo.pe', cargo_habitual: 'Jefe de supervisión' } as never, 'u1');
    const plantel = crearPlantel(db, { nombre: 'Prueba' }, 'u1');
    const fila = agregarFila(db, plantel, { cargo: 'Jefe de supervisión' });
    asignar(db, fila, id);
    expect(filas(db, plantel)[0]!.reparos).toEqual([]);
  });

  it('una fila sin nadie queda por cubrir, que es lo que se va a mirar', () => {
    const plantel = crearPlantel(db, { nombre: 'Prueba' }, 'u1');
    agregarFila(db, plantel, { cargo: 'Especialista en suelos y pavimentos' });
    const f = filas(db, plantel)[0]!;
    expect(f.estado).toBe('por_cubrir');
    expect(f.persona).toBeNull();
  });

  it('normaliza el cargo al agregar la fila', () => {
    const plantel = crearPlantel(db, { nombre: 'Prueba' }, 'u1');
    agregarFila(db, plantel, { cargo: 'Especialista de estructuras' });
    expect(filas(db, plantel)[0]!.cargo).toBe('Especialista en estructuras');
  });
});

describe('plantillas', () => {
  it('nace de un plantel armado y lo reproduce, sin las filas descartadas', () => {
    const id = crearProfesional(db, { nombres: 'Rosa Jefe' } as never, 'u1');
    const plantel = crearPlantel(db, { nombre: 'Supervisión vial' }, 'u1');
    const f1 = agregarFila(db, plantel, { cargo: 'Jefe de supervisión' });
    asignar(db, f1, id);
    agregarFila(db, plantel, { cargo: 'Especialista en calidad' });
    const descartada = agregarFila(db, plantel, { cargo: 'Especialista social' });
    db.prepare(`UPDATE plantel_filas SET estado = 'descartado' WHERE id = ?`).run(descartada);

    const plantilla = guardarComoPlantilla(db, plantel, 'Supervisión de obra vial', 'u1');
    expect(plantillas(db).find((p) => p.id === plantilla)!.cargos).toBe(2);

    const nuevo = crearPlantel(db, { nombre: 'Otro concurso', plantilla_id: plantilla }, 'u1');
    const fs = filas(db, nuevo);
    expect(fs.map((f) => f.cargo)).toEqual(['Jefe de supervisión', 'Especialista en calidad']);
    expect(fs[0]!.persona!.nombres).toBe('Rosa Jefe');
    expect(fs.every((f) => f.origen === 'plantilla')).toBe(true);
  });
});

describe('requisitos de personal pegados', () => {
  it('convierte el texto en filas sin IA, en modo simulado', async () => {
    process.env.AI_PROVIDER = 'simulado';
    const plantel = crearPlantel(db, { nombre: 'Prueba' }, 'u1');
    const texto = [
      'PERSONAL CLAVE',
      '1. Jefe de supervisión: ingeniero civil colegiado, con 10 años de experiencia en supervisión de obras viales.',
      '2. Especialista en estructuras: ingeniero civil, 8 años de experiencia.',
      '3. Especialista en impacto ambiental: 60 meses de experiencia.',
      'El plazo de ejecución es de 180 días calendario.',
    ].join('\n');
    const r = await leerRequisitosDePersonal(db, plantel, texto);
    expect(r.agregados).toBe(3);
    const fs = filas(db, plantel);
    expect(fs.map((f) => f.cargo)).toEqual(['Jefe de supervisión', 'Especialista en estructuras', 'Especialista en impacto ambiental']);
    expect(fs[0]!.anios_min).toBe(10);
    expect(fs[2]!.anios_min).toBe(5);
    expect(fs.every((f) => f.origen === 'requisitos')).toBe(true);
    expect((db.prepare('SELECT requisitos FROM planteles WHERE id = ?').get(plantel) as { requisitos: string }).requisitos).toContain('PERSONAL CLAVE');
  });

  it('no inventa puestos cuando el texto no habla de personal', async () => {
    process.env.AI_PROVIDER = 'simulado';
    const plantel = crearPlantel(db, { nombre: 'Prueba' }, 'u1');
    const r = await leerRequisitosDePersonal(db, plantel, 'El valor referencial asciende a S/ 2 400 316,52 incluido IGV.');
    expect(r.agregados).toBe(0);
  });
});

describe('reparos', () => {
  it('avisa cuando el cargo habitual de la persona no es el del puesto', () => {
    const lista = cargos(db);
    const f = { id: 'x', plantel_id: 'p', orden: 1, cargo: 'Jefe de supervisión', perfil: null, anios_min: null, profesional_id: null, estado: 'propuesto' as const, origen: 'manual' as const, notas: null };
    const p = { id: 'PRF-1', nombres: 'Ana', profesion: null, colegiatura: 'CIP 1', dni: null, correo: 'a@b.pe', telefono: null, cargo_habitual: 'Especialista social', anios: 9 };
    expect(reparos(lista, f, p)).toEqual(['su cargo habitual es especialista social']);
  });
});
