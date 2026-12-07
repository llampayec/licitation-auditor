import type { DB } from '@/lib/db';
import { ahoraISO, crearProceso, escribirSistema, registrarHistorial } from '@/core/cartera/db/repo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { marcarRevision, recalcular } from '@/core/cartera/engine/recalculo';
import type { Oportunidad } from '../db/schema';

/**
 * El proceso de la cartera que nace de una oportunidad detectada. Lo usa la incorporación, que es
 * la única entrada a la cartera desde el 2026-12-06: ya no se decide en la bandeja.
 */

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
