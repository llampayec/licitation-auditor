import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { reparosDe, reparosPorProfesional } from '@/core/repositorio/verificacion';

let db: DB;
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  n = 0;
});

function profesional(colegiatura: string | null = '2010-01-01'): string {
  const id = `PRF-${String(++n).padStart(4, '0')}`;
  db.prepare(
    `INSERT INTO rep_profesionales (id, nombres, fecha_colegiatura, creado_en) VALUES (?, ?, ?, '2026-11-20T00:00:00Z')`,
  ).run(id, `Profesional ${n}`, colegiatura);
  return id;
}

let e = 0;
function experiencia(prof: string, inicio: string | null, fin: string | null, objeto = 'Carretera X'): string {
  const id = `EXP-${String(++e).padStart(4, '0')}`;
  db.prepare(
    `INSERT INTO rep_experiencias (id, profesional_id, objeto, fecha_inicio, fecha_fin, creado_en) VALUES (?, ?, ?, ?, ?, '2026-11-20T00:00:00Z')`,
  ).run(id, prof, objeto, inicio, fin);
  return id;
}

let d = 0;
function certificado(prof: string, experiencia_id: string | null, periodo?: { desde: string; hasta: string }): string {
  const id = `RDO-${String(++d).padStart(4, '0')}`;
  db.prepare(
    `INSERT INTO rep_documentos (id, tipo, titulo, profesional_id, experiencia_id, periodo_desde, periodo_hasta, creado_en)
     VALUES (?, 'Certificado de trabajo', ?, ?, ?, ?, ?, '2026-11-20T00:00:00Z')`,
  ).run(id, `Certificado ${d}`, prof, experiencia_id, periodo?.desde ?? null, periodo?.hasta ?? null);
  return id;
}

const claves = (prof: string) => reparosDe(db, prof).map((r) => r.clave);

describe('la experiencia frente a la colegiatura', () => {
  it('sin fecha de colegiatura no se puede computar nada', () => {
    const p = profesional(null);
    experiencia(p, '2015-01-01', '2016-01-01');
    expect(claves(p)).toContain('SIN_COLEGIATURA');
  });

  it('sin experiencias no reclama la colegiatura: no hay nada que computar', () => {
    expect(claves(profesional(null))).not.toContain('SIN_COLEGIATURA');
  });

  it('lo trabajado antes de colegiarse resta, no bloquea', () => {
    const p = profesional('2016-06-01');
    const id = experiencia(p, '2015-01-01', '2017-01-01');
    certificado(p, id);
    const r = reparosDe(db, p).find((x) => x.clave === 'ANTES_DE_COLEGIATURA')!;
    expect(r.gravedad).toBe('RESTA');
  });

  it('empezar después de colegiarse no es reparo', () => {
    const p = profesional('2010-01-01');
    const id = experiencia(p, '2015-01-01', '2016-01-01');
    certificado(p, id);
    expect(claves(p)).toEqual([]);
  });
});

describe('una experiencia que no declara periodo', () => {
  // Todas las reglas de fecha exigen una fecha para empezar a comparar, así que una experiencia en
  // blanco se escapaba de la colegiatura, del traslape y de la comparación con el papel, y salía
  // en verde por no tener nada que contradecir.

  it('se reporta aunque el papel tampoco diga el periodo', () => {
    const p = profesional('2010-01-01');
    certificado(p, experiencia(p, null, null));
    expect(claves(p)).toContain('SIN_PERIODO');
  });

  it('cuando el certificado sí trae las fechas, manda a trasladarlas y las muestra', () => {
    const p = profesional('2010-01-01');
    certificado(p, experiencia(p, null, null), { desde: '2015-01-01', hasta: '2016-01-01' });
    const r = reparosDe(db, p).find((x) => x.clave === 'PERIODO_SIN_TRASLADAR')!;
    expect(r.gravedad).toBe('FALTA_DATO');
    expect(r.que).toContain('2015-01-01');
    expect(r.que).toContain('2016-01-01');
    // El papel ya dio el periodo: pedirlo dos veces sería ruido.
    expect(claves(p)).not.toContain('SIN_PERIODO');
  });

  it('no se confunde con la que sí declara fechas y coincide con el papel', () => {
    const p = profesional('2010-01-01');
    certificado(p, experiencia(p, '2015-01-01', '2016-01-01'), { desde: '2015-01-01', hasta: '2016-01-01' });
    expect(claves(p)).toEqual([]);
  });
});

describe('los traslapes', () => {
  it('dos obras a la vez bloquean: hay que justificar la dedicación', () => {
    const p = profesional();
    certificado(p, experiencia(p, '2019-01-01', '2020-06-01', 'Obra A'));
    certificado(p, experiencia(p, '2019-08-01', '2021-01-01', 'Obra B'));
    const r = reparosDe(db, p).find((x) => x.clave === 'TRASLAPE')!;
    expect(r.gravedad).toBe('BLOQUEA');
    expect(r.que).toContain('2019-08-01');
    expect(r.que).toContain('2020-06-01');
  });

  it('un día de cruce entre dos contratos seguidos avisa, pero no bloquea', () => {
    // Caso real: una obra termina el 31 de mayo y la siguiente empieza el 30. Tratar eso igual que
    // cuarenta días de dedicación doble le quita credibilidad a los traslapes que sí importan.
    const p = profesional();
    certificado(p, experiencia(p, '2023-05-22', '2024-05-31'));
    certificado(p, experiencia(p, '2024-05-30', '2025-09-30'));
    const r = reparosDe(db, p).find((x) => x.clave === 'TRASLAPE')!;
    expect(r.gravedad).toBe('FALTA_DATO');
    expect(r.que).toMatch(/un día/);
  });

  it('un cruce de semanas sigue bloqueando', () => {
    const p = profesional();
    certificado(p, experiencia(p, '2021-12-10', '2022-04-10'));
    certificado(p, experiencia(p, '2022-03-01', '2022-10-01'));
    expect(reparosDe(db, p).find((x) => x.clave === 'TRASLAPE')!.gravedad).toBe('BLOQUEA');
  });

  it('dos obras seguidas no se traslapan', () => {
    const p = profesional();
    certificado(p, experiencia(p, '2019-01-01', '2020-01-01'));
    certificado(p, experiencia(p, '2020-06-01', '2021-01-01'));
    expect(claves(p)).not.toContain('TRASLAPE');
  });

  it('sin fechas completas no se inventa un traslape', () => {
    const p = profesional();
    certificado(p, experiencia(p, '2019-01-01', null));
    certificado(p, experiencia(p, '2019-08-01', '2021-01-01'));
    expect(claves(p)).not.toContain('TRASLAPE');
  });
});

describe('los certificados', () => {
  it('una experiencia sin certificado no se puede presentar', () => {
    const p = profesional();
    experiencia(p, '2015-01-01', '2016-01-01');
    const r = reparosDe(db, p).find((x) => x.clave === 'SIN_RESPALDO')!;
    expect(r.gravedad).toBe('BLOQUEA');
  });

  it('no afirma que falte el papel cuando el papel está sin asignar', () => {
    // El emparejamiento se niega a elegir entre certificados que puntúan igual, y entonces lo que
    // falta es la asignación, no el sustento. Decir «sin certificado» teniéndolo en la carpeta
    // afirma algo que no corresponde a la realidad, y eso es justo lo que no puede hacer.
    const p = profesional();
    experiencia(p, '2015-01-01', '2016-01-01');
    certificado(p, null);
    const r = reparosDe(db, p).find((x) => x.clave === 'SIN_RESPALDO')!;
    expect(r.gravedad).toBe('FALTA_DATO');
    expect(r.que).toMatch(/sin obra en su carpeta/);
  });

  it('un certificado sin obra asignada impide contrastar sus fechas', () => {
    const p = profesional();
    certificado(p, experiencia(p, '2015-01-01', '2016-01-01'));
    certificado(p, null);
    expect(claves(p)).toContain('CERTIFICADO_SIN_OBRA');
  });

  it('cuando el papel dice otras fechas que la experiencia, bloquea', () => {
    const p = profesional();
    const id = experiencia(p, '2015-01-01', '2016-01-01');
    certificado(p, id, { desde: '2015-03-01', hasta: '2016-01-01' });
    const r = reparosDe(db, p).find((x) => x.clave === 'FECHAS_NO_COINCIDEN')!;
    expect(r.gravedad).toBe('BLOQUEA');
  });

  it('cuando coinciden, no hay reparo', () => {
    const p = profesional();
    const id = experiencia(p, '2015-01-01', '2016-01-01');
    certificado(p, id, { desde: '2015-01-01', hasta: '2016-01-01' });
    expect(claves(p)).toEqual([]);
  });

  it('un certificado sin periodo anotado no inventa una discrepancia', () => {
    const p = profesional();
    const id = experiencia(p, '2015-01-01', '2016-01-01');
    certificado(p, id);
    expect(claves(p)).not.toContain('FECHAS_NO_COINCIDEN');
  });
});

describe('cómo se ordenan y se cuentan', () => {
  it('lo que bloquea va primero', () => {
    const p = profesional(null);
    experiencia(p, '2015-01-01', '2016-01-01');
    expect(reparosDe(db, p)[0]!.gravedad).toBe('BLOQUEA');
  });

  it('la lista del repositorio cuenta los que bloquean aparte', () => {
    const p = profesional(null);
    experiencia(p, '2015-01-01', '2016-01-01');
    const c = reparosPorProfesional(db).get(p)!;
    expect(c.bloquean).toBe(1);
    expect(c.total).toBeGreaterThan(c.bloquean);
  });

  it('un profesional sin reparos no aparece con ninguno', () => {
    const p = profesional();
    certificado(p, experiencia(p, '2015-01-01', '2016-01-01'), { desde: '2015-01-01', hasta: '2016-01-01' });
    expect(reparosPorProfesional(db).get(p)).toEqual({ bloquean: 0, total: 0 });
  });
});

describe('contra el registro oficial de la obra', () => {
  const oficial = (exp: string, inicio: string | null, fin: string | null, estado: string | null = 'Finalizado') =>
    db
      .prepare('UPDATE rep_experiencias SET oficial_fecha_inicio = ?, oficial_fecha_fin = ?, oficial_estado = ? WHERE id = ?')
      .run(inicio, fin, estado, exp);

  it('una experiencia que no toca el plazo oficial de la obra bloquea', () => {
    const p = profesional();
    const e = experiencia(p, '2015-01-01', '2016-01-01');
    certificado(p, e);
    oficial(e, '2018-01-01', '2019-01-01');
    expect(claves(p)).toContain('FUERA_DEL_PLAZO_DE_OBRA');
    expect(reparosDe(db, p).find((r) => r.clave === 'FUERA_DEL_PLAZO_DE_OBRA')!.gravedad).toBe('BLOQUEA');
  });

  it('desbordarse del plazo resta, pero no bloquea: el registro puede ser impreciso', () => {
    const p = profesional();
    const e = experiencia(p, '2015-01-01', '2016-06-01');
    certificado(p, e);
    oficial(e, '2015-01-01', '2016-01-01');
    expect(reparosDe(db, p).find((r) => r.clave === 'FUERA_DEL_PLAZO_DE_OBRA')!.gravedad).toBe('RESTA');
  });

  it('dentro del plazo oficial no reclama nada', () => {
    const p = profesional();
    const e = experiencia(p, '2015-02-01', '2015-12-01');
    certificado(p, e);
    oficial(e, '2015-01-01', '2016-01-01');
    expect(claves(p)).not.toContain('FUERA_DEL_PLAZO_DE_OBRA');
  });

  it('sin consultar el registro no inventa un reparo', () => {
    const p = profesional();
    const e = experiencia(p, '2015-01-01', '2016-01-01');
    certificado(p, e);
    expect(claves(p)).not.toContain('FUERA_DEL_PLAZO_DE_OBRA');
  });

  it('una obra paralizada avisa que hay tiempo que descontar', () => {
    const p = profesional();
    const e = experiencia(p, '2015-02-01', '2015-12-01');
    certificado(p, e);
    oficial(e, '2015-01-01', '2016-01-01', 'Paralizada');
    expect(claves(p)).toContain('OBRA_PARALIZADA');
  });
});

describe('los huecos que no tenían regla', () => {
  // Cada uno de estos casos salía sin ningún reparo: la regla exigía un dato para empezar a
  // comparar, y cuando faltaba no comparaba ni avisaba. El mismo error que dejó 25 experiencias
  // sin periodo en verde.

  function certificadoEnFuente(prof: string, experiencia_id: string, desde: number, hasta: number): string {
    db.prepare(`INSERT OR IGNORE INTO rep_fuentes (id, nombre, ruta, creado_en) VALUES ('FTE-0001','Oferta','x.pdf','2026-11-24T00:00:00Z')`).run();
    const id = `RDO-${String(++d).padStart(4, '0')}`;
    db.prepare(
      `INSERT INTO rep_documentos (id, tipo, titulo, profesional_id, experiencia_id, fuente_id, pagina_desde, pagina_hasta, creado_en)
       VALUES (?, 'Certificado de trabajo', ?, ?, ?, 'FTE-0001', ?, ?, '2026-11-20T00:00:00Z')`,
    ).run(id, `Certificado ${d}`, prof, experiencia_id, desde, hasta);
    return id;
  }

  it('una experiencia con término y sin inicio se reporta', () => {
    const p = profesional();
    certificado(p, experiencia(p, null, '2018-01-01'));
    const r = reparosDe(db, p).find((x) => x.clave === 'SIN_INICIO')!;
    expect(r.gravedad).toBe('FALTA_DATO');
    expect(r.que).toContain('2018-01-01');
  });

  it('una obra sin término dice con cuántas posteriores podría cruzarse', () => {
    const p = profesional();
    certificado(p, experiencia(p, '2019-01-01', null));
    certificado(p, experiencia(p, '2019-08-01', '2021-01-01'));
    const r = reparosDe(db, p).find((x) => x.clave === 'SIN_FIN')!;
    expect(r.que).toMatch(/descartar que se cruce/);
    expect(claves(p)).not.toContain('TRASLAPE');  // no se inventa el traslape, se dice que no se puede descartar
  });

  it('un certificado con páginas y sin ninguna lectura vigente se reporta', () => {
    const p = profesional();
    certificadoEnFuente(p, experiencia(p, '2015-01-01', '2016-01-01'), 173, 174);
    const r = reparosDe(db, p).find((x) => x.clave === 'CERTIFICADO_SIN_LEER')!;
    expect(r.gravedad).toBe('FALTA_DATO');
    expect(r.que).toContain('173 a 174');
  });

  it('una lectura hecha con otra instrucción no cuenta como leída', () => {
    const p = profesional();
    certificadoEnFuente(p, experiencia(p, '2015-01-01', '2016-01-01'), 50, 50);
    db.prepare(
      `INSERT INTO rep_lecturas (id, fuente_id, pagina, instruccion, modelo, datos, leido_en)
       VALUES ('LEC-VIEJA', 'FTE-0001', 50, 'certificate_reader@0.9.0', 'x', '{"es_certificado":true,"persona":"Profesional 1"}', '2026-11-01T00:00:00Z')`,
    ).run();
    expect(claves(p)).toContain('CERTIFICADO_SIN_LEER');
  });

  it('un certificado sin fuente ni páginas no se reporta como sin leer: no hay qué leer', () => {
    const p = profesional();
    certificado(p, experiencia(p, '2015-01-01', '2016-01-01'));
    expect(claves(p)).toEqual([]);
  });
});
