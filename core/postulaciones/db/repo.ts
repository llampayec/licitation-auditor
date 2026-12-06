import type { DB } from '@/lib/db';
import { clasificarFila } from '../engine/clasificacion';
import { normalizarLugar } from '../engine/ubicacion';
import { raizNomenclatura } from '@/core/cartera/engine/lifecycle';
import { mismaEntidad } from '@/core/cartera/db/repo';
import { aplicarChecklist } from '../checklist';
import { ahoraISO, registrarHistorial } from '@/core/cartera/db/repo';
import type {
  CriterioBusqueda,
  EstadoPaso,
  Oportunidad,
  OrigenMarca,
  PasoCatalogo,
  PasoPostulacion,
  Postulacion,
  PuntoControl,
} from './schema';

/**
 * Escritura del módulo de postulaciones. Todo cambio de un paso queda en el historial de la cartera
 * (tabla `historial`, de solo agregado): `tipo` CAMBIO cuando lo mueve el sistema y EDICION cuando lo
 * marca una persona; `campo` lleva el paso afectado, por ejemplo `paso.4.fin` (decisión 35).
 */

const campoPaso = (numero: number, parte: string) => `paso.${numero}.${parte}`;

function siguienteId(db: DB, tabla: string, prefijo: string): string {
  const fila = db.prepare(`SELECT MAX(CAST(SUBSTR(id, ${prefijo.length + 2}) AS INTEGER)) AS n FROM ${tabla}`).get() as {
    n: number | null;
  };
  return `${prefijo}-${String((fila.n ?? 0) + 1).padStart(4, '0')}`;
}

// ---------------------------------------------------------------- catálogo y criterios

export function catalogoPasos(db: DB): PasoCatalogo[] {
  return db.prepare('SELECT * FROM pasos_catalogo ORDER BY numero').all() as PasoCatalogo[];
}

export function puntosDelCatalogo(paso: PasoCatalogo): string[] {
  return JSON.parse(paso.puntos_control) as string[];
}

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

export function pasosDe(db: DB, postulacionId: string): PasoPostulacion[] {
  return db
    .prepare('SELECT * FROM pasos_postulacion WHERE postulacion_id = ? ORDER BY numero')
    .all(postulacionId) as PasoPostulacion[];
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
  const inserta = db.prepare('INSERT INTO pasos_postulacion (postulacion_id, numero) VALUES (?, ?)');
  for (const p of catalogoPasos(db)) inserta.run(id, p.numero);
  return obtenerPostulacion(db, id)!;
}

export function actualizarPostulacion(db: DB, id: string, campos: Partial<Postulacion>): void {
  const claves = Object.keys(campos).filter((c) => c !== 'id' && c !== 'proceso_id');
  if (claves.length === 0) return;
  db.prepare(
    `UPDATE postulaciones SET ${claves.map((c) => `${c} = @${c}`).join(', ')}, actualizado_en = @actualizado_en WHERE id = @id`,
  ).run({ ...campos, id, actualizado_en: ahoraISO() });
}

// ---------------------------------------------------------------- pasos

export interface ContextoPaso {
  autor: string; // id de usuario o 'sistema'
  procesoId: string;
  ejecucionId?: string | null;
}

function escribirPaso(
  db: DB,
  p: PasoPostulacion,
  campos: Partial<PasoPostulacion>,
  ctx: ContextoPaso,
  parte: 'inicio' | 'fin' | 'estado' | 'responsable',
  valorAnterior: unknown,
  valorNuevo: unknown,
): void {
  const claves = Object.keys(campos);
  db.prepare(`UPDATE pasos_postulacion SET ${claves.map((c) => `${c} = @${c}`).join(', ')} WHERE id = @id`).run({
    ...campos,
    id: p.id,
  });
  registrarHistorial(db, {
    autor: ctx.autor,
    proceso_id: ctx.procesoId,
    ejecucion_id: ctx.ejecucionId ?? null,
    campo: campoPaso(p.numero, parte),
    valor_anterior: valorAnterior,
    valor_nuevo: valorNuevo,
    tipo: ctx.autor === 'sistema' ? 'CAMBIO' : 'EDICION',
  });
}

/** Inicia un paso. No hace nada si ya tiene inicio (una marca previa nunca se pisa). */
export function iniciarPaso(
  db: DB,
  postulacionId: string,
  numero: number,
  cuando: string,
  origen: OrigenMarca,
  ctx: ContextoPaso,
): boolean {
  const p = paso(db, postulacionId, numero);
  if (!p || p.inicio) return false;
  escribirPaso(db, p, { estado: 'EN_CURSO', inicio: cuando, origen_inicio: origen }, ctx, 'inicio', null, cuando);
  // Al abrirse el paso entra su checklist estándar, con la fecha del paso: no hay que escribirlo a mano cada vez.
  aplicarChecklist(db, p.id, numero, cuando, null);
  return true;
}

/** Termina un paso. Si no tenía inicio, lo abre y lo cierra en el mismo momento. */
export function terminarPaso(
  db: DB,
  postulacionId: string,
  numero: number,
  cuando: string,
  origen: OrigenMarca,
  ctx: ContextoPaso,
): boolean {
  const p = paso(db, postulacionId, numero);
  if (!p || p.fin) return false;
  const campos: Partial<PasoPostulacion> = { estado: 'TERMINADO', fin: cuando, origen_fin: origen };
  if (!p.inicio) {
    campos.inicio = cuando;
    campos.origen_inicio = origen;
  }
  escribirPaso(db, p, campos, ctx, 'fin', null, cuando);
  return true;
}

/** Marca un paso como no aplicable. Respeta los pasos que ya tienen marcas. */
export function noAplicaPaso(db: DB, postulacionId: string, numero: number, ctx: ContextoPaso): boolean {
  const p = paso(db, postulacionId, numero);
  if (!p || p.inicio || p.fin || p.estado === 'NO_APLICA') return false;
  escribirPaso(db, p, { estado: 'NO_APLICA' }, ctx, 'estado', p.estado, 'NO_APLICA');
  return true;
}

/** Devuelve un paso a PENDIENTE sin borrar su historial (al deshacer una decisión). */
export function reabrirPaso(db: DB, postulacionId: string, numero: number, ctx: ContextoPaso): boolean {
  const p = paso(db, postulacionId, numero);
  if (!p || p.estado !== 'NO_APLICA') return false;
  escribirPaso(db, p, { estado: 'PENDIENTE' }, ctx, 'estado', 'NO_APLICA', 'PENDIENTE');
  return true;
}

export class ErrorCorreccion extends Error {}

/** Corrige una fecha ya registrada. Exige motivo y conserva el valor anterior en el historial (R2.4). */
export function corregirFecha(
  db: DB,
  postulacionId: string,
  numero: number,
  parte: 'inicio' | 'fin',
  cuando: string | null,
  motivo: string,
  ctx: ContextoPaso,
): void {
  const p = paso(db, postulacionId, numero);
  if (!p) throw new ErrorCorreccion('El paso no existe');
  if (!motivo.trim()) throw new ErrorCorreccion('El cambio necesita un motivo');
  if (parte === 'fin' && cuando && p.inicio && cuando < p.inicio) {
    throw new ErrorCorreccion('El fin no puede ser anterior al inicio');
  }
  if (parte === 'inicio' && cuando && p.fin && cuando > p.fin) {
    throw new ErrorCorreccion('El inicio no puede ser posterior al fin');
  }
  const anterior = parte === 'inicio' ? p.inicio : p.fin;
  const campos: Partial<PasoPostulacion> =
    parte === 'inicio'
      ? { inicio: cuando, origen_inicio: 'CORRECCION' }
      : { fin: cuando, origen_fin: 'CORRECCION' };
  const estado: EstadoPaso =
    parte === 'fin'
      ? cuando
        ? 'TERMINADO'
        : p.inicio
          ? 'EN_CURSO'
          : 'PENDIENTE'
      : cuando
        ? p.fin
          ? 'TERMINADO'
          : 'EN_CURSO'
        : p.fin
          ? 'TERMINADO'
          : 'PENDIENTE';
  campos.estado = estado;
  db.prepare(
    `UPDATE pasos_postulacion SET ${Object.keys(campos)
      .map((c) => `${c} = @${c}`)
      .join(', ')} WHERE id = @id`,
  ).run({ ...campos, id: p.id });
  registrarHistorial(db, {
    autor: ctx.autor,
    proceso_id: ctx.procesoId,
    campo: `${campoPaso(numero, parte)}.correccion`,
    valor_anterior: anterior,
    valor_nuevo: `${cuando ?? '(sin fecha)'} · ${motivo.trim()}`,
    tipo: 'EDICION',
  });
}

export function asignarResponsable(
  db: DB,
  postulacionId: string,
  numero: number,
  nombre: string | null,
  ctx: ContextoPaso,
): void {
  const p = paso(db, postulacionId, numero);
  if (!p) return;
  const nuevo = nombre?.trim() || null;
  escribirPaso(db, p, { responsable_nombre: nuevo, responsable_id: null }, ctx, 'responsable', p.responsable_nombre, nuevo);
}

export function responsablesActivos(db: DB): string[] {
  return (db.prepare('SELECT nombre FROM responsables WHERE activo = 1 ORDER BY id').all() as { nombre: string }[]).map((r) => r.nombre);
}

// ---------------------------------------------------------------- puntos de control

export function puntosDe(db: DB, pasoId: number): PuntoControl[] {
  return db.prepare('SELECT * FROM puntos_control WHERE paso_id = ? ORDER BY orden').all(pasoId) as PuntoControl[];
}

export function marcarPunto(
  db: DB,
  postulacionId: string,
  numero: number,
  orden: number,
  cuando: string,
  ctx: ContextoPaso,
  nombre?: string,
): void {
  const p = paso(db, postulacionId, numero);
  if (!p) return;
  db.prepare('INSERT OR IGNORE INTO puntos_control (paso_id, orden, marcado_en, marcado_por) VALUES (?, ?, ?, ?)').run(
    p.id,
    orden,
    cuando,
    ctx.autor === 'sistema' ? null : ctx.autor,
  );
  registrarHistorial(db, {
    autor: ctx.autor,
    proceso_id: ctx.procesoId,
    campo: `${campoPaso(numero, 'punto')}.${orden}`,
    valor_anterior: null,
    valor_nuevo: nombre ?? String(orden),
    tipo: 'EDICION',
  });
}

export function desmarcarPunto(db: DB, postulacionId: string, numero: number, orden: number, ctx: ContextoPaso): void {
  const p = paso(db, postulacionId, numero);
  if (!p) return;
  const info = db.prepare('DELETE FROM puntos_control WHERE paso_id = ? AND orden = ?').run(p.id, orden);
  if (info.changes === 0) return;
  registrarHistorial(db, {
    autor: ctx.autor,
    proceso_id: ctx.procesoId,
    campo: `${campoPaso(numero, 'punto')}.${orden}`,
    valor_anterior: 'marcado',
    valor_nuevo: null,
    tipo: 'EDICION',
  });
}

/** Actividades que el equipo agrega a mano dentro de un paso. */
export function agregarActividad(
  db: DB,
  postulacionId: string,
  numero: number,
  nombre: string,
  fechaLimite: string,
  cuando: string,
  ctx: ContextoPaso,
): void {
  const p = paso(db, postulacionId, numero);
  const limpio = nombre.trim();
  if (!p || !limpio) return;
  // La fecha límite es obligatoria: sin ella no se registra la actividad.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaLimite)) throw new Error('La actividad necesita una fecha límite');
  db.prepare('INSERT INTO actividades (paso_id, nombre, fecha_limite, creada_en, creada_por) VALUES (?, ?, ?, ?, ?)').run(
    p.id,
    limpio,
    fechaLimite,
    cuando,
    ctx.autor === 'sistema' ? null : ctx.autor,
  );
  registrarHistorial(db, {
    autor: ctx.autor,
    proceso_id: ctx.procesoId,
    campo: `${campoPaso(numero, 'actividad')}`,
    valor_anterior: null,
    valor_nuevo: `${limpio} (límite ${fechaLimite.split('-').reverse().join('/')})`,
    tipo: 'EDICION',
  });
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

/** Cambia la fecha límite de una actividad; sigue siendo obligatoria. */
export function cambiarFechaLimite(db: DB, id: number, fechaLimite: string, ctx: ContextoPaso): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaLimite)) throw new Error('La actividad necesita una fecha límite');
  const a = db
    .prepare('SELECT a.nombre, a.fecha_limite, pp.numero FROM actividades a JOIN pasos_postulacion pp ON pp.id = a.paso_id WHERE a.id = ?')
    .get(id) as { nombre: string; fecha_limite: string | null; numero: number } | undefined;
  if (!a || a.fecha_limite === fechaLimite) return;
  db.prepare('UPDATE actividades SET fecha_limite = ? WHERE id = ?').run(fechaLimite, id);
  registrarHistorial(db, {
    autor: ctx.autor,
    proceso_id: ctx.procesoId,
    campo: campoPaso(a.numero, 'actividad'),
    valor_anterior: a.fecha_limite,
    valor_nuevo: `${a.nombre}: nuevo límite ${fechaLimite.split('-').reverse().join('/')}`,
    tipo: 'EDICION',
  });
}
