import type { DB } from '@/lib/db';
import { CAMPOS_SEACE, type CampoSeace, type FuenteHito, type Hito } from '../db/schema';
import { ahoraISO, escribirSistema, hitosDe, obtenerProceso, registrarHistorial } from '../db/repo';
import type { TipoHito } from './deadlines';

/** Hito tal como lo entrega una fuente automática. */
export interface HitoFuente {
  tipo: TipoHito;
  fecha: string | null;
  hora?: string | null;
  valor_texto?: string | null;
}

/**
 * Datos de una fuente para un proceso.
 * - SEACE: datos abiertos del OECE (hechos ocurridos: convocatoria, integración, buena pro…).
 * - FICHA_SEACE: cronograma de la ficha, entregado por la extensión tras la búsqueda de una persona.
 */
export interface DatosFuente {
  fuente: Extract<FuenteHito, 'SEACE' | 'FICHA_SEACE'>;
  campos: Partial<Record<CampoSeace, string | number | null>>;
  hitos: HitoFuente[];
}

export interface Contexto {
  autor: string; // 'sistema' o id del usuario que abrió la ficha
  ejecucion_id?: string | null;
  hoy: string;
}

export interface ResultadoDiff {
  cambios: number;
  diferencias: number;
  cronograma_cambio: boolean;
  /** Avisos para marcar el proceso como pendiente de revisión en el SEACE. */
  avisos: string[];
  /** Qué pasó con cada fecha de la fuente: nueva en la plataforma, cambiada, distinta de lo escrito a mano o igual. */
  detalle: DetalleFecha[];
}

export interface DetalleFecha {
  tipo: TipoHito;
  clase: 'NUEVA' | 'CAMBIO' | 'DIFERENCIA' | 'IGUAL';
  antes: string | null;
  despues: string | null;
}

const distinto = (a: unknown, b: unknown) => (a ?? null) !== (b ?? null) && String(a ?? '') !== String(b ?? '');
const etiqueta = (h: { fecha: string | null; hora?: string | null; valor_texto?: string | null }) =>
  [h.fecha, h.hora, h.valor_texto].filter(Boolean).join(' ') || null;

/** Fuentes que el sistema considera automáticas (las escribe el proceso diario o la ficha). */
const AUTOMATICAS: ReadonlySet<FuenteHito> = new Set(['SEACE', 'FICHA_SEACE']);

/**
 * Compara los datos de la fuente con la base y aplica las diferencias, todo en una transacción.
 * Solo toca campos de la fuente y hitos; nunca campos del equipo. Idempotente: con los mismos
 * datos, una segunda llamada no produce cambios ni historial nuevo.
 */
export function aplicarFuente(db: DB, procesoId: string, datos: DatosFuente, ctx: Contexto): ResultadoDiff {
  return db.transaction((): ResultadoDiff => {
    const proceso = obtenerProceso(db, procesoId);
    if (!proceso) throw new Error(`No existe el proceso ${procesoId}`);
    const r: ResultadoDiff = { cambios: 0, diferencias: 0, cronograma_cambio: false, avisos: [], detalle: [] };
    const ahora = ahoraISO();

    // 1. Campos de la fuente
    const actualizar: Record<string, unknown> = {};
    for (const [campo, valor] of Object.entries(datos.campos)) {
      if (!(CAMPOS_SEACE as readonly string[]).includes(campo)) continue;
      if (valor === undefined || valor === null) continue; // un dato ausente en la fuente no borra el confirmado
      const anterior = proceso[campo as CampoSeace];
      if (distinto(anterior, valor)) {
        actualizar[campo] = valor;
        registrarHistorial(db, { ejecucion_id: ctx.ejecucion_id, autor: ctx.autor, proceso_id: procesoId, campo, valor_anterior: anterior, valor_nuevo: valor, tipo: 'CAMBIO' });
        r.cambios++;
      }
    }
    escribirSistema(db, procesoId, { ...actualizar, ultima_verificacion: ahora, verificado: 'SI' });

    // 2. Hitos
    const existentes = new Map<TipoHito, Hito>(hitosDe(db, procesoId).map((h) => [h.tipo, h]));
    for (const nuevo of datos.hitos) {
      if (!nuevo.fecha && !nuevo.valor_texto) continue;
      const previo = existentes.get(nuevo.tipo);
      const campo = `hito.${nuevo.tipo}`;

      if (!previo) {
        db.prepare(
          `INSERT INTO hitos (proceso_id, tipo, fecha, hora, valor_texto, fuente, estado_dato, confirmado_en, autor)
           VALUES (?, ?, ?, ?, ?, ?, 'CONFIRMADO', ?, ?)`,
        ).run(procesoId, nuevo.tipo, nuevo.fecha, nuevo.hora ?? null, nuevo.valor_texto ?? null, datos.fuente, ahora, ctx.autor);
        registrarHistorial(db, { ejecucion_id: ctx.ejecucion_id, autor: ctx.autor, proceso_id: procesoId, campo, valor_nuevo: etiqueta(nuevo), tipo: 'CAMBIO' });
        r.cambios++;
        r.detalle.push({ tipo: nuevo.tipo, clase: 'NUEVA', antes: null, despues: etiqueta(nuevo) });
        continue;
      }

      const cambia = distinto(previo.fecha, nuevo.fecha) || distinto(previo.hora, nuevo.hora ?? previo.hora) || distinto(previo.valor_texto, nuevo.valor_texto ?? previo.valor_texto);

      // La ficha manda sobre el cronograma; los datos abiertos solo confirman lo ocurrido.
      // Si los datos abiertos contradicen una fecha tomada de la ficha, se avisa y no se sobrescribe.
      if (previo.fuente === 'FICHA_SEACE' && datos.fuente === 'SEACE') {
        if (cambia) r.avisos.push(`${nuevo.tipo}: la ficha dice ${etiqueta(previo)} y los datos abiertos ${etiqueta(nuevo)}`);
        continue;
      }

      if (!cambia) {
        r.detalle.push({ tipo: nuevo.tipo, clase: 'IGUAL', antes: etiqueta(previo), despues: etiqueta(nuevo) });
        if (previo.fuente !== datos.fuente && !AUTOMATICAS.has(previo.fuente)) {
          // Hito manual o migrado que la fuente confirma con el mismo valor.
          db.prepare(`UPDATE hitos SET fuente = ?, estado_dato = 'CONFIRMADO', confirmado_en = ? WHERE id = ?`).run(datos.fuente, ahora, previo.id);
        } else {
          db.prepare(`UPDATE hitos SET confirmado_en = ?, estado_dato = 'CONFIRMADO' WHERE id = ?`).run(ahora, previo.id);
        }
        continue;
      }

      const eraManual = !AUTOMATICAS.has(previo.fuente);
      db.prepare(
        `UPDATE hitos SET fecha = ?, hora = ?, valor_texto = ?, fuente = ?, estado_dato = 'CONFIRMADO', confirmado_en = ?, autor = ? WHERE id = ?`,
      ).run(nuevo.fecha, nuevo.hora ?? null, nuevo.valor_texto ?? null, datos.fuente, ahora, ctx.autor, previo.id);
      registrarHistorial(db, {
        ejecucion_id: ctx.ejecucion_id,
        autor: ctx.autor,
        proceso_id: procesoId,
        campo,
        valor_anterior: etiqueta(previo),
        valor_nuevo: etiqueta(nuevo),
        tipo: eraManual ? 'DIFERENCIA' : 'CAMBIO',
      });
      if (eraManual) r.diferencias++;
      else r.cambios++;
      r.detalle.push({ tipo: nuevo.tipo, clase: eraManual ? 'DIFERENCIA' : 'CAMBIO', antes: etiqueta(previo), despues: etiqueta(nuevo) });
      if (distinto(previo.fecha, nuevo.fecha) && nuevo.tipo !== 'CONVOCATORIA') r.cronograma_cambio = true;
    }

    if (r.cronograma_cambio) escribirSistema(db, procesoId, { cambio_cronograma_en: ctx.hoy });
    return r;
  })();
}
