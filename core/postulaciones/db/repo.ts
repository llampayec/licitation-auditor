import type { DB } from '@/lib/db';
import { clasificarFila } from '../engine/clasificacion';
import { normalizarLugar } from '../engine/ubicacion';
import { raizNomenclatura } from '@/core/cartera/engine/lifecycle';
import { mismaEntidad } from '@/core/cartera/db/repo';
import { ahoraISO, registrarHistorial } from '@/core/cartera/db/repo';
import { PASOS_CHECKLIST, type CriterioBusqueda, type Oportunidad, type PasoCatalogo, type PasoPostulacion, type Postulacion } from './schema';

/** Escritura del módulo de postulaciones: oportunidades detectadas, la propuesta y su lista de tareas. */

function siguienteId(db: DB, tabla: string, prefijo: string): string {
  const fila = db.prepare(`SELECT MAX(CAST(SUBSTR(id, ${prefijo.length + 2}) AS INTEGER)) AS n FROM ${tabla}`).get() as {
    n: number | null;
  };
  return `${prefijo}-${String((fila.n ?? 0) + 1).padStart(4, '0')}`;
}

// ---------------------------------------------------------------- catálogo y criterios

export function criteriosActivos(db: DB): CriterioBusqueda[] {
  return db.prepare('SELECT * FROM criterios_busqueda WHERE activo = 1 ORDER BY id').all() as CriterioBusqueda[];
}

export function criterios(db: DB): CriterioBusqueda[] {
  return db.prepare('SELECT * FROM criterios_busqueda ORDER BY id').all() as CriterioBusqueda[];
}

// ---------------------------------------------------------------- oportunidades

export interface NuevaOportunidad {
  ocid: string;
  nomenclatura?: string | null;
  entidad?: string | null;
  objeto?: string | null;
  tipo?: string | null;
  categoria?: string | null;
  region?: string | null;
  valor_referencial?: number | null;
  moneda?: string | null;
  publicada_en?: string | null;
  presentacion?: string | null;
  criterio_id?: number | null;
  linea_sugerida?: string | null;
  /** SEACE (por defecto) u OXI. */
  fuente?: string;
  url?: string | null;
}

/** Las columnas de la clasificación para una fila, listas para un INSERT o un UPDATE. */
function columnasDeClasificacion(f: Parameters<typeof clasificarFila>[0], hoy: string) {
  const c = clasificarFila(f, hoy);
  return { tramo: c.tramo, rol: c.rol, sector: c.sector, vigencia: c.vigencia };
}

/**
 * Guarda una convocatoria encontrada por la búsqueda. Devuelve null si el ocid ya estaba.
 *
 * La clasificación —tramo, rol, sector, vigencia— se calcula acá y no en quien llama, porque éste
 * es el único sitio por donde entra una oportunidad —SEACE, OxI, portales web, alta manual— y así
 * ninguna vía puede olvidarla.
 */
export function crearOportunidad(
  db: DB,
  o: NuevaOportunidad,
  detectadaEn: string,
  ejecucionId?: string | null,
): Oportunidad | null {
  if (db.prepare('SELECT 1 FROM oportunidades WHERE ocid = ?').get(o.ocid)) return null;
  const id = siguienteId(db, 'oportunidades', 'OPO');
  db.prepare(
    `INSERT INTO oportunidades
      (id, ocid, nomenclatura, entidad, objeto, tipo, categoria, region, valor_referencial, moneda,
       publicada_en, detectada_en, presentacion, criterio_id, linea_sugerida, ejecucion_id, fuente, url,
       tramo, rol, sector, vigencia)
     VALUES (@id, @ocid, @nomenclatura, @entidad, @objeto, @tipo, @categoria, @region, @valor_referencial, @moneda,
       @publicada_en, @detectada_en, @presentacion, @criterio_id, @linea_sugerida, @ejecucion_id, @fuente, @url,
       @tramo, @rol, @sector, @vigencia)`,
  ).run({
    id,
    ocid: o.ocid,
    nomenclatura: o.nomenclatura ?? null,
    entidad: o.entidad ?? null,
    objeto: o.objeto ?? null,
    tipo: o.tipo ?? null,
    categoria: o.categoria ?? null,
    region: normalizarLugar(o.region),
    ...columnasDeClasificacion(
      {
        region: normalizarLugar(o.region), entidad: o.entidad ?? null, objeto: o.objeto ?? null, categoria: o.categoria ?? null,
        valor_referencial: o.valor_referencial ?? null, publicada_en: o.publicada_en ?? null, presentacion: o.presentacion ?? null,
      },
      detectadaEn.slice(0, 10),
    ),
    valor_referencial: o.valor_referencial ?? null,
    moneda: o.moneda ?? null,
    publicada_en: o.publicada_en ?? null,
    detectada_en: detectadaEn,
    presentacion: o.presentacion ?? null,
    criterio_id: o.criterio_id ?? null,
    linea_sugerida: o.linea_sugerida ?? null,
    ejecucion_id: ejecucionId ?? null,
    fuente: o.fuente ?? 'SEACE',
    url: o.url ?? null,
  });
  return obtenerOportunidad(db, id)!;
}

export function obtenerOportunidad(db: DB, id: string): Oportunidad | undefined {
  return db.prepare('SELECT * FROM oportunidades WHERE id = ?').get(id) as Oportunidad | undefined;
}

export function oportunidadPorOcid(db: DB, ocid: string): Oportunidad | undefined {
  return db.prepare('SELECT * FROM oportunidades WHERE ocid = ?').get(ocid) as Oportunidad | undefined;
}

/**
 * La oportunidad de esa entidad que lleva esa nomenclatura, si ya está guardada.
 *
 * Hace falta porque el OECE publica la misma convocatoria bajo dos ocid distintos, y cruzar sólo
 * por ocid las dejaba entrar dos veces.
 *
 * La entidad es parte de la clave y no un adorno: **la nomenclatura no es única en el país**. El
 * 5/12/2026, `CP-ABR-1-2026-MDA/CS-1` pertenecía a cinco municipalidades distintas —Acochaca en
 * Áncash, Andabamba en Cajamarca, Ajoyani en Puno y Apata en Junín—, porque «MDA» es cualquier
 * Municipalidad Distrital de A-algo y cada entidad numera sus procesos desde el uno. De 102
 * nomenclaturas repetidas, 49 eran de entidades diferentes: cruzar sólo por nomenclatura habría
 * descartado convocatorias legítimas en silencio.
 */
export function oportunidadPorNomenclatura(db: DB, nomenclatura: string, entidad: string | null): Oportunidad | undefined {
  return db
    .prepare('SELECT * FROM oportunidades WHERE nomenclatura = ? AND entidad IS ?')
    .get(nomenclatura, entidad) as Oportunidad | undefined;
}

/**
 * La oportunidad de esa entidad cuya nomenclatura comparte raíz, sin importar el número de llamada.
 *
 * Es la identidad del proceso según la describe Mónica: la entidad manda, y el último número dice
 * qué convocatoria de esa entidad es. `CP-X-1` y `CP-X-2` son el mismo proceso llamado dos veces.
 */
export function oportunidadPorRaiz(db: DB, raiz: string, entidad: string | null): Oportunidad | undefined {
  const candidatos = db
    .prepare('SELECT * FROM oportunidades WHERE nomenclatura IS NOT NULL')
    .all() as Oportunidad[];
  return candidatos.find(
    (o) => raizNomenclatura(String(o.nomenclatura)) === raiz && mismaEntidad(o.entidad, entidad),
  );
}

/**
 * Consolida una convocatoria nueva sobre la oportunidad que ya existe del mismo proceso.
 *
 * La fila es una por proceso, como la lleva GBO: su cartera no tiene ni un proceso con dos
 * convocatorias. Se adopta la llamada nueva y se conserva lo que ella no trae —el monto, sobre
 * todo, que la reconvocatoria suele publicar en cero— porque perder un dato que ya se sabía sería
 * un retroceso. El tramo se recalcula, y la consolidación queda en el historial para que al abrir
 * el proceso se vea que hubo dos llamadas.
 */
export function consolidarReconvocatoria(
  db: DB,
  previa: Oportunidad,
  nueva: { ocid: string; nomenclatura: string | null; objeto?: string | null; valor_referencial?: number | null; publicada_en?: string | null; presentacion?: string | null; region?: string | null },
  autor = 'sistema',
): Oportunidad {
  const valor = nueva.valor_referencial && nueva.valor_referencial > 0 ? nueva.valor_referencial : previa.valor_referencial;
  const region = nueva.region ?? previa.region;
  db.prepare(
    `UPDATE oportunidades SET ocid = @ocid, nomenclatura = @nomenclatura, objeto = COALESCE(@objeto, objeto),
       valor_referencial = @valor, publicada_en = COALESCE(@publicada_en, publicada_en),
       presentacion = @presentacion, presentacion_hora = NULL, ficha_leida_en = NULL,
       consultas_fin = NULL, absolucion = NULL, integracion = NULL, region = @region,
       tramo = @tramo, rol = @rol, sector = @sector, vigencia = @vigencia,
       senal_cierre = NULL, senal_cierre_en = NULL, registro_revisado_en = NULL
     WHERE id = @id`,
  ).run({
    id: previa.id,
    ocid: nueva.ocid,
    nomenclatura: nueva.nomenclatura,
    objeto: nueva.objeto ?? null,
    valor,
    publicada_en: nueva.publicada_en ?? null,
    presentacion: nueva.presentacion ?? null,
    region,
    // El cronograma era de la llamada anterior y no dice nada de ésta: la señal de cierre (casi
    // siempre un desierto), la presentación y las fechas leídas se borran para que la llamada
    // nueva nazca vigente y se lea de nuevo. Heredar la presentación vencida la daba por cerrada.
    ...columnasDeClasificacion(
      {
        region, entidad: previa.entidad, objeto: nueva.objeto ?? previa.objeto, categoria: previa.categoria,
        valor_referencial: valor, publicada_en: nueva.publicada_en ?? previa.publicada_en,
        presentacion: nueva.presentacion ?? null, senal_cierre: null,
      },
      ahoraISO().slice(0, 10),
    ),
  });
  registrarHistorial(db, {
    autor,
    proceso_id: previa.proceso_id,
    campo: `oportunidad.${previa.id}.convocatoria`,
    valor_anterior: previa.nomenclatura,
    valor_nuevo: nueva.nomenclatura,
    tipo: 'RECONVOCATORIA',
  });
  return db.prepare('SELECT * FROM oportunidades WHERE id = ?').get(previa.id) as Oportunidad;
}

// ---------------------------------------------------------------- postulaciones

export function postulacionDe(db: DB, procesoId: string): Postulacion | undefined {
  return db.prepare('SELECT * FROM postulaciones WHERE proceso_id = ?').get(procesoId) as Postulacion | undefined;
}

export function obtenerPostulacion(db: DB, id: string): Postulacion | undefined {
  return db.prepare('SELECT * FROM postulaciones WHERE id = ?').get(id) as Postulacion | undefined;
}

export function paso(db: DB, postulacionId: string, numero: number): PasoPostulacion | undefined {
  return db
    .prepare('SELECT * FROM pasos_postulacion WHERE postulacion_id = ? AND numero = ?')
    .get(postulacionId, numero) as PasoPostulacion | undefined;
}

/** Crea la postulación de un proceso con sus 12 pasos en PENDIENTE. */
export function crearPostulacion(
  db: DB,
  procesoId: string,
  datos: { oportunidad_id?: string | null; cliente_postor?: string | null; reconstruida?: boolean } = {},
): Postulacion {
  const existente = postulacionDe(db, procesoId);
  if (existente) return existente;
  const id = siguienteId(db, 'postulaciones', 'POS');
  const ahora = ahoraISO();
  db.prepare(
    `INSERT INTO postulaciones (id, proceso_id, oportunidad_id, cliente_postor, reconstruida, creado_en, actualizado_en)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, procesoId, datos.oportunidad_id ?? null, datos.cliente_postor ?? null, datos.reconstruida ? 1 : 0, ahora, ahora);
  // Sólo los pasos donde cuelga la lista de tareas: los otros nueve eran un riel que nadie movía.
  const inserta = db.prepare('INSERT INTO pasos_postulacion (postulacion_id, numero) VALUES (?, ?)');
  for (const n of PASOS_CHECKLIST) inserta.run(id, n);
  return obtenerPostulacion(db, id)!;
}

export function actualizarPostulacion(db: DB, id: string, campos: Partial<Postulacion>): void {
  const claves = Object.keys(campos).filter((c) => c !== 'id' && c !== 'proceso_id');
  if (claves.length === 0) return;
  db.prepare(
    `UPDATE postulaciones SET ${claves.map((c) => `${c} = @${c}`).join(', ')}, actualizado_en = @actualizado_en WHERE id = @id`,
  ).run({ ...campos, id, actualizado_en: ahoraISO() });
}

// ---------------------------------------------------------------- lista de tareas

export interface ContextoPaso {
  autor: string; // id de usuario o 'sistema'
  procesoId: string;
  ejecucionId?: string | null;
}

export function alternarActividad(db: DB, id: number, hecha: boolean, cuando: string, ctx: ContextoPaso): void {
  db.prepare('UPDATE actividades SET hecha_en = ?, hecha_por = ? WHERE id = ?').run(
    hecha ? cuando : null,
    hecha && ctx.autor !== 'sistema' ? ctx.autor : null,
    id,
  );
}

export function quitarActividad(db: DB, id: number): void {
  db.prepare('DELETE FROM actividades WHERE id = ?').run(id);
}
