import type { DB } from '@/lib/db';
import { ahoraISO, crearProceso, escribirSistema, registrarHistorial } from '@/core/cartera/db/repo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { marcarRevision, recalcular } from '@/core/cartera/engine/recalculo';
import {
  actualizarPostulacion,
  crearPostulacion,
  iniciarPaso,
  obtenerOportunidad,
  postulacionDe,
  terminarPaso,
  type ContextoPaso,
} from '../db/repo';
import { sincronizarPostulacion } from './transiciones';
import { MOTIVOS_DESCARTE, PASO_BUSQUEDA, PASO_DECISION, type Oportunidad } from '../db/schema';

/**
 * Decidir una oportunidad de la bandeja (R0.5 a R0.7).
 *
 * Postular crea el proceso en la cartera y abre su postulación con los pasos 1 y 2 ya cerrados con
 * las fechas de la oportunidad: convocatoria → detección (paso 1) y detección → decisión (paso 2).
 * Descartar deja la oportunidad guardada con su motivo y no crea nada en la cartera (decisión 36).
 */

export class ErrorOportunidad extends Error {}

/**
 * Lleva al proceso el historial que se escribió cuando esto era sólo una oportunidad.
 *
 * Una reconvocatoria consolidada se anota mientras la convocatoria está en la bandeja, cuando
 * todavía no hay proceso al que colgarla. Al pasar a la cartera, esas entradas tienen que viajar
 * con ella: si no, al abrir el proceso no se ve que hubo dos llamadas.
 */
function adoptarHistorialDeLaOportunidad(db: DB, oportunidadId: string, procesoId: string, autor: string) {
  const r = db
    .prepare(`UPDATE historial SET proceso_id = ? WHERE proceso_id IS NULL AND campo LIKE ?`)
    .run(procesoId, `oportunidad.${oportunidadId}%`);
  if (r.changes > 0) {
    registrarHistorial(db, {
      autor,
      proceso_id: procesoId,
      campo: 'historial',
      valor_nuevo: `Se trajeron ${r.changes} anotación(es) de cuando era una oportunidad detectada`,
      tipo: 'MIGRACION',
    });
  }
}

function marcarDecidida(db: DB, o: Oportunidad, estado: Oportunidad['estado'], usuarioId: string, extra: Partial<Oportunidad> = {}) {
  const ahora = ahoraISO();
  db.prepare(
    `UPDATE oportunidades SET estado = @estado, decidida_en = @decidida_en, decidida_por = @decidida_por,
       motivo_descarte = COALESCE(@motivo_descarte, motivo_descarte), nota = COALESCE(@nota, nota),
       proceso_id = COALESCE(@proceso_id, proceso_id) WHERE id = @id`,
  ).run({
    id: o.id,
    estado,
    decidida_en: o.decidida_en ?? ahora,
    decidida_por: usuarioId,
    motivo_descarte: extra.motivo_descarte ?? null,
    nota: extra.nota ?? null,
    proceso_id: extra.proceso_id ?? null,
  });
  if (extra.proceso_id) adoptarHistorialDeLaOportunidad(db, o.id, extra.proceso_id, usuarioId);
  registrarHistorial(db, {
    autor: usuarioId,
    proceso_id: extra.proceso_id ?? null,
    campo: `oportunidad.${o.id}`,
    valor_anterior: o.estado,
    valor_nuevo: extra.motivo_descarte ? `${estado} · ${extra.motivo_descarte}` : estado,
    tipo: 'EDICION',
  });
  return ahora;
}

/** El sector de la cartera que corresponde al del radar. Energía no tiene sector en la cartera: queda sin sector. */
const SECTOR_CARTERA: Record<string, string> = {
  'CARRETERAS Y TRANSPORTE': 'CARRETERA',
  'COLEGIOS Y EDUCACION': 'COLEGIOS',
  'HOSPITALES Y SALUD': 'HOSPITALES',
  'AGUA, SANEAMIENTO Y RIEGO': 'SANEAMIENTO',
  'SERVICIOS DE SUELOS Y AFINES': 'SUELOS',
};

/** Crea en la cartera el proceso de una oportunidad, con lo que se sabe de ella. Va dentro de una transacción. */
export function crearProcesoDesde(
  db: DB,
  o: Oportunidad,
  linea: string | null,
  decision: 'PARTICIPAR' | 'EVALUANDO' | 'POR_REVISAR',
  usuarioId: string,
  datos: { cliente_postor?: string | null } = {},
): string {
    // Una licitación registrada a mano trae su cronograma, cliente y bases; se aplican al crear el proceso.
    const manual = o.manual
      ? (JSON.parse(o.manual) as {
          origen?: 'SEACE' | 'MANUAL';
          cronograma?: Record<string, string | null>;
          cliente?: string | null;
          responsable_id?: string | null;
          enlace_bases?: string | null;
          observaciones?: string | null;
        })
      : null;
    const procesoId = crearProceso(
      db,
      {
        nomenclatura: o.nomenclatura,
        origen: manual?.origen ?? (o.fuente === 'OXI' ? 'MANUAL' : 'SEACE'),
        linea,
        // La entidad entra desde el alta: junto con la nomenclatura identifica el proceso, porque
        // en el SEACE dos entidades pueden usar la misma nomenclatura.
        entidad: o.entidad,
        // Obras por Impuestos no está en el SEACE: lo encontrado en internet pasa tal cual a la cartera.
        ...(o.fuente === 'OXI'
          ? { objeto: o.objeto, tipo: o.tipo, valor_referencial: o.valor_referencial, moneda: o.moneda ?? 'PEN' }
          : {}),
        decision,
        cliente: datos.cliente_postor ?? manual?.cliente ?? null,
        responsable_id: manual?.responsable_id ?? null,
        enlace_bases: manual?.enlace_bases ?? (o.fuente === 'OXI' ? (o.url ?? null) : null),
        observaciones: manual?.observaciones ?? null,
      },
      usuarioId,
    );
    // Lo que se sabe del cronograma entra a la cartera. La presentación sólo existe si alguien leyó
    // la ficha, así que entra confirmada y con su hora; integración y consultas pueden venir de
    // los datos abiertos, y entonces entran sin verificar hasta que la ficha las confirme.
    if (!manual?.cronograma) {
      const leida = !!o.ficha_leida_en;
      const hito = db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, hora, fuente, estado_dato, autor) VALUES (?, ?, ?, ?, ?, ?, ?)`);
      if (o.presentacion)
        hito.run(
          procesoId, 'PRESENTACION', o.presentacion, o.presentacion_hora ?? null,
          o.fuente === 'OXI' ? 'MANUAL' : leida ? 'FICHA_SEACE' : 'SEACE',
          o.fuente === 'OXI' ? 'MANUAL' : leida ? 'CONFIRMADO' : 'NO_VERIFICADO',
          usuarioId,
        );
      for (const [tipo, fecha] of [['INTEGRACION', o.integracion], ['CONSULTAS', o.consultas_fin]] as const)
        if (fecha && o.fuente !== 'OXI') hito.run(procesoId, tipo, fecha, null, leida ? 'FICHA_SEACE' : 'SEACE', leida ? 'CONFIRMADO' : 'NO_VERIFICADO', usuarioId);
    }
    if (manual?.cronograma) {
      const inserta = db.prepare(
        `INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, ?, ?, 'MANUAL', 'MANUAL', ?)`,
      );
      for (const [tipo, f] of Object.entries(manual.cronograma)) {
        if (!f) continue;
        inserta.run(procesoId, tipo, f, usuarioId);
        registrarHistorial(db, { autor: usuarioId, proceso_id: procesoId, campo: `hito.${tipo}`, valor_nuevo: f, tipo: 'EDICION' });
      }
      if (manual.origen === 'SEACE') {
        marcarRevision(db, procesoId, Object.values(manual.cronograma).some(Boolean) ? 'Registrado manualmente: confirmar el cronograma en el SEACE' : 'Registrado manualmente sin cronograma: tomarlo de la ficha');
      }
    }
    escribirSistema(db, procesoId, {
      ocid: o.ocid,
      entidad: o.entidad,
      objeto: o.objeto,
      tipo: o.tipo,
      valor_referencial: o.valor_referencial,
      moneda: o.moneda,
    });
    // Qué clase de trabajo y de qué sector, desde la clasificación guardada del radar: sin esto, lo
    // detectado no cae en ninguna pestaña de la cartera.
    db.prepare(`UPDATE procesos SET familia = COALESCE(familia, ?), sector = COALESCE(sector, ?), ultima_revision_ficha = COALESCE(ultima_revision_ficha, ?) WHERE id = ?`).run(
      o.fuente === 'OXI' ? 'OXI' : o.rol === 'EJECUCION' ? 'OBRA' : o.rol === 'CONSULTORIA' ? 'CONSULTORIA' : null,
      (o.sector && SECTOR_CARTERA[o.sector]) ?? null,
      o.ficha_leida_en ?? null,
      procesoId,
    );
    return procesoId;
}

/** Pasa la oportunidad a la cartera como proceso con decisión «Participar» y abre su postulación. */
export function postularOportunidad(
  db: DB,
  oportunidadId: string,
  usuarioId: string,
  datos: { linea?: string | null; cliente_postor?: string | null } = {},
): string {
  const o = obtenerOportunidad(db, oportunidadId);
  if (!o) throw new ErrorOportunidad('La oportunidad no existe');
  // Ya postulada: el proceso existe y su decisión pasó de «Evaluando». Volver a postular no hace nada.
  if (o.proceso_id) {
    const p = db.prepare('SELECT decision FROM procesos WHERE id = ?').get(o.proceso_id) as { decision: string } | undefined;
    if (p && p.decision !== 'EVALUANDO' && p.decision !== 'POR_REVISAR') return o.proceso_id;
  }
  const linea = datos.linea ?? o.linea_sugerida;
  if (!linea && !o.proceso_id) throw new ErrorOportunidad('Falta la línea del proceso');

  return db.transaction(() => {
    // Si ya estaba en la cartera en evaluación, se usa ese proceso y pasa a «Participar».
    let procesoId = o.proceso_id;
    if (procesoId) {
      db.prepare(`UPDATE procesos SET decision = 'PARTICIPAR', actualizado_en = ? WHERE id = ?`).run(ahoraISO(), procesoId);
      registrarHistorial(db, { autor: usuarioId, proceso_id: procesoId, campo: 'decision', valor_anterior: 'EVALUANDO', valor_nuevo: 'PARTICIPAR', tipo: 'EDICION' });
    } else procesoId = crearProcesoDesde(db, o, linea!, 'PARTICIPAR', usuarioId, datos);
    const decidida = marcarDecidida(db, o, 'EN_CARTERA', usuarioId, { proceso_id: procesoId });
    const post = postulacionDe(db, procesoId) ?? crearPostulacion(db, procesoId, { oportunidad_id: o.id, cliente_postor: datos.cliente_postor ?? null });
    const ctx: ContextoPaso = { autor: 'sistema', procesoId };
    const desdeBusqueda = o.publicada_en ? `${o.publicada_en}T12:00:00.000Z` : o.detectada_en;
    iniciarPaso(db, post.id, PASO_BUSQUEDA, desdeBusqueda, 'SISTEMA', ctx);
    terminarPaso(db, post.id, PASO_BUSQUEDA, o.detectada_en, 'SISTEMA', ctx);
    iniciarPaso(db, post.id, PASO_DECISION, o.detectada_en, 'SISTEMA', ctx);
    terminarPaso(db, post.id, PASO_DECISION, decidida, 'SISTEMA', ctx);
    actualizarPostulacion(db, post.id, { decidida_en: decidida, situacion: 'EN_PREPARACION' });
    sincronizarPostulacion(db, procesoId, { ahora: decidida });
    recalcular(db, procesoId, decidida.slice(0, 10), leerConfiguracion(db));
    return procesoId;
  })();
}

export function descartarOportunidad(db: DB, oportunidadId: string, motivo: string, usuarioId: string, nota?: string): void {
  const o = obtenerOportunidad(db, oportunidadId);
  if (!o) throw new ErrorOportunidad('La oportunidad no existe');
  if (!motivo.trim()) throw new ErrorOportunidad('El descarte necesita un motivo');
  if (!MOTIVOS_DESCARTE.includes(motivo as (typeof MOTIVOS_DESCARTE)[number])) {
    throw new ErrorOportunidad('Motivo de descarte no válido');
  }
  db.transaction(() => marcarDecidida(db, o, 'DESCARTADA', usuarioId, { motivo_descarte: motivo, nota: nota ?? null }))();
}

/** Evaluar la pasa a la cartera como proceso «Evaluando»: ahí se completan sus datos, se revisa en el SEACE y se decide. */
export function evaluarOportunidad(db: DB, oportunidadId: string, usuarioId: string, nota?: string): string {
  const o = obtenerOportunidad(db, oportunidadId);
  if (!o) throw new ErrorOportunidad('La oportunidad no existe');
  if (o.proceso_id) return o.proceso_id;
  return db.transaction(() => {
    const procesoId = crearProcesoDesde(db, o, o.linea_sugerida ?? 'Por definir', 'EVALUANDO', usuarioId);
    marcarDecidida(db, o, 'EN_CARTERA', usuarioId, { nota: nota ?? null, proceso_id: procesoId });
    recalcular(db, procesoId, ahoraISO().slice(0, 10), leerConfiguracion(db));
    return procesoId;
  })();
}
