import { describe, expect, it } from 'vitest';
import { compararPlazo, type RegistroOficial } from '@/core/repositorio/contrasteCertificados';

const obra = (fecha_inicio: string | null, fecha_fin: string | null): RegistroOficial => ({
  codigo: '1', cui: null, nombre: 'Obra', entidad: null, estado: null, fecha_inicio, fecha_fin, contratista: null, ubicacion: null,
});

describe('el periodo del certificado frente al plazo oficial', () => {
  it('dentro del plazo', () => {
    expect(compararPlazo([{ desde: '2015-09-10', hasta: '2016-06-15' }], obra('2015-09-10', '2018-04-15'), 'CORRESPONDE')).toEqual({ tipo: 'DENTRO' });
  });

  it('un día de borde no es salirse del plazo', () => {
    expect(compararPlazo([{ desde: '2023-05-05', hasta: '2024-03-28' }], obra('2022-07-25', '2024-03-27'), 'CORRESPONDE').tipo).toBe('DENTRO');
  });

  it('cuenta los días después del cierre oficial', () => {
    expect(compararPlazo([{ desde: '2018-07-13', hasta: '2019-08-23' }], obra('2017-07-25', '2019-08-05'), 'OBSERVACION')).toEqual({ tipo: 'FUERA', antes: 0, despues: 18 });
  });

  it('con varios periodos toma el primero y el último', () => {
    const r = compararPlazo(
      [{ desde: '2015-11-13', hasta: '2015-12-12' }, { desde: '2016-03-16', hasta: '2018-02-18' }],
      obra('2016-03-01', '2018-07-19'),
      'CORRESPONDE',
    );
    expect(r).toEqual({ tipo: 'FUERA', antes: 109, despues: 0 });
  });

  it('sin plazo en el registro no inventa una comparación', () => {
    expect(compararPlazo([{ desde: '2017-06-16', hasta: '2018-08-04' }], obra(null, null), 'OBSERVACION').tipo).toBe('SIN_PLAZO');
  });

  it('si el registro es de otra obra, no compara fechas', () => {
    expect(compararPlazo([{ desde: '2016-05-01', hasta: '2018-05-31' }], obra('2016-03-01', '2018-07-19'), 'OTRA_OBRA').tipo).toBe('NO_SE_COMPARA');
  });
});

import { beforeEach } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { contrastes } from '@/core/repositorio/contrasteCertificados';
import { marcar } from '@/core/repositorio/comprobaciones';
import { guardarOficial } from '@/core/repositorio/oficial';

describe('el estado de cada certificado, desde la persona y desde la propuesta', () => {
  let db: DB;
  const T = '2026-11-26T00:00:00Z';

  beforeEach(() => {
    db = abrirBase(':memory:');
    db.prepare(`INSERT INTO rep_fuentes (id, nombre, ruta, creado_en) VALUES ('FTE-0001','Oferta A','a.pdf',?), ('FTE-0002','Oferta B','b.pdf',?)`).run(T, T);
    db.prepare(`INSERT INTO rep_profesionales (id, nombres, creado_en) VALUES ('PRF-0001','Ana Uno',?), ('PRF-0002','Beto Dos',?)`).run(T, T);
    const exp = db.prepare(`INSERT INTO rep_experiencias (id, profesional_id, objeto, creado_en) VALUES (?, ?, ?, ?)`);
    exp.run('EXP-0001', 'PRF-0001', 'Carretera Norte', T);
    exp.run('EXP-0002', 'PRF-0001', 'Puente Sur', T);
    exp.run('EXP-0003', 'PRF-0002', 'Carretera Este', T);
    const doc = db.prepare(
      `INSERT INTO rep_documentos (id, tipo, titulo, profesional_id, experiencia_id, fuente_id, pagina_desde, pagina_hasta, periodo_desde, periodo_hasta, periodo_origen, creado_en)
       VALUES (?, 'Certificado de trabajo', 'Cert', ?, ?, ?, ?, ?, '2016-05-01', '2017-05-01', 'PERSONA', ?)`,
    );
    doc.run('RDO-0001', 'PRF-0001', 'EXP-0001', 'FTE-0001', 10, 10, T);
    doc.run('RDO-0002', 'PRF-0001', 'EXP-0002', 'FTE-0002', 20, 20, T);
    doc.run('RDO-0003', 'PRF-0002', 'EXP-0003', 'FTE-0001', 30, 30, T);
    db.prepare(
      `INSERT INTO rep_oficial_candidatos (id, experiencia_id, fuente, codigo, nombre, fecha_inicio, fecha_fin, buscado_en)
       VALUES ('CAN-0001', 'EXP-0001', 'INFOBRAS', '111', 'CARRETERA NORTE', '2016-01-01', '2018-01-01', ?)`,
    ).run(T);
    db.prepare(`INSERT INTO rep_contraste (experiencia_id, candidato_id, sugerido, nota, fecha) VALUES ('EXP-0001', 'CAN-0001', 'CORRESPONDE', 'Misma obra.', ?)`).run(T);
  });

  it('el perfil muestra todos los certificados de la persona, sean de la propuesta que sean', () => {
    expect(contrastes(db, { profesional: 'PRF-0001' }).map((c) => c.experiencia_id)).toEqual(['EXP-0001', 'EXP-0002']);
  });

  it('la propuesta muestra los certificados que iban en ese expediente, de todas las personas', () => {
    expect(contrastes(db, { fuente: 'FTE-0001' }).map((c) => c.experiencia_id).sort()).toEqual(['EXP-0001', 'EXP-0003']);
  });

  it('con registro propuesto queda por confirmar; sin registro, pendiente de encontrarlo', () => {
    const [a, b] = contrastes(db, { profesional: 'PRF-0001' });
    expect(a!.estado).toBe('POR_CONFIRMAR');
    expect(a!.plazo).toEqual({ tipo: 'DENTRO' });
    expect(b!.estado).toBe('SIN_REGISTRO');
  });

  it('lo que se confirma desde un lado se ve igual desde el otro', () => {
    guardarOficial(db, 'EXP-0001', { codigo: '111', cui: null, snip: null, nombre: 'CARRETERA NORTE', estado: null, fecha_inicio: '2016-01-01', fecha_fin: '2018-01-01', fuente: 'INFOBRAS' }, 'Mónica');
    marcar(db, 'EXP-0001', 'REGISTRO_OFICIAL', 'CONFORME', null, 'Mónica');
    const desdePerfil = contrastes(db, { profesional: 'PRF-0001' })[0]!;
    const desdePropuesta = contrastes(db, { fuente: 'FTE-0001' }).find((c) => c.experiencia_id === 'EXP-0001')!;
    expect(desdePerfil.estado).toBe('CONFIRMADO');
    expect(desdePropuesta.confirmado).toEqual(desdePerfil.confirmado);
    expect(desdePerfil.confirmado!.decision).toBe('CORRESPONDE');
  });

  it('decir que es otra obra la deja confirmada pero sin registro oficial', () => {
    marcar(db, 'EXP-0001', 'REGISTRO_OFICIAL', 'OBSERVADA', 'Registro descartado: es otro tramo', 'Mónica');
    const c = contrastes(db, { profesional: 'PRF-0001' })[0]!;
    expect(c.confirmado!.decision).toBe('OTRA_OBRA');
    expect(c.plazo.tipo).toBe('NO_SE_COMPARA');
  });
});
