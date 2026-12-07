import { beforeEach, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearOportunidad, obtenerOportunidad } from '@/core/postulaciones/db/repo';
import { colaDeFichas, urgenciaDe } from '@/core/postulaciones/engine/colaFichas';
import { incorporarRadar } from '@/core/postulaciones/engine/incorporacion';
import { aplicarFichaAOportunidad, oportunidadParaFicha } from '@/core/postulaciones/engine/fichaOportunidad';
import { revisarRegistros } from '@/core/postulaciones/engine/reclasificacion';
import { analizarCronogramaFicha } from '@/core/cartera/engine/ficha_parser';
import type { ClienteOcds } from '@/core/cartera/ocds/client';

const HOY = '2026-12-06';
let db: DB;
let n = 0;

const oportunidad = (x: Partial<Parameters<typeof crearOportunidad>[1]> = {}) =>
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
  }, `${HOY}T12:00:00.000Z`)!;

/** El cronograma tal como lo manda la extensión desde la ficha. */
const cronograma = (presentacion: string) => [
  { etapa: 'Convocatoria', inicio: '20/11/2026', fin: '20/11/2026' },
  { etapa: 'Formulación de consultas y observaciones (Electrónica)', inicio: '21/11/2026 00:01', fin: '27/11/2026 23:59' },
  { etapa: 'Integración de las Bases', inicio: '03/12/2026', fin: '03/12/2026' },
  { etapa: 'Presentación de ofertas (Electrónica)', inicio: `${presentacion} 00:01`, fin: `${presentacion} 23:59` },
];

const leer = (id: string, presentacion: string, ahora = `${HOY}T15:00:00.000Z`) => {
  const crono = cronograma(presentacion);
  return aplicarFichaAOportunidad(db, obtenerOportunidad(db, id)!, analizarCronogramaFicha(crono).hitos, {
    usuario: 'U-1', nomenclatura: obtenerOportunidad(db, id)!.nomenclatura!, cronograma: crono, html_hash: null, ahora, hoy: ahora.slice(0, 10),
  });
};

beforeEach(() => {
  db = abrirBase(':memory:');
  n = 0;
});

describe('la urgencia, como la define el prompt', () => {
  it('hasta 72 horas urgente, de 4 a 7 días próximo, más de 7 planificar', () => {
    expect(urgenciaDe('2026-12-09', true, HOY)).toEqual({ urgencia: 'URGENTE', dias: 3 });
    expect(urgenciaDe('2026-12-10', true, HOY)).toEqual({ urgencia: 'PROXIMO', dias: 4 });
    expect(urgenciaDe('2026-12-13', true, HOY)).toEqual({ urgencia: 'PROXIMO', dias: 7 });
    expect(urgenciaDe('2026-12-14', true, HOY)).toEqual({ urgencia: 'PLANIFICAR', dias: 8 });
  });

  it('sin presentación se distingue «nunca se leyó» de «se leyó y no la traía»', () => {
    expect(urgenciaDe(null, false, HOY).urgencia).toBe('SIN_LEER');
    expect(urgenciaDe(null, true, HOY).urgencia).toBe('SIN_FECHA');
  });
});

describe('la cola de fichas', () => {
  /** El radar entra a la cartera y la cola habla de procesos: se traduce cada detección a su proceso. */
  const aLaCartera = (...os: { id: string }[]) => {
    incorporarRadar(db, HOY);
    return os.map((o) => obtenerOportunidad(db, o.id)!.proceso_id!);
  };
  const cola = (hoy = HOY) => colaDeFichas(db, hoy).hoy.map((f) => f.id);

  it('sale de la cartera: lo abierto del SEACE que GBO no descartó ni presentó', () => {
    const dentro = oportunidad();
    oportunidad({ valor_referencial: 450_000 }); // complementario: no entra a la cartera
    const cerrada = oportunidad();
    db.prepare("UPDATE oportunidades SET senal_cierre = 'BUENA_PRO', vigencia = 'CERRADA' WHERE id = ?").run(cerrada.id);
    oportunidad({ fuente: 'OXI' }); // sin ficha en el SEACE
    const nogo = oportunidad();
    const presentada = oportunidad();
    const cerradaDespues = oportunidad();
    const [pDentro, pNogo, pPresentada, pCerrada] = aLaCartera(dentro, nogo, presentada, cerradaDespues);
    db.prepare("UPDATE procesos SET decision = 'DESCARTADO' WHERE id = ?").run(pNogo);
    db.prepare("UPDATE procesos SET decision = 'PRESENTADO' WHERE id = ?").run(pPresentada);
    db.prepare(
      `INSERT INTO postulaciones (id, proceso_id, situacion, creado_en, actualizado_en) VALUES ('POS-1', ?, 'PRESENTADA', '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z')`,
    ).run(pPresentada);
    db.prepare("UPDATE procesos SET cerrado_en = '2026-12-05' WHERE id = ?").run(pCerrada);
    expect(cola()).toEqual([pDentro]);
  });

  it('la consultoría va antes que la obra, aunque la obra sea más urgente', () => {
    const obra = oportunidad({ objeto: 'MEJORAMIENTO DE LA CARRETERA', categoria: 'works' });
    const consultoria = oportunidad();
    leer(obra.id, '07/12/2026', '2026-12-05T15:00:00.000Z'); // urgente, leída ayer
    const [pObra, pConsultoria] = aLaCartera(obra, consultoria);
    expect(cola()).toEqual([pConsultoria, pObra]);
  });

  it('dentro de la consultoría: urgente, próximo, sin leer, planificar', () => {
    const sinLeer = oportunidad();
    const planificar = oportunidad();
    const urgente = oportunidad();
    const proximo = oportunidad();
    leer(planificar.id, '30/12/2026', '2026-11-20T15:00:00.000Z');
    leer(urgente.id, '08/12/2026', '2026-12-05T15:00:00.000Z');
    leer(proximo.id, '11/12/2026', '2026-12-02T15:00:00.000Z');
    const [pSinLeer, pPlanificar, pUrgente, pProximo] = aLaCartera(sinLeer, planificar, urgente, proximo);
    expect(cola()).toEqual([pUrgente, pProximo, pSinLeer, pPlanificar]);
  });

  it('a igual urgencia, el monto mayor primero', () => {
    const chica = oportunidad({ valor_referencial: 1_000_000 });
    const grande = oportunidad({ valor_referencial: 30_000_000 });
    const [pChica, pGrande] = aLaCartera(chica, grande);
    expect(cola()).toEqual([pGrande, pChica]);
  });

  it('una ficha leída hoy no vuelve a la cola hasta que le toque, y se cuenta como al día', () => {
    const o = oportunidad();
    leer(o.id, '20/12/2026');
    const [p] = aLaCartera(o);
    const c = colaDeFichas(db, HOY);
    expect(c.hoy).toEqual([]);
    expect(c.alDia).toBe(1);
    expect(cola('2026-12-13')).toEqual([p]); // planificar: a los 7 días
  });

  it('una urgente se relee cada día: las entidades prorrogan', () => {
    const o = oportunidad();
    leer(o.id, '08/12/2026');
    aLaCartera(o);
    expect(cola()).toEqual([]);
    expect(colaDeFichas(db, '2026-12-07').hoy.map((f) => f.urgencia)).toEqual(['URGENTE']);
  });

  it('la lectura que la extensión deja en el proceso cuenta igual', () => {
    const [p] = aLaCartera(oportunidad());
    expect(cola()).toEqual([p]);
    db.prepare("UPDATE procesos SET ultima_revision_ficha = ? WHERE id = ?").run(`${HOY}T16:00:00.000Z`, p);
    db.prepare(
      `INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', '2026-12-20', 'FICHA_SEACE', 'CONFIRMADO', 'U-1')
       ON CONFLICT (proceso_id, tipo) DO UPDATE SET fecha = excluded.fecha`,
    ).run(p);
    expect(colaDeFichas(db, HOY)).toMatchObject({ hoy: [], alDia: 1 });
  });

  it('sin actualizar son sólo las leídas a las que les toca volver: las nunca leídas van aparte', () => {
    const nunca = oportunidad();
    const leida = oportunidad();
    const alDia = oportunidad();
    leer(leida.id, '30/12/2026', '2026-11-20T15:00:00.000Z'); // planificar, leída hace 16 días
    leer(alDia.id, '30/12/2026', '2026-12-05T15:00:00.000Z'); // leída anteayer: no toca
    const [pNunca, pLeida] = aLaCartera(nunca, leida, alDia);
    const c = colaDeFichas(db, HOY);
    expect(c.porActualizar.map((f) => f.id)).toEqual([pLeida]);
    expect(c.nuncaLeidas.map((f) => f.id)).toEqual([pNunca]);
    expect(c.alDia).toBe(1);
  });

  it('con la presentación pasada sale de la cola', () => {
    const o = oportunidad();
    leer(o.id, '15/12/2026');
    aLaCartera(o);
    expect(cola('2026-12-20')).toEqual([]);
  });
});

describe('la ficha aplicada a una oportunidad', () => {
  it('guarda presentación con hora, fin de consultas e integración, y la lectura misma', () => {
    const o = oportunidad();
    const detalle = leer(o.id, '15/12/2026');
    expect(obtenerOportunidad(db, o.id)).toMatchObject({
      presentacion: '2026-12-15', presentacion_hora: '23:59', consultas_fin: '2026-11-27', integracion: '2026-12-03',
      ficha_leida_en: `${HOY}T15:00:00.000Z`,
    });
    expect(detalle.find((d) => d.tipo === 'PRESENTACION')).toEqual({ tipo: 'PRESENTACION', clase: 'NUEVA', antes: null, despues: '2026-12-15 23:59' });
    expect((db.prepare('SELECT COUNT(*) n FROM capturas_ficha_oportunidad').get() as { n: number }).n).toBe(1);
  });

  it('una segunda lectura informa lo que cambió', () => {
    const o = oportunidad();
    leer(o.id, '15/12/2026');
    const detalle = leer(o.id, '18/12/2026', `${HOY}T18:00:00.000Z`);
    expect(detalle.find((d) => d.tipo === 'PRESENTACION')).toMatchObject({ clase: 'CAMBIO', antes: '2026-12-15 23:59', despues: '2026-12-18 23:59' });
    expect(detalle.find((d) => d.tipo === 'INTEGRACION')?.clase).toBe('IGUAL');
  });

  it('después de leer la ficha, los datos abiertos ya no pisan la integración', async () => {
    const o = oportunidad();
    leer(o.id, '15/12/2026');
    const registro = { records: [{ compiledRelease: { ocid: o.ocid, tender: { documents: [{ title: 'Bases Integradas', datePublished: '2026-11-25T10:00:00-05:00' }] } } }] };
    const cliente = { obtenerRecord: async () => registro } as unknown as ClienteOcds;
    await revisarRegistros(db, cliente, { hoy: '2026-12-20', cadaDias: 0, cadaDiasPrincipal: 0 });
    expect(obtenerOportunidad(db, o.id)!.integracion).toBe('2026-12-03');
  });
});

describe('a qué oportunidad corresponde una ficha', () => {
  it('por nomenclatura exacta', () => {
    const o = oportunidad();
    expect(oportunidadParaFicha(db, o.nomenclatura!, null)).toEqual({ tipo: 'UNA', oportunidad: obtenerOportunidad(db, o.id) });
  });

  it('si dos entidades comparten la nomenclatura, desempata la entidad de la fila del buscador', () => {
    const a = oportunidad({ nomenclatura: 'CP-ABR-1-2026-MDA/CS-1', entidad: 'MUNICIPALIDAD DISTRITAL DE ACOCHACA' });
    oportunidad({ nomenclatura: 'CP-ABR-1-2026-MDA/CS-1', entidad: 'MUNICIPALIDAD DISTRITAL DE APATA' });
    const r = oportunidadParaFicha(db, 'CP-ABR-1-2026-MDA/CS-1', 'Municipalidad Distrital de Acochaca');
    expect(r.tipo === 'UNA' && r.oportunidad.id).toBe(a.id);
  });

  it('sin entidad y con dos candidatas no elige: devuelve la lista', () => {
    oportunidad({ nomenclatura: 'CP-ABR-1-2026-MDA/CS-1', entidad: 'MUNICIPALIDAD DISTRITAL DE ACOCHACA' });
    oportunidad({ nomenclatura: 'CP-ABR-1-2026-MDA/CS-1', entidad: 'MUNICIPALIDAD DISTRITAL DE APATA' });
    const r = oportunidadParaFicha(db, 'CP-ABR-1-2026-MDA/CS-1', null);
    expect(r.tipo).toBe('VARIAS');
  });

  it('la ficha de una reconvocatoria encuentra la fila del mismo proceso', () => {
    const o = oportunidad({ nomenclatura: 'CP CON-SM-7-2026-GRP-1' });
    const r = oportunidadParaFicha(db, 'CP CON-SM-7-2026-GRP-2', 'GOBIERNO REGIONAL DE PASCO');
    expect(r.tipo === 'UNA' && r.oportunidad.id).toBe(o.id);
  });

  it('lo que no está en ningún lado se dice', () => {
    expect(oportunidadParaFicha(db, 'CP-X-9-2026-Z-1', null).tipo).toBe('NINGUNA');
  });
});
