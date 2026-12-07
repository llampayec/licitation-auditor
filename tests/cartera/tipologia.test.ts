import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { registrarHistorial } from '@/core/cartera/db/repo';
import { clasificacionDe, completarClasificacion, deLaHoja } from '@/core/cartera/tipologia';
import { importarFilas, type FilaExcel } from '@/core/cartera/importar_excel';
import { porTipologia, type Contraste } from '@/core/repositorio/contrasteCertificados';

/**
 * Tipo de trabajo, sector y canal, como reparte GBO su cartera (Willy, 2026-12-07): la hoja del
 * Excel de Mónica cruza tipo y sector, y las hojas OXI e internacionales son canales.
 */
let db: DB;
const U = 'u-m';
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'M', 'x', 'ADMIN')`).run(U);
});

const proceso = (campos: { linea?: string | null; tipo?: string | null; objeto?: string; entidad?: string; familia?: string; sector?: string; canal?: string }) => {
  const id = db.transaction(() =>
    crearProceso(db, { nomenclatura: `CP-${++n}`, origen: 'SEACE', linea: campos.linea ?? null, tipo: campos.tipo ?? null, objeto: campos.objeto ?? 'X', entidad: campos.entidad ?? null }, U),
  )();
  db.prepare('UPDATE procesos SET familia = ?, sector = ?, canal = ? WHERE id = ?').run(campos.familia ?? null, campos.sector ?? null, campos.canal ?? null, id);
  return id;
};
const de = (id: string) => db.prepare('SELECT familia, sector, canal FROM procesos WHERE id = ?').get(id);

describe('la hoja del Excel', () => {
  it('supervisar una carretera es consultoría de obra, nacional', () => {
    expect(deLaHoja('Carreteras')).toEqual({ familia: 'CONSULTORIA', sector: 'CARRETERA', canal: 'NACIONAL' });
  });

  it('ejecutar una carretera es obra, y comparte sector con su supervisión', () => {
    expect(deLaHoja('Obras de carreteras')).toMatchObject({ familia: 'OBRA', sector: 'CARRETERA' });
    expect(deLaHoja('Obras de educación').sector).toBe(deLaHoja('Colegios').sector);
  });

  it('obras por impuestos es un canal: supervisión, sin sector propio', () => {
    expect(deLaHoja('Obras por impuestos')).toEqual({ familia: 'CONSULTORIA', canal: 'OXI' });
  });

  it('internacionales sólo dice el canal: la hoja mezcla tipos y sectores', () => {
    expect(deLaHoja('Internacionales')).toEqual({ canal: 'INTERNACIONAL' });
  });

  it('suelos y geotecnia van con energía y otras infraestructuras, como en el prompt', () => {
    expect(deLaHoja('Servicios de suelos y afines')).toMatchObject({ familia: 'SERVICIO', sector: 'ENERGIA' });
  });

  it('las líneas en mayúsculas que escribía el radar no son hojas, y lo desconocido no dice nada', () => {
    expect(deLaHoja('CARRETERAS')).toEqual({});
    expect(deLaHoja('Algo que nadie previó')).toEqual({});
  });
});

describe('cuando la hoja no alcanza', () => {
  const base = { linea: null, tipo: null, objeto: null, entidad: null, rol: null, sector_radar: null, fuente: null };

  it('la clase del Excel dice el tipo, y el objeto el sector', () => {
    expect(clasificacionDe({ ...base, linea: 'Internacionales', tipo: 'CONSULTORIA DE OBRA', objeto: 'INSTALACIÓN DEL SERVICIO DE AGUA POTABLE Y SANEAMIENTO' })).toEqual({
      familia: 'CONSULTORIA',
      sector: 'SANEAMIENTO',
      canal: 'INTERNACIONAL',
    });
  });

  it('el radar dice tipo y sector, energía incluida', () => {
    expect(clasificacionDe({ ...base, rol: 'EJECUCION', sector_radar: 'ENERGIA Y OTRAS INFRAESTRUCTURAS' })).toEqual({ familia: 'OBRA', sector: 'ENERGIA', canal: 'NACIONAL' });
  });

  it('en obras por impuestos, la entidad privada supervisora es consultoría y la empresa privada es obra', () => {
    expect(clasificacionDe({ ...base, fuente: 'OXI', objeto: 'Convocatoria del proceso de selección de la entidad privada supervisora' }).familia).toBe('CONSULTORIA');
    expect(clasificacionDe({ ...base, fuente: 'OXI', objeto: 'Proceso de Selección de la Empresa Privada' })).toMatchObject({ familia: 'OBRA', canal: 'OXI' });
  });

  it('sin fuente que lo diga, queda sin tipo y sin sector', () => {
    expect(clasificacionDe({ ...base, objeto: 'Convocatoria N° 001' })).toEqual({ familia: null, sector: null, canal: 'NACIONAL' });
  });

  it('la clase servicio también es de Mónica, con tilde o sin ella', () => {
    expect(clasificacionDe({ ...base, linea: 'Internacionales', tipo: 'SERVICIO', objeto: 'SUPERVISIÓN DE LA GESTIÓN' }).familia).toBe('SERVICIO');
    expect(clasificacionDe({ ...base, tipo: 'Consultoría de obra' }).familia).toBe('CONSULTORIA');
  });

  it('un aviso de un banco multilateral es internacional, y una fuente desconocida no se supone nacional', () => {
    expect(clasificacionDe({ ...base, fuente: 'MULTILATERAL' }).canal).toBe('INTERNACIONAL');
    expect(clasificacionDe({ ...base, fuente: 'SEACE' }).canal).toBe('NACIONAL');
    expect(clasificacionDe({ ...base, fuente: 'REGULADOR' }).canal).toBeNull();
  });

  it('un estudio de suelos del radar es servicio, como en la hoja; una supervisión que menciona perforación no', () => {
    expect(clasificacionDe({ ...base, rol: 'CONSULTORIA', sector_radar: 'SERVICIOS DE SUELOS Y AFINES' })).toMatchObject({ familia: 'SERVICIO', sector: 'ENERGIA' });
    // El radar le da a toda supervisión el rol de consultoría; «perforación» la manda al sector de suelos.
    expect(
      clasificacionDe({ ...base, rol: 'CONSULTORIA', sector_radar: 'SERVICIOS DE SUELOS Y AFINES', objeto: 'SUPERVISIÓN DE LA PERFORACIÓN DE POZOS TUBULARES' }).familia,
    ).toBe('CONSULTORIA');
  });
});

describe('completar la clasificación', () => {
  it('llena lo vacío, no pisa lo deducido, y deja rastro en el historial', () => {
    const vacio = proceso({ linea: 'Colegios' });
    const puesto = proceso({ objeto: 'SUPERVISIÓN DEL HOSPITAL', familia: 'OBRA', sector: 'COLEGIOS', canal: 'NACIONAL' });
    expect(completarClasificacion(db)).toBe(3);
    expect(de(vacio)).toEqual({ familia: 'CONSULTORIA', sector: 'COLEGIOS', canal: 'NACIONAL' });
    expect(de(puesto)).toEqual({ familia: 'OBRA', sector: 'COLEGIOS', canal: 'NACIONAL' });
    const rastro = db.prepare(`SELECT campo, valor_nuevo FROM historial WHERE proceso_id = ? AND campo IN ('familia', 'sector', 'canal') ORDER BY campo`).all(vacio);
    expect(rastro).toEqual([
      { campo: 'canal', valor_nuevo: 'NACIONAL' },
      { campo: 'familia', valor_nuevo: 'CONSULTORIA' },
      { campo: 'sector', valor_nuevo: 'COLEGIOS' },
    ]);
  });

  it('los valores de antes de la migración se corrigen solos y después se completan', () => {
    const oxi = proceso({ linea: 'Obras por impuestos', familia: 'OXI' });
    completarClasificacion(db);
    expect(de(oxi)).toEqual({ familia: 'CONSULTORIA', sector: null, canal: 'OXI' });
  });

  it('lo que dice el Excel corrige lo que puso una regla, con el valor de antes en el historial', () => {
    // PRO-0065: la 026 le puso consultoría a toda la hoja de internacionales; Mónica lo marcó servicio.
    const id = proceso({ linea: 'Internacionales', tipo: 'SERVICIO', familia: 'CONSULTORIA', canal: 'NACIONAL' });
    completarClasificacion(db);
    expect(de(id)).toMatchObject({ familia: 'SERVICIO', canal: 'INTERNACIONAL' });
    const rastro = db.prepare(`SELECT campo, valor_anterior, valor_nuevo FROM historial WHERE proceso_id = ? AND campo = 'familia'`).all(id);
    expect(rastro).toEqual([{ campo: 'familia', valor_anterior: 'CONSULTORIA', valor_nuevo: 'SERVICIO' }]);
  });

  it('lo que eligió una persona en el alta no lo vuelve a deducir nadie, ni siquiera «Sin sector»', () => {
    const id = proceso({ objeto: 'SERVICIO DE VIGILANCIA DEL LOCAL DE LA UGEL', familia: 'SERVICIO', canal: 'NACIONAL' });
    for (const [campo, valor] of [['familia', 'SERVICIO'], ['sector', null], ['canal', 'NACIONAL']] as const)
      registrarHistorial(db, { autor: U, proceso_id: id, campo, valor_nuevo: valor, tipo: 'EDICION' });
    expect(completarClasificacion(db)).toBe(0);
    expect(de(id)).toEqual({ familia: 'SERVICIO', sector: null, canal: 'NACIONAL' });
  });

  it('un valor de antes de la 051 que todavía aparezca se corrige con su valor anterior en el historial', () => {
    const id = proceso({ objeto: 'X', familia: 'OXI', sector: 'SUELOS' });
    completarClasificacion(db);
    expect(de(id)).toMatchObject({ sector: 'ENERGIA', canal: 'OXI' });
    const rastro = db.prepare(`SELECT campo, valor_anterior, valor_nuevo FROM historial WHERE proceso_id = ? AND campo IN ('familia', 'sector') ORDER BY id`).all(id);
    expect(rastro).toEqual([
      { campo: 'familia', valor_anterior: 'OXI', valor_nuevo: null },
      { campo: 'sector', valor_anterior: 'SUELOS', valor_nuevo: 'ENERGIA' },
    ]);
  });

  it('una segunda pasada no cambia nada ni repite el historial', () => {
    proceso({ linea: 'Hospitales' });
    completarClasificacion(db);
    expect(completarClasificacion(db)).toBe(0);
  });

  it('lo que no se sabe se queda vacío y se vuelve a intentar después', () => {
    const id = proceso({ objeto: 'Convocatoria N° 001' });
    completarClasificacion(db);
    expect(de(id)).toEqual({ familia: null, sector: null, canal: 'NACIONAL' });
    db.prepare(`UPDATE procesos SET objeto = 'SUPERVISIÓN DE LA OBRA DEL HOSPITAL REGIONAL' WHERE id = ?`).run(id);
    completarClasificacion(db);
    expect(de(id)).toEqual({ familia: 'CONSULTORIA', sector: 'HOSPITALES', canal: 'NACIONAL' });
  });
});

describe('la migración del canal', () => {
  it('OXI deja de ser tipo de trabajo, internacional deja de ser sector y suelos pasa a energía', () => {
    // La 051 ya corrió al abrir la base; se aplica su regla a filas con los valores de antes.
    const oxi = proceso({ linea: 'Obras por impuestos', familia: 'OXI' });
    const intl = proceso({ linea: 'Internacionales', familia: 'CONSULTORIA', sector: 'INTERNACIONAL' });
    const suelos = proceso({ linea: 'Servicios de suelos y afines', familia: 'SERVICIO', sector: 'SUELOS' });
    const sql = readFileSync('db/migrations/051_canal.sql', 'utf8');
    db.exec(sql.replace(/ALTER TABLE procesos ADD COLUMN canal TEXT;/, ''));
    expect(de(oxi)).toEqual({ familia: null, sector: null, canal: 'OXI' });
    expect(de(intl)).toEqual({ familia: 'CONSULTORIA', sector: null, canal: 'INTERNACIONAL' });
    expect(de(suelos)).toEqual({ familia: 'SERVICIO', sector: 'ENERGIA', canal: 'NACIONAL' });
  });
});

describe('el Excel sobre un proceso que trajo el radar', () => {
  const filas = JSON.parse(readFileSync('docs/cartera_excel.json', 'utf8')) as FilaExcel[];
  const fila = (hoja: string, clase: string): FilaExcel => ({ ...filas[0]!, hoja, clase, socios: [], notasSocio: [], observaciones: [] });

  it('la hoja y la clase de Mónica corrigen lo que dedujo el radar, y la hoja queda como línea', () => {
    const f = fila('INTERNACIONALES&EXPRESION', 'SERVICIO');
    const id = db.transaction(() => crearProceso(db, { nomenclatura: f.nomenclatura, origen: 'SEACE', linea: 'CARRETERAS', tipo: 'Licitación Pública', objeto: f.objeto, entidad: f.convocante }, U))();
    db.prepare(`UPDATE procesos SET familia = 'CONSULTORIA', sector = 'CARRETERA', canal = 'NACIONAL' WHERE id = ?`).run(id);
    importarFilas(db, [f], U, '2026-12-07');
    expect(db.prepare('SELECT linea, tipo FROM procesos WHERE id = ?').get(id)).toEqual({ linea: 'Internacionales', tipo: 'Licitación Pública' });
    expect(de(id)).toEqual({ familia: 'SERVICIO', sector: 'CARRETERA', canal: 'INTERNACIONAL' });
    // La pasada siguiente no deshace lo que dijo la hoja.
    completarClasificacion(db);
    expect(de(id)).toEqual({ familia: 'SERVICIO', sector: 'CARRETERA', canal: 'INTERNACIONAL' });
  });

  it('una CLASE corregida en internacionales se sostiene al reimportar, sin ir y volver en el historial', () => {
    importarFilas(db, [fila('INTERNACIONALES&EXPRESION', 'CONSULTORIA DE OBRA')], U, '2026-12-07');
    const { id } = db.prepare('SELECT id FROM procesos WHERE nomenclatura = ?').get(filas[0]!.nomenclatura) as { id: string };
    expect(de(id)).toMatchObject({ familia: 'CONSULTORIA', canal: 'INTERNACIONAL' });
    importarFilas(db, [fila('INTERNACIONALES&EXPRESION', 'OBRA')], U, '2026-12-07');
    importarFilas(db, [fila('INTERNACIONALES&EXPRESION', 'OBRA')], U, '2026-12-07');
    completarClasificacion(db);
    expect(de(id)).toMatchObject({ familia: 'OBRA' });
    const rastro = db.prepare(`SELECT valor_anterior, valor_nuevo FROM historial WHERE proceso_id = ? AND campo = 'familia' AND autor = 'sistema' ORDER BY id`).all(id);
    expect(rastro).toEqual([
      { valor_anterior: null, valor_nuevo: 'CONSULTORIA' },
      { valor_anterior: 'CONSULTORIA', valor_nuevo: 'OBRA' },
    ]);
  });

  it('el Excel corrige lo elegido en el alta manual, y lo avisa', () => {
    const f = fila('INTERNACIONALES&EXPRESION', 'CONSULTORIA DE OBRA');
    const id = db.transaction(() => crearProceso(db, { nomenclatura: f.nomenclatura, origen: 'SEACE', linea: null, tipo: null, objeto: f.objeto, entidad: f.convocante }, U))();
    db.prepare(`UPDATE procesos SET familia = 'CONSULTORIA', canal = 'NACIONAL' WHERE id = ?`).run(id);
    for (const [campo, valor] of [['familia', 'CONSULTORIA'], ['canal', 'NACIONAL']] as const)
      registrarHistorial(db, { autor: U, proceso_id: id, campo, valor_nuevo: valor, tipo: 'EDICION' });
    const r = importarFilas(db, [f], U, '2026-12-07');
    expect(de(id)).toMatchObject({ canal: 'INTERNACIONAL' });
    expect(r.avisos).toEqual([`${id}: el Excel dice canal «Internacional»; reemplaza «Nacional», elegido al registrarlo a mano.`]);
    // Y la pasada no lo devuelve: lo último que dijo una persona es el Excel.
    completarClasificacion(db);
    expect(de(id)).toMatchObject({ canal: 'INTERNACIONAL' });
  });

  it('cambiar de hoja en un Excel nuevo se sostiene en las pasadas siguientes', () => {
    importarFilas(db, [fila('CARRETERAS', 'CONSULTORIA DE OBRA')], U, '2026-12-07');
    const { id } = db.prepare('SELECT id FROM procesos WHERE nomenclatura = ?').get(filas[0]!.nomenclatura) as { id: string };
    expect(de(id)).toEqual({ familia: 'CONSULTORIA', sector: 'CARRETERA', canal: 'NACIONAL' });
    importarFilas(db, [fila('OBRAS_HOSPITALES', 'OBRA')], U, '2026-12-07');
    completarClasificacion(db);
    expect(de(id)).toEqual({ familia: 'OBRA', sector: 'HOSPITALES', canal: 'NACIONAL' });
  });
});

describe('los certificados del plantel', () => {
  const cert = (obra: string) => ({ certificado: { obra }, objeto: null }) as unknown as Contraste;

  it('en energía, que no tiene tipología de obra, el equipo entero va primero y no se pliega', () => {
    const lista = [cert('Hospital de Pasco'), cert('Carretera Central')];
    expect(porTipologia(lista, 'ENERGIA')).toEqual({ propios: lista, otros: [] });
    expect(porTipologia(lista, 'HOSPITALES').propios).toHaveLength(1);
  });
});
