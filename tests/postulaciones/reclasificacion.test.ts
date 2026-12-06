import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { abrirBase, type DB } from '@/lib/db';
import type { ClienteOcds, OcdsRecordResponse } from '@/core/cartera/ocds/client';
import { consolidarReconvocatoria, crearOportunidad, obtenerOportunidad } from '@/core/postulaciones/db/repo';
import { reclasificar, revisarCierres } from '@/core/postulaciones/engine/reclasificacion';

const FIXTURES = path.join(process.cwd(), 'tests/cartera/fixtures/ocds');
const record = (archivo: string): OcdsRecordResponse => JSON.parse(readFileSync(path.join(FIXTURES, archivo), 'utf8'));
const CON_BUENA_PRO = record('CP-ABR-12-2026-PRORRIDRE_DEC-1.json');
const ABIERTA = record('CP-ABR-7-2026-MTC_21-1.json');

/** Cliente falso: un registro por ocid, y cuenta las consultas. */
function clienteCon(registros: Record<string, OcdsRecordResponse | Error>) {
  const consultas: string[] = [];
  const cliente = {
    obtenerRecord: async (ocid: string) => {
      consultas.push(ocid);
      const r = registros[ocid];
      if (r instanceof Error) throw r;
      return r ?? { records: [] };
    },
  } as unknown as ClienteOcds;
  return { cliente, consultas };
}

let db: DB;
let n = 0;
const oportunidad = (x: Partial<Parameters<typeof crearOportunidad>[1]> = {}, detectada = '2026-12-01T12:00:00.000Z') =>
  crearOportunidad(db, {
    ocid: `ocds-${++n}`,
    nomenclatura: `CP CON-SM-${n}-2026-GRP-1`,
    entidad: 'GOBIERNO REGIONAL DE PASCO',
    objeto: 'SUPERVISION DE LA OBRA MEJORAMIENTO DEL HOSPITAL',
    categoria: 'services',
    region: 'PASCO',
    valor_referencial: 2_000_000,
    publicada_en: '2026-11-20',
    ...x,
  }, detectada)!;

beforeEach(() => {
  db = abrirBase(':memory:');
  n = 0;
});

describe('la clasificación se guarda al detectar', () => {
  it('cada fila nueva nace con tramo, rol, sector y vigencia', () => {
    const o = obtenerOportunidad(db, oportunidad().id)!;
    expect(o).toMatchObject({ tramo: 'PRINCIPAL', rol: 'CONSULTORIA', sector: 'HOSPITALES Y SALUD', vigencia: 'VIGENTE_PROBABLE' });
  });

  it('el tramo guardado ya usa el lugar de la obra, no la sede de un programa nacional', () => {
    const o = oportunidad({
      entidad: 'PROGRAMA NACIONAL DE SANEAMIENTO RURAL',
      region: 'LIMA',
      objeto: 'EXPEDIENTE TECNICO DE AGUA POTABLE EN MASISEA, PROVINCIA DE CORONEL PORTILLO, \\nUCAYALI',
      valor_referencial: 255_535,
    });
    expect(obtenerOportunidad(db, o.id)!.tramo).toBe('COMPLEMENTARIO');
  });
});

describe('reclasificar', () => {
  it('pone al día la vigencia cuando pasan los 90 días, sin que cambie nada más en la fila', () => {
    const o = oportunidad({ publicada_en: '2026-09-01' }, '2026-09-02T12:00:00.000Z');
    expect(obtenerOportunidad(db, o.id)!.vigencia).toBe('VIGENTE_PROBABLE');
    const r = reclasificar(db, '2026-12-06');
    expect(obtenerOportunidad(db, o.id)!.vigencia).toBe('POR_CONFIRMAR');
    expect(r.cambiadas).toBe(1);
    expect(r.movimientos.vigencia).toEqual({ 'VIGENTE_PROBABLE → POR_CONFIRMAR': 1 });
  });

  it('una segunda pasada el mismo día no cambia nada', () => {
    oportunidad();
    reclasificar(db, '2026-12-06');
    expect(reclasificar(db, '2026-12-06').cambiadas).toBe(0);
  });

  it('clasifica las filas que nacieron antes de que existieran las columnas', () => {
    const o = oportunidad();
    db.prepare('UPDATE oportunidades SET rol = NULL, sector = NULL, vigencia = NULL WHERE id = ?').run(o.id);
    reclasificar(db, '2026-12-06');
    expect(obtenerOportunidad(db, o.id)).toMatchObject({ rol: 'CONSULTORIA', sector: 'HOSPITALES Y SALUD', vigencia: 'VIGENTE_PROBABLE' });
  });
});

describe('revisarCierres', () => {
  it('guarda la señal y la fecha, y la fila pasa a cerrada', async () => {
    const o = oportunidad();
    const { cliente } = clienteCon({ [o.ocid]: CON_BUENA_PRO });
    const r = await revisarCierres(db, cliente, { hoy: '2026-12-06' });
    expect(r).toMatchObject({ consultadas: 1, cerradas: 1, errores: 0 });
    const f = obtenerOportunidad(db, o.id)!;
    expect(f).toMatchObject({ senal_cierre: 'BUENA_PRO', vigencia: 'CERRADA', cierre_revisado_en: '2026-12-06' });
    expect(f.senal_cierre_en).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('sin señal la fila sigue vigente, queda revisada y no se vuelve a consultar hasta dentro de una semana', async () => {
    const o = oportunidad();
    const { cliente, consultas } = clienteCon({ [o.ocid]: ABIERTA });
    await revisarCierres(db, cliente, { hoy: '2026-12-06' });
    expect(obtenerOportunidad(db, o.id)).toMatchObject({ senal_cierre: null, vigencia: 'VIGENTE_PROBABLE', cierre_revisado_en: '2026-12-06' });
    await revisarCierres(db, cliente, { hoy: '2026-12-10' });
    expect(consultas).toHaveLength(1);
    await revisarCierres(db, cliente, { hoy: '2026-12-13' });
    expect(consultas).toHaveLength(2);
  });

  it('una fila cerrada no se vuelve a consultar', async () => {
    const o = oportunidad();
    const { cliente, consultas } = clienteCon({ [o.ocid]: CON_BUENA_PRO });
    await revisarCierres(db, cliente, { hoy: '2026-12-06' });
    await revisarCierres(db, cliente, { hoy: '2026-12-20' });
    expect(consultas).toHaveLength(1);
  });

  it('una consulta fallida no marca la fila como revisada: vuelve mañana', async () => {
    const o = oportunidad();
    const { cliente, consultas } = clienteCon({ [o.ocid]: new Error('503') });
    const r = await revisarCierres(db, cliente, { hoy: '2026-12-06' });
    expect(r.errores).toBe(1);
    expect(obtenerOportunidad(db, o.id)!.cierre_revisado_en).toBeNull();
    await revisarCierres(db, cliente, { hoy: '2026-12-07' });
    expect(consultas).toHaveLength(2);
  });

  it('respeta el tope y empieza por las nunca revisadas', async () => {
    const vieja = oportunidad();
    db.prepare("UPDATE oportunidades SET cierre_revisado_en = '2026-11-01' WHERE id = ?").run(vieja.id);
    const nueva = oportunidad();
    const { cliente, consultas } = clienteCon({});
    const r = await revisarCierres(db, cliente, { hoy: '2026-12-06', maximo: 1 });
    expect(consultas).toEqual([nueva.ocid]);
    expect(r.pendientes).toBe(1);
  });

  it('no consulta lo que GBO no sigue ni lo que no viene del SEACE', async () => {
    oportunidad({ valor_referencial: 50_000 }); // fuera de seguimiento
    oportunidad({ fuente: 'OXI' });
    const { cliente, consultas } = clienteCon({});
    await revisarCierres(db, cliente, { hoy: '2026-12-06' });
    expect(consultas).toEqual([]);
  });
});

describe('una reconvocatoria borra la señal de la llamada anterior', () => {
  it('la llamada nueva nace vigente aunque la anterior quedara desierta', async () => {
    const o = oportunidad();
    const { cliente } = clienteCon({ [o.ocid]: CON_BUENA_PRO });
    await revisarCierres(db, cliente, { hoy: '2026-12-06' });
    expect(obtenerOportunidad(db, o.id)!.vigencia).toBe('CERRADA');

    consolidarReconvocatoria(db, obtenerOportunidad(db, o.id)!, {
      ocid: 'ocds-reconvocada',
      nomenclatura: 'CP CON-SM-1-2026-GRP-2',
      publicada_en: '2026-12-05',
    });
    expect(obtenerOportunidad(db, o.id)).toMatchObject({
      ocid: 'ocds-reconvocada', senal_cierre: null, cierre_revisado_en: null, vigencia: 'VIGENTE_PROBABLE',
    });
  });
});
