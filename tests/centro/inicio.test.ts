import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { esCambioReal, hayQueHacer, queCambio, vencePronto } from '@/core/centro/inicio';

let db: DB;
const U = 'u-monica';
const OTRA = 'u-johvany';
const HOY = '2026-11-20';
const DESDE = '2026-11-19T00:00:00.000Z';
let n = 0;

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(U);
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'j@gbo.pe', 'Johvany', 'x', 'USUARIO')`).run(OTRA);
  n = 0;
});

const feriados = () => leerConfiguracion(db).feriadosSet;

function convocatoria(hitos: Record<string, string> = {}, monto: number | null = 2_000_000): string {
  const id = db.transaction(() =>
    crearProceso(db, { nomenclatura: `CP-${++n}-2026`, origen: 'SEACE', linea: 'CARRETERAS', objeto: `SUPERVISIÓN DE LA OBRA ${n}` }, U),
  )();
  db.prepare('UPDATE procesos SET valor_referencial = ?, ultima_revision_ficha = ? WHERE id = ?').run(monto, '2026-11-20T09:00:00Z', id);
  for (const [tipo, fecha] of Object.entries(hitos)) {
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, ?, ?, 'SEACE', 'CONFIRMADO', 'sistema')`).run(id, tipo, fecha);
  }
  return id;
}

const postular = (id: string) => {
  db.prepare("UPDATE procesos SET decision = 'PARTICIPAR' WHERE id = ?").run(id);
  sincronizarPostulacion(db, id, { autor: U });
};
const presentar = (id: string) => {
  postular(id);
  db.prepare("UPDATE procesos SET decision = 'PRESENTADO' WHERE id = ?").run(id);
  db.prepare("UPDATE postulaciones SET situacion = 'PRESENTADA' WHERE proceso_id = ?").run(id);
};

function anota(proceso: string, campo: string, antes: string | null, ahora: string | null, tipo: string, autor: string, fecha = '2026-11-20T10:00:00.000Z') {
  db.prepare(`INSERT INTO historial (proceso_id, campo, valor_anterior, valor_nuevo, tipo, fecha, autor) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(proceso, campo, antes, ahora, tipo, fecha, autor);
}

/** Mueve una fecha como lo hace el sistema: deja el hito en su valor nuevo y la línea en el historial. */
function mueve(proceso: string, tipo: string, antes: string | null, ahora: string, fecha = '2026-11-20T10:00:00.000Z', autor = 'sistema') {
  db.prepare(
    `INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, ?, ?, 'SEACE', 'CONFIRMADO', 'sistema')
     ON CONFLICT (proceso_id, tipo) DO UPDATE SET fecha = excluded.fecha`,
  ).run(proceso, tipo, ahora);
  anota(proceso, `hito.${tipo}`, antes, ahora, 'CAMBIO', autor, fecha);
}

let o = 0;
function oportunidad(campos: Record<string, string | number | null> = {}): string {
  const id = `OPO-${String(++o).padStart(4, '0')}`;
  const f: Record<string, string | number | null> = {
    id, ocid: `ocds-${id}`, nomenclatura: `CP-CON-${o}-2026`, entidad: 'GOBIERNO REGIONAL', objeto: `SUPERVISIÓN DE LA OBRA ${o}`,
    valor_referencial: 3_000_000, moneda: 'PEN', detectada_en: '2026-11-15T12:00:00.000Z', estado: 'NUEVA', fuente: 'SEACE',
    tramo: 'PRINCIPAL', rol: 'CONSULTORIA', vigencia: 'VIGENTE_PROBABLE', ...campos,
  };
  const cols = Object.keys(f);
  db.prepare(`INSERT INTO oportunidades (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...Object.values(f));
  return id;
}

describe('qué vence pronto', () => {
  it('una oportunidad del radar entra cuando su ficha dio la fecha de presentación; sin fecha, se cuenta', () => {
    const conFecha = oportunidad({ presentacion: '2026-11-26', ficha_leida_en: '2026-11-19T10:00:00.000Z' });
    oportunidad();
    oportunidad({ tramo: 'FUERA_DE_SEGUIMIENTO', presentacion: '2026-11-26' });
    const v = vencePronto(db, HOY, feriados());
    expect(v.filas.map((f) => f.href)).toEqual([`/oportunidades?id=${conFecha}`]);
    expect(v.filas[0]!.origen).toBe('RADAR');
    expect(v.radarSinFecha).toBe(1);
    oportunidad({ fuente: 'OXI', tramo: null });
    expect(vencePronto(db, HOY, feriados()).oxiSinFecha).toBe(1);
  });

  it('trae las fechas de los próximos 14 días en orden, y deja fuera las de después', () => {
    convocatoria({ PRESENTACION: '2026-11-30' });
    convocatoria({ PRESENTACION: '2026-11-24' });
    convocatoria({ PRESENTACION: '2026-12-20' });
    const v = vencePronto(db, HOY, feriados());
    expect(v.filas.map((f) => f.fecha)).toEqual(['2026-11-24', '2026-11-30']);
    expect(v.filas.map((f) => f.tramo)).toEqual(['SEMANA', 'PROXIMA']);
  });

  it('el mismo día, primero lo que GBO decidió presentar y después el monto mayor', () => {
    const grande = convocatoria({ PRESENTACION: '2026-11-25' }, 30_000_000);
    const chica = convocatoria({ PRESENTACION: '2026-11-25' }, 1_500_000);
    const nuestra = convocatoria({ PRESENTACION: '2026-11-25' }, 1_100_000);
    postular(nuestra);
    const v = vencePronto(db, HOY, feriados());
    expect(v.filas.map((f) => f.href)).toEqual([nuestra, grande, chica].map((id) => `/convocatorias/${id}`));
    expect(v.filas[0]!.nuestra).toBe(true);
  });

  it('la buena pro sólo importa si la propuesta se presentó, y entonces la presentación ya no', () => {
    const presentada = convocatoria({ PRESENTACION: '2026-11-21', BUENA_PRO: '2026-11-26' });
    presentar(presentada);
    convocatoria({ PRESENTACION: '2026-11-22', BUENA_PRO: '2026-11-27' });
    const v = vencePronto(db, HOY, feriados());
    expect(v.filas.map((f) => `${f.tipo} ${f.fecha}`)).toEqual(['PRESENTACION 2026-11-22', 'BUENA_PRO 2026-11-26']);
  });

  it('consultas e integración sólo de lo que se está preparando', () => {
    const nuestra = convocatoria({ INTEGRACION: '2026-11-23', PRESENTACION: '2026-11-28' });
    postular(nuestra);
    convocatoria({ INTEGRACION: '2026-11-23', PRESENTACION: '2026-11-28' });
    const v = vencePronto(db, HOY, feriados());
    expect(v.filas.filter((f) => f.tipo === 'INTEGRACION')).toHaveLength(1);
  });

  it('lo que no tiene fecha no se calla: se cuenta', () => {
    convocatoria();
    convocatoria({ PRESENTACION: 'NO SE INTEGRA' });
    const presentada = convocatoria({ PRESENTACION: '2026-11-10' });
    presentar(presentada);
    const v = vencePronto(db, HOY, feriados());
    expect(v.filas).toHaveLength(0);
    expect(v.sinPresentacion).toBe(2);
    expect(v.sinBuenaPro).toBe(1);
  });

  it('una descartada o cerrada no vence', () => {
    const d = convocatoria({ PRESENTACION: '2026-11-25' });
    db.prepare("UPDATE procesos SET decision = 'DESCARTADO' WHERE id = ?").run(d);
    expect(vencePronto(db, HOY, feriados()).filas).toHaveLength(0);
  });
});

describe('qué hay que hacer', () => {
  it('cada grupo trae cinco filas como mucho y dice cuántas son en total', () => {
    for (let i = 0; i < 8; i++) convocatoria({ PRESENTACION: '2026-11-27' }, 1_000_000 + i);
    const g = hayQueHacer(db, HOY, feriados()).grupos.find((x) => x.clave === 'DECIDIR')!;
    expect(g.total).toBe(8);
    expect(g.filas).toHaveLength(5);
  });

  it('lo que falta decidir va con el monto mayor primero', () => {
    convocatoria({ PRESENTACION: '2026-11-24' }, 1_200_000);
    convocatoria({ PRESENTACION: '2026-11-30' }, 25_000_000);
    const g = hayQueHacer(db, HOY, feriados()).grupos.find((x) => x.clave === 'DECIDIR')!;
    expect(g.filas.map((f) => f.monto)).toEqual([25_000_000, 1_200_000]);
  });

  it('una presentada con la buena pro pasada pide anotar el resultado', () => {
    const p = convocatoria({ PRESENTACION: '2026-11-05', BUENA_PRO: '2026-11-12' });
    presentar(p);
    const g = hayQueHacer(db, HOY, feriados()).grupos.find((x) => x.clave === 'ANOTAR')!;
    expect(g.filas.map((f) => f.clave)).toEqual([p]);
  });

  it('las vencidas hace más de una semana sin decisión no hacen fila: se cuentan en una línea', () => {
    convocatoria({ PRESENTACION: '2026-10-01' });
    convocatoria({ PRESENTACION: '2026-11-18' });
    const h = hayQueHacer(db, HOY, feriados());
    expect(h.vencidasViejas).toBe(1);
    expect(h.grupos.find((x) => x.clave === 'VERIFICAR')?.total).toBe(1);
  });

  it('una elevada al OECE no se da por vencida: se cuenta como en suspenso', () => {
    const p = convocatoria({ PRESENTACION: '2026-10-01' });
    db.prepare(`INSERT INTO acciones_seace (proceso_id, categoria, fecha, accion, leida_en, autor) VALUES (?, 'ELEVACION', '2026-09-28', 'Elevacion', '2026-11-20T09:00:00Z', 'sistema')`).run(p);
    const h = hayQueHacer(db, HOY, feriados());
    expect(h.vencidasViejas).toBe(0);
    expect(h.enSuspenso.map((f) => f.clave)).toEqual([p]);
    expect(h.enSuspenso[0]!.detalle).toBe('Elevada el 28/09');
  });

  it('un grupo vacío no aparece', () => {
    expect(hayQueHacer(db, HOY, feriados()).grupos).toEqual([]);
  });
});

describe('qué cambió', () => {
  it('la migración, las reversiones y las diferencias de los datos abiertos son ruido', () => {
    expect(esCambioReal({ tipo: 'MIGRACION', autor: 'sistema', campo: 'hito.PRESENTACION' }, U)).toBe(false);
    expect(esCambioReal({ tipo: 'CAMBIO', autor: 'reversion', campo: 'hito.PRESENTACION' }, U)).toBe(false);
    expect(esCambioReal({ tipo: 'EDICION', autor: 'correccion-20261205', campo: 'valor_referencial' }, U)).toBe(false);
    expect(esCambioReal({ tipo: 'DIFERENCIA', autor: 'sistema', campo: 'hito.PRESENTACION' }, U)).toBe(false);
    expect(esCambioReal({ tipo: 'AVISO', autor: 'sistema', campo: 'revision_pendiente' }, U)).toBe(false);
    expect(esCambioReal({ tipo: 'CAMBIO', autor: 'sistema', campo: 'paso.3.fin' }, U)).toBe(false);
  });

  it('una fecha que movió el SEACE o la ficha leída sí es un cambio', () => {
    expect(esCambioReal({ tipo: 'CAMBIO', autor: 'sistema', campo: 'hito.PRESENTACION' }, U)).toBe(true);
    expect(esCambioReal({ tipo: 'DIFERENCIA', autor: U, campo: 'hito.PRESENTACION' }, U)).toBe(true);
  });

  it('lo que decidió uno mismo no es novedad; lo que decidió otra persona, sí', () => {
    expect(esCambioReal({ tipo: 'EDICION', autor: U, campo: 'decision' }, U)).toBe(false);
    expect(esCambioReal({ tipo: 'EDICION', autor: OTRA, campo: 'decision' }, U)).toBe(true);
    expect(esCambioReal({ tipo: 'EDICION', autor: 'sistema', campo: 'hito.BUENA_PRO' }, U)).toBe(false);
  });

  it('muestra la fecha movida, dice aparte la que apareció y calla la que sólo cambió de hora', () => {
    const a = convocatoria();
    const b = convocatoria();
    const c = convocatoria();
    mueve(a, 'PRESENTACION', '2026-11-24', '2026-12-02');
    mueve(b, 'PRESENTACION', null, '2026-12-02');
    mueve(c, 'PRESENTACION', '2026-11-24T10:00', '2026-11-24T15:00');
    const r = queCambio(db, U, DESDE);
    expect(r.convocatorias.map((x) => x.proceso)).toEqual([a, b]);
    expect(r.convocatorias[0]!.lineas[0]!.tono).toBe('FECHA');
    expect(r.convocatorias[0]!.lineas[0]!.texto).toBe('Presentación: 24/11 → 02/12');
    expect(r.convocatorias[1]!.lineas[0]).toMatchObject({ tono: 'DATO', texto: 'Presentación: 02/12 (antes sin fecha)' });
  });

  it('una fecha que apareció y después se movió no inventa un punto de partida', () => {
    const a = convocatoria();
    mueve(a, 'BUENA_PRO', null, '2026-11-28', '2026-11-20T08:00:00.000Z');
    mueve(a, 'BUENA_PRO', '2026-11-28', '2026-12-03', '2026-11-20T12:00:00.000Z');
    expect(queCambio(db, U, DESDE).convocatorias[0]!.lineas.map((l) => l.texto)).toEqual(['Buena pro: 03/12 (antes sin fecha)']);
  });

  it('las fechas van antes que los avisos aunque el aviso llegue primero, y la presentación antes que las demás', () => {
    const a = convocatoria();
    anota(a, 'accion_seace', null, 'Postergación (2026-11-20): Se reprograma por carga laboral del comité', 'AVISO', U);
    anota(a, 'reinicio', null, 'Proceso reiniciado desde «Absolución de consultas»', 'CAMBIO', U);
    mueve(a, 'CONSULTAS', '2026-11-21', '2026-11-25');
    mueve(a, 'BUENA_PRO', '2026-12-01', '2026-12-09');
    mueve(a, 'PRESENTACION', '2026-11-24', '2026-12-02');
    const c = queCambio(db, U, DESDE).convocatorias[0]!;
    expect(c.lineas.map((l) => l.texto.split(':')[0])).toEqual(['Presentación', 'Buena pro', 'Consultas']);
    expect(c.mas).toBe(2);
  });

  it('una fecha que sólo movió la reimportación del Excel se cuenta y no se lista', () => {
    const a = convocatoria();
    db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', '2026-12-10', 'MIGRACION', 'NO_VERIFICADO', 'sistema')`).run(a);
    anota(a, 'hito.PRESENTACION', '2026-11-24', '2026-12-10', 'MIGRACION', 'sistema');
    const r = queCambio(db, U, DESDE);
    expect(r.convocatorias).toEqual([]);
    expect(r.desdeExcel).toBe(1);
  });

  it('una fecha movida dos veces se dice una sola vez: de la que la persona vio a la que rige', () => {
    const a = convocatoria();
    mueve(a, 'PRESENTACION', '2026-11-24', '2026-11-28', '2026-11-20T08:00:00.000Z');
    mueve(a, 'PRESENTACION', '2026-11-28', '2026-12-02', '2026-11-20T12:00:00.000Z');
    const r = queCambio(db, U, DESDE);
    expect(r.convocatorias[0]!.lineas.map((l) => l.texto)).toEqual(['Presentación: 24/11 → 02/12']);
    expect(r.convocatorias[0]!.mas).toBe(0);
  });

  it('un cambio que después se deshizo no se anuncia: ni la fecha ni el monto', () => {
    const a = convocatoria();
    const b = convocatoria({}, 2_000_000);
    mueve(a, 'PRESENTACION', '2026-11-24', '2026-12-02', '2026-11-20T08:00:00.000Z');
    mueve(a, 'PRESENTACION', '2026-12-02', '2026-11-24', '2026-11-20T12:00:00.000Z', 'reversion');
    anota(b, 'valor_referencial', '2000000', '2500000', 'CAMBIO', 'sistema', '2026-11-20T08:00:00.000Z');
    anota(b, 'valor_referencial', '2500000', '2000000', 'EDICION', 'correccion-20261205', '2026-11-20T12:00:00.000Z');
    expect(queCambio(db, U, DESDE).convocatorias).toEqual([]);
  });

  it('una fecha borrada por limpieza del sistema no es un cambio', () => {
    const a = convocatoria({ BUENA_PRO: '2026-11-23' });
    anota(a, 'hito.BUENA_PRO', '2026-11-23', null, 'EDICION', 'sistema');
    db.prepare("DELETE FROM hitos WHERE proceso_id = ? AND tipo = 'BUENA_PRO'").run(a);
    expect(queCambio(db, U, DESDE).convocatorias).toEqual([]);
  });

  it('lo anterior a la marca no aparece', () => {
    const a = convocatoria();
    mueve(a, 'PRESENTACION', '2026-11-10', '2026-11-12', '2026-11-18T10:00:00.000Z');
    expect(queCambio(db, U, DESDE).convocatorias).toEqual([]);
  });

  it('de las acciones del SEACE muestra la última y cuenta el resto; las que ya estaban anotadas antes de la marca no cuentan', () => {
    const a = convocatoria();
    anota(a, 'accion_seace', null, 'Postergación (2026-10-30): El comité sigue revisando la documentación', 'AVISO', U, '2026-11-15T10:00:00.000Z');
    anota(a, 'accion_seace', null, 'Postergación (2026-10-30): El comité sigue revisando la documentación', 'AVISO', U);
    anota(a, 'accion_seace', null, 'Postergación (2026-11-19): El comité revisa el pliego de absolución', 'AVISO', U);
    anota(a, 'accion_seace', null, 'Postergación (2026-11-20): Se reprograma por carga laboral del comité', 'AVISO', U);
    const r = queCambio(db, U, DESDE);
    expect(r.convocatorias).toHaveLength(1);
    expect(r.convocatorias[0]!.lineas).toHaveLength(1);
    expect(r.convocatorias[0]!.lineas[0]!.texto).toContain('20/11');
    expect(r.convocatorias[0]!.mas).toBe(0);
    expect(r.convocatorias[0]!.accionesAnteriores).toBe(1);
  });

  it('una acción vieja que el sistema ve por primera vez sí se dice, aunque su fecha sea anterior a la marca', () => {
    const a = convocatoria();
    anota(a, 'accion_seace', null, 'Integracion de bases (2026-11-13): Integración de Bases', 'AVISO', U);
    const r = queCambio(db, U, DESDE);
    expect(r.convocatorias.map((x) => x.proceso)).toEqual([a]);
  });

  it('un monto que pasa de nada a cero no es un cambio; de una cifra a otra, sí', () => {
    const a = convocatoria();
    const b = convocatoria();
    anota(a, 'valor_referencial', null, '0', 'CAMBIO', 'sistema');
    anota(b, 'valor_referencial', '2000000', '2500000', 'CAMBIO', 'sistema');
    db.prepare('UPDATE procesos SET valor_referencial = 2500000 WHERE id = ?').run(b);
    expect(queCambio(db, U, DESDE).convocatorias.map((x) => x.proceso)).toEqual([b]);
  });

  it('un monto que se perdió se dice', () => {
    const a = convocatoria({}, 0);
    anota(a, 'valor_referencial', '3902255.55', '0', 'CAMBIO', 'sistema');
    expect(queCambio(db, U, DESDE).convocatorias[0]!.lineas[0]!.texto).toBe('Valor referencial: 3,902,256 → sin monto');
  });

  it('las convocatorias con fechas movidas van antes que las que sólo traen avisos', () => {
    const aviso = convocatoria();
    const fecha = convocatoria();
    mueve(fecha, 'BUENA_PRO', '2026-11-24', '2026-12-02', '2026-11-20T08:00:00.000Z');
    anota(aviso, 'accion_seace', null, 'Postergación (2026-11-20): Se reprograma por carga laboral del comité', 'AVISO', U, '2026-11-20T11:00:00.000Z');
    expect(queCambio(db, U, DESDE).convocatorias.map((x) => x.proceso)).toEqual([fecha, aviso]);
  });

  it('del radar: cuenta lo nuevo, y como cierre sólo lo que ya estaba cuando la persona miró', () => {
    oportunidad({ detectada_en: '2026-11-20T09:00:00.000Z' });
    // Ya estaba y la señal se anotó después de la marca, aunque la buena pro sea de antes.
    oportunidad({ senal_cierre: 'BUENA_PRO', senal_cierre_en: '2026-11-03', registro_revisado_en: '2026-11-20', vigencia: 'CERRADA' });
    // Revisada el mismo día de la marca: no se puede saber si fue antes o después, y contarla la haría reaparecer al marcar.
    oportunidad({ senal_cierre: 'BUENA_PRO', senal_cierre_en: '2026-11-03', registro_revisado_en: '2026-11-18', vigencia: 'CERRADA' });
    // Entró ya cerrada después de la marca: nadie la vio abierta.
    oportunidad({ detectada_en: '2026-11-20T09:00:00.000Z', senal_cierre: 'BUENA_PRO', senal_cierre_en: '2026-11-19', registro_revisado_en: '2026-11-20', vigencia: 'CERRADA' });
    // Ya se sabía cerrada antes de la marca.
    oportunidad({ senal_cierre: 'CONTRATO', senal_cierre_en: '2026-11-01', registro_revisado_en: '2026-11-16', vigencia: 'CERRADA' });
    const r = queCambio(db, U, DESDE);
    expect(r.radarNuevas.total).toBe(1);
    expect(r.radarCerradas).toBe(1);
    // Al marcar visto el mismo día de la revisión, lo ya contado no vuelve.
    expect(queCambio(db, U, '2026-11-20T17:00:00.000Z').radarCerradas).toBe(0);
  });

  it('con tope: dice cuántas convocatorias quedaron fuera', () => {
    for (let i = 0; i < 10; i++) mueve(convocatoria(), 'PRESENTACION', '2026-11-24', '2026-12-02');
    const r = queCambio(db, U, DESDE);
    expect(r.convocatorias).toHaveLength(8);
    expect(r.masConvocatorias).toBe(2);
  });
});
