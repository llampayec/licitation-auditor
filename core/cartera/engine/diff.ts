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
 * Campos de texto que la fuente solo rellena cuando están vacíos.
 *
 * `objeto` y `tipo` los cura el equipo: el objeto en castellano legible y el tipo como la categoría
 * de negocio de GBO. Lo que publica el portal es otra cosa —texto con la codificación rota y el
 * nombre del procedimiento— y pisarlo degrada el dato en lugar de mejorarlo.
 */
const SOLO_RELLENA: ReadonlySet<string> = new Set(['objeto', 'tipo']);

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

      // Un monto en cero no es un monto: es el portal sin el dato. Nunca borra uno que ya existe.
      // El 02/12/2026 esto puso en cero dos valores referenciales de millones de soles.
      if (campo === 'valor_referencial' && Number(valor) === 0 && anterior !== null && anterior !== undefined) continue;

      // Un monto que ya está lo puso el Excel, una persona o una lectura anterior, y los datos
      // abiertos no lo pisan: avisan. El 02/12/2026 cuatro montos del Excel fueron reemplazados;
      // dos venían de convocatorias anuladas que repetían la nomenclatura de la vigente. Una
      // diferencia de céntimos es el mismo monto redondeado y no merece aviso.
      if (campo === 'valor_referencial' && anterior !== null && anterior !== undefined && Number(anterior) !== 0) {
        if (Math.abs(Number(valor) - Number(anterior)) >= 1) {
          r.avisos.push(`MONTO: la plataforma dice ${anterior} y los datos abiertos ${valor}`);
        }
        continue;
      }

      // Texto que el equipo ya escribió: la fuente lo rellena si falta, y si difiere avisa en vez de
      // pisarlo. El objeto del portal llega con la codificación rota («¿» donde van las comillas) y
      // su «tipo» es el tipo de procedimiento, no la categoría con la que GBO clasifica su cartera.
      //
      // Y no avisa: estos dos campos difieren de la fuente por construcción, no por un error que
      // alguien deba resolver. Avisar generaba 143 avisos diarios sobre casi todos los procesos y
      // enterraba los 60 que sí importan. Una cola que nadie abre no protege nada.
      if (SOLO_RELLENA.has(campo) && anterior !== null && anterior !== undefined && String(anterior).trim() !== '') continue;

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

      // Los datos abiertos confirman lo que ya ocurrió; nunca pisan una fecha de otra procedencia.
      //
      // La ficha sí manda sobre una fecha migrada del Excel o escrita a mano, porque la trajo una
      // persona que miró la fuente autoritativa. Los datos abiertos no: van detrás del cronograma
      // vivo, llegan con hasta 36 horas de retraso y no publican la presentación de ofertas. Cuando
      // contradicen algo que puso una persona, lo que corresponde es avisar y dejar que ella decida.
      //
      // Caso real: la primera corrida diaria (02/12/2026) reemplazó 53 fechas del equipo sin
      // preguntar, 22 de ellas con saltos de más de treinta días y una de más de un año. El dato
      // viejo no era necesariamente el equivocado, y el sistema no tenía cómo saberlo.
      if (datos.fuente === 'SEACE' && previo.fuente !== 'SEACE') {
        if (cambia) {
          const quien = previo.fuente === 'FICHA_SEACE' ? 'la ficha' : 'el registro del equipo';
          r.avisos.push(`${nuevo.tipo}: ${quien} dice ${etiqueta(previo)} y los datos abiertos ${etiqueta(nuevo)}`);
          if (!AUTOMATICAS.has(previo.fuente)) r.diferencias++;
        }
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
