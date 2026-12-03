import { describe, it, expect, beforeEach } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import type { OcdsSearchResultItem, OcdsSearchResponse } from '@/core/cartera/ocds/client';
import { ClienteOcds } from '@/core/cartera/ocds/client';
import {
  aConvocatoria,
  buscarOportunidades,
  criterioQueAcepta,
  cumple,
  lineaSugerida,
  normalizar,
  type Convocatoria,
} from '@/core/postulaciones/engine/busqueda';
import { criteriosActivos } from '@/core/postulaciones/db/repo';

let db: DB;
beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES ('u-1', 'a@gbo.pe', 'A', 'x', 'ADMIN')`).run();
});

const conv = (p: Partial<Convocatoria> = {}): Convocatoria => ({
  ocid: 'ocds-dgv273-seacev3-1',
  nomenclatura: 'CP CON-SM-9-2026-GRP-1',
  entidad: 'GOBIERNO REGIONAL DE PASCO',
  objeto: 'CONTRATACION DEL SERVICIO DE CONSULTORIA DE OBRA PARA LA SUPERVISIÓN DEL HOSPITAL',
  tipo: 'Concurso Público para Consultoría',
  categoria: 'services',
  valor: 2_500_000,
  moneda: 'PEN',
  publicada_en: '2026-11-06',
  presentacion: null,
  ...p,
});

const criterio = (p: Record<string, unknown> = {}) => ({
  id: 1,
  nombre: 'prueba',
  linea: null,
  tipos: '["Concurso Público para Consultoría","Licitación Pública"]',
  incluir: '["SUPERVISION","CONSULTORIA DE OBRA"]',
  excluir: '[]',
  valor_min: null,
  valor_max: null,
  regiones: '[]',
  activo: 1,
  creado_en: '2026-11-09',
  ...p,
});

describe('criterios de búsqueda', () => {
  it('compara el objeto sin tildes ni mayúsculas', () => {
    expect(normalizar(' Supervisión  de Obra ')).toBe('SUPERVISION DE OBRA');
    expect(cumple(conv(), criterio())).toBe(true);
  });

  it('exige que el tipo de procedimiento esté en la lista', () => {
    expect(cumple(conv({ tipo: 'Contratación Directa' }), criterio())).toBe(false);
  });

  it('exige al menos una palabra del objeto', () => {
    expect(cumple(conv({ objeto: 'SERVICIO DE LIMPIEZA DE OFICINAS' }), criterio())).toBe(false);
  });

  it('descarta con las palabras de exclusión aunque haya coincidencia', () => {
    expect(cumple(conv(), criterio({ excluir: '["HOSPITAL"]' }))).toBe(false);
  });

  it('aplica el piso de valor solo cuando la fuente publica el valor', () => {
    const cr = criterio({ valor_min: 1_000_000 });
    expect(cumple(conv({ valor: 400_000 }), cr)).toBe(false);
    expect(cumple(conv({ valor: 0 }), cr)).toBe(true);
    expect(cumple(conv({ valor: null }), cr)).toBe(true);
  });

  it('respeta el tope de valor y el filtro de regiones', () => {
    expect(cumple(conv({ valor: 9_000_000 }), criterio({ valor_max: 5_000_000 }))).toBe(false);
    expect(cumple(conv(), criterio({ regiones: '["PUNO"]' }))).toBe(false);
    expect(cumple(conv(), criterio({ regiones: '["PASCO"]' }))).toBe(true);
  });

  it('sugiere la línea por las palabras del objeto', () => {
    expect(lineaSugerida('SUPERVISION DEL HOSPITAL DE ILAVE', criterio() as never)).toBe('HOSPITALES');
    expect(lineaSugerida('MEJORAMIENTO DE LA CARRETERA PU-139', criterio() as never)).toBe('CARRETERAS');
    expect(lineaSugerida('SERVICIO SIN PALABRAS CONOCIDAS', criterio({ linea: 'SUELOS' }) as never)).toBe('SUELOS');
  });

  it('toma el primer criterio que acepta la convocatoria', () => {
    const abreviado = criterio({ id: 2, tipos: '["Concurso Público Abreviado"]', incluir: '["SUPERVISION"]' });
    const c = conv({ tipo: 'Concurso Público Abreviado' });
    expect(criterioQueAcepta(c, [criterio(), abreviado])?.id).toBe(2);
    expect(criterioQueAcepta(conv({ tipo: 'Convenio' }), [criterio(), abreviado])).toBeNull();
  });
});

describe('criterios cargados por la migración', () => {
  it('deja activos los tres criterios derivados del historial de GBO', () => {
    const cs = criteriosActivos(db);
    expect(cs).toHaveLength(3);
    expect(cs.map((c) => c.nombre)).toContain('Suelos y afines');
    // Los abreviados llevaban piso de S/ 1 000 000 (verificacion_busqueda.md §4). Se quitó el
    // 2026-12-03: descartaba al ingresar, sin dejar rastro, todo abreviado con monto publicado
    // por debajo del millón, y con eso la banda complementaria entera y la regla de Lima.
    // Los umbrales de GBO son una decisión de prioridad y viven en juzgar(), no en la ingesta.
    expect(cs.find((c) => c.nombre.includes('abreviados'))?.valor_min).toBeNull();
  });

  it('los criterios cargados aceptan un concurso de consultoría típico de la cartera', () => {
    expect(criterioQueAcepta(conv(), criteriosActivos(db))).not.toBeNull();
    const geotecnia = conv({ tipo: 'Concurso Público Abreviado', objeto: 'INSTRUMENTACION GEOTECNIA DE LA PRESA', valor: 0 });
    expect(criterioQueAcepta(geotecnia, criteriosActivos(db))?.nombre).toBe('Suelos y afines');
  });
});

describe('lectura de los resultados del OECE', () => {
  const item = (p: Record<string, unknown> = {}): OcdsSearchResultItem => ({
    compiledRelease: {
      ocid: 'ocds-dgv273-seacev3-1261968',
      date: '2026-11-07T10:08:53-05:00',
      tender: {
        title: 'CP CON-SM-9-2026-GRP-1',
        description: 'CONSULTORIA DE OBRA PARA LA SUPERVISION',
        procuringEntity: { name: 'GOBIERNO REGIONAL DE PASCO' },
        procurementMethodDetails: 'Concurso Público para Consultoría',
        value: { amount: 2_500_000, currency: 'PEN' },
        tenderPeriod: { startDate: '2026-11-06T00:00:00-05:00' },
        ...(p as object),
      },
    },
  });

  it('toma la nomenclatura, el objeto, el tipo, el valor y la fecha de convocatoria', () => {
    const c = aConvocatoria(item())!;
    expect(c.nomenclatura).toBe('CP CON-SM-9-2026-GRP-1');
    expect(c.publicada_en).toBe('2026-11-06');
    expect(c.valor).toBe(2_500_000);
  });

  it('ignora un resultado sin ocid', () => {
    expect(aConvocatoria({ compiledRelease: {} } as OcdsSearchResultItem)).toBeNull();
  });
});

describe('búsqueda diaria', () => {
  function clienteFalso(paginas: OcdsSearchResponse[]): ClienteOcds {
    let i = 0;
    const c = new ClienteOcds({ pausaMs: 0 });
    c.explorar = async () => paginas[i++] ?? { results: [], pagination: { page: 1, num_pages: 1, total_results: 0, has_next: false } };
    return c;
  }
  const respuesta = (items: OcdsSearchResultItem[]): OcdsSearchResponse => ({
    results: items,
    pagination: { page: 1, num_pages: 1, total_results: items.length, has_next: false },
  });
  const crudo = (ocid: string, titulo: string, objeto: string, tipo = 'Concurso Público para Consultoría'): OcdsSearchResultItem => ({
    compiledRelease: {
      ocid,
      date: '2026-11-07T10:00:00-05:00',
      tender: {
        title: titulo,
        description: objeto,
        procuringEntity: { name: 'GOBIERNO REGIONAL DE PASCO' },
        procurementMethodDetails: tipo,
        value: { amount: 2_000_000, currency: 'PEN' },
        tenderPeriod: { startDate: '2026-11-06T00:00:00-05:00' },
      },
    },
  });

  it('guarda solo las convocatorias que cumplen un criterio', async () => {
    const cliente = clienteFalso([
      respuesta([
        crudo('ocds-1', 'CP CON-SM-1-2026-A-1', 'CONSULTORIA DE OBRA PARA LA SUPERVISION DEL HOSPITAL'),
        crudo('ocds-2', 'AS-SM-2-2026-B-1', 'SERVICIO DE LIMPIEZA', 'Adjudicación Simplificada'),
      ]),
    ]);
    const r = await buscarOportunidades(db, cliente, { ahora: '2026-11-09T12:00:00.000Z', categorias: ['services'], meses: ['2026-11'] });
    expect(r.revisadas).toBe(2);
    expect(r.nuevas).toBe(1);
    const o = r.oportunidades[0]!;
    expect(o.nomenclatura).toBe('CP CON-SM-1-2026-A-1');
    expect(o.linea_sugerida).toBe('HOSPITALES');
    expect(o.estado).toBe('NUEVA');
  });

  it('no repite una convocatoria ya guardada ni una que ya está en la cartera', async () => {
    db.transaction(() => crearProceso(db, { nomenclatura: 'CP CON-SM-7-2026-C-1', origen: 'SEACE', linea: 'CARRETERAS' }, 'u-1'))();
    const items = [
      crudo('ocds-1', 'CP CON-SM-1-2026-A-1', 'CONSULTORIA DE OBRA PARA LA SUPERVISION'),
      crudo('ocds-7', 'CP CON-SM-7-2026-C-1', 'CONSULTORIA DE OBRA PARA LA SUPERVISION'),
    ];
    const opciones = { ahora: '2026-11-09T12:00:00.000Z', categorias: ['services'] as const, meses: ['2026-11'] };
    const primera = await buscarOportunidades(db, clienteFalso([respuesta(items)]), { ...opciones, categorias: ['services'] });
    expect(primera.nuevas).toBe(1);
    const segunda = await buscarOportunidades(db, clienteFalso([respuesta(items)]), { ...opciones, categorias: ['services'] });
    expect(segunda.nuevas).toBe(0);
  });

  it('informa el error y no rompe la ejecución si la fuente falla', async () => {
    const cliente = new ClienteOcds({ pausaMs: 0 });
    cliente.explorar = async () => {
      throw new Error('HTTP 503');
    };
    await expect(
      buscarOportunidades(db, cliente, { ahora: '2026-11-09T12:00:00.000Z', meses: ['2026-11'] }),
    ).rejects.toThrow('HTTP 503');
  });
});
