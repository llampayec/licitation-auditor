import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { guardarLectura, lecturaDe, resumenLecturas } from '@/core/repositorio/lecturas';
import { configVision, type CertificadoLeido } from '@/core/repositorio/lecturaIA';

let db: DB;

const leido: CertificadoLeido = {
  es_certificado: true,
  persona: 'RUPAY OBREGON, HERNAN DANTE',
  empleador: 'JJC Contratistas Generales S.A.',
  obra: 'Colegios Bicentenarios - Paquete N°5',
  cargo: 'Especialista de instalaciones sanitarias',
  desde: '2024-12-20',
  hasta: '2026-01-28',
  colegiatura: '127123',
  cui: null,
  snip: null,
  dudosos: [],
};

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(
    `INSERT INTO rep_fuentes (id, nombre, ruta, creado_en) VALUES ('FTE-0001', 'Oferta', 'fuentes/FTE-0001.pdf', '2026-11-23T00:00:00Z')`,
  ).run();
});

describe('lecturas guardadas de una página', () => {
  it('lo guardado se recupera entero, no solo el periodo', () => {
    guardarLectura(db, 'FTE-0001', 167, 'certificate_reader@1.0.0', 'qwen', leido);
    const r = lecturaDe(db, 'FTE-0001', 167, 'certificate_reader@1.0.0')!;
    expect(r.datos.persona).toContain('RUPAY');
    expect(r.datos.empleador).toContain('JJC');
    expect(r.datos.colegiatura).toBe('127123');
    expect(r.modelo).toBe('qwen');
  });

  it('otra página de la misma fuente es otra lectura', () => {
    guardarLectura(db, 'FTE-0001', 167, 'certificate_reader@1.0.0', 'qwen', leido);
    expect(lecturaDe(db, 'FTE-0001', 168, 'certificate_reader@1.0.0')).toBeNull();
  });

  it('al cambiar la versión de la instrucción, la lectura vieja deja de valer', () => {
    guardarLectura(db, 'FTE-0001', 167, 'certificate_reader@1.0.0', 'qwen', leido);
    expect(lecturaDe(db, 'FTE-0001', 167, 'certificate_reader@1.1.0')).toBeNull();
    // pero no se borró: sigue siendo lo que se leyó entonces
    expect(lecturaDe(db, 'FTE-0001', 167, 'certificate_reader@1.0.0')).not.toBeNull();
  });

  it('volver a leer la misma página con la misma instrucción reemplaza, no duplica', () => {
    guardarLectura(db, 'FTE-0001', 167, 'certificate_reader@1.0.0', 'qwen', leido);
    guardarLectura(db, 'FTE-0001', 167, 'certificate_reader@1.0.0', 'otro', { ...leido, persona: 'OTRO NOMBRE' });
    expect(resumenLecturas(db).total).toBe(1);
    expect(lecturaDe(db, 'FTE-0001', 167, 'certificate_reader@1.0.0')!.datos.persona).toBe('OTRO NOMBRE');
  });

  it('cuenta las que el modelo marcó como dudosas', () => {
    guardarLectura(db, 'FTE-0001', 167, 'certificate_reader@1.0.0', 'qwen', leido);
    guardarLectura(db, 'FTE-0001', 168, 'certificate_reader@1.0.0', 'qwen', { ...leido, dudosos: ['hasta'] });
    const r = resumenLecturas(db);
    expect(r.total).toBe(2);
    expect(r.conDudas).toBe(1);
  });

  it('una lectura corrupta en la base vale lo mismo que no tenerla', () => {
    db.prepare(
      `INSERT INTO rep_lecturas (id, fuente_id, pagina, instruccion, modelo, datos, leido_en)
       VALUES ('LEC-9999', 'FTE-0001', 200, 'certificate_reader@1.0.0', 'qwen', 'esto no es json', '2026-11-23T00:00:00Z')`,
    ).run();
    expect(lecturaDe(db, 'FTE-0001', 200, 'certificate_reader@1.0.0')).toBeNull();
  });
});

describe('qué modelo mira la página', () => {
  // Un script llamó al lector con el modelo de texto del control de calidad y gastó trece intentos
  // contra algo que no acepta imágenes. La elección vive en el lector, no en quien lo llama.
  it('en Groq cambia al modelo que acepta imágenes, no al de texto', () => {
    expect(configVision({ proveedor: 'groq', modelo: 'llama-3.3-70b-versatile' }).modelo).not.toBe('llama-3.3-70b-versatile');
  });

  it('respeta GROQ_VISION_MODEL cuando está puesto', () => {
    const antes = process.env.GROQ_VISION_MODEL;
    process.env.GROQ_VISION_MODEL = 'otro/modelo-con-ojos';
    try {
      expect(configVision({ proveedor: 'groq', modelo: 'cualquiera' }).modelo).toBe('otro/modelo-con-ojos');
    } finally {
      if (antes === undefined) delete process.env.GROQ_VISION_MODEL;
      else process.env.GROQ_VISION_MODEL = antes;
    }
  });

  it('en Claude no toca nada: su modelo ya mira imágenes', () => {
    const cfg = { proveedor: 'claude' as const, modelo: 'claude-sonnet-5-5' };
    expect(configVision(cfg)).toEqual(cfg);
  });
});
