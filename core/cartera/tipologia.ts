import type { DB } from '@/lib/db';
import { registrarHistorial } from '@/core/cartera/db/repo';
import { rolDe, sectorDe } from '@/core/postulaciones/engine/clasificacion';
import { normalizar } from '@/core/postulaciones/engine/busqueda';
import { NOMBRE_CANAL, NOMBRE_SECTOR, NOMBRE_TIPO } from '@/core/cartera/clasificacion';

/**
 * Tipo de trabajo, sector y canal de cada proceso de la cartera, como los reparte GBO (Willy,
 * 2026-12-07; el porqué está en db/migrations/051_canal.sql).
 *
 * Cada pregunta se contesta con la fuente que más sabe, en este orden:
 *   1. la hoja del Excel de Mónica (`linea`), que es una decisión de una persona;
 *   2. la columna CLASE del Excel, guardada en `tipo`;
 *   3. la clasificación del radar, guardada en la oportunidad enlazada;
 *   4. el objeto, con las mismas reglas del radar.
 * Lo que escribió Mónica en el Excel (la hoja y la CLASE) corrige lo que puso una regla; lo demás
 * sólo llena lo vacío. Ninguna regla pisa lo que una persona eligió en la plataforma: el alta manual
 * deja su elección en el historial y la pasada la respeta, aunque haya elegido «Ninguno de estos».
 * El Excel sí, al importarlo, porque también es de una persona y es lo más reciente: avisa. Lo que
 * ninguna fuente dice queda vacío, y la cartera lo muestra como «Sin sector», «Sin tipo de
 * trabajo» o «Canal por confirmar».
 */

type Familia = 'CONSULTORIA' | 'OBRA' | 'SERVICIO';
type Canal = 'NACIONAL' | 'OXI' | 'INTERNACIONAL';

/** El sector de la cartera que corresponde al nombre largo del radar (los del prompt). */
export const SECTOR_DEL_RADAR: Record<string, string> = {
  'CARRETERAS Y TRANSPORTE': 'CARRETERA',
  'COLEGIOS Y EDUCACION': 'COLEGIOS',
  'HOSPITALES Y SALUD': 'HOSPITALES',
  'AGUA, SANEAMIENTO Y RIEGO': 'SANEAMIENTO',
  'ENERGIA Y OTRAS INFRAESTRUCTURAS': 'ENERGIA',
  // El radar los separa; el prompt los pone en «Energía y otras infraestructuras».
  'SERVICIOS DE SUELOS Y AFINES': 'ENERGIA',
};

/**
 * Las hojas del Excel (`LINEA_POR_HOJA` en importar_excel.ts). En la hoja de OXI todo es
 * supervisión («PROCESOS OXI PERÚ - SUPERVISIÓN DE OBRAS»); la de internacionales mezcla
 * supervisiones y obras de varios sectores, así que sólo dice el canal.
 */
const HOJAS: Record<string, { familia?: Familia; sector?: string; canal: Canal }> = {
  carreteras: { familia: 'CONSULTORIA', sector: 'CARRETERA', canal: 'NACIONAL' },
  colegios: { familia: 'CONSULTORIA', sector: 'COLEGIOS', canal: 'NACIONAL' },
  hospitales: { familia: 'CONSULTORIA', sector: 'HOSPITALES', canal: 'NACIONAL' },
  'agua y saneamiento': { familia: 'CONSULTORIA', sector: 'SANEAMIENTO', canal: 'NACIONAL' },
  'obras de carreteras': { familia: 'OBRA', sector: 'CARRETERA', canal: 'NACIONAL' },
  'obras de educación': { familia: 'OBRA', sector: 'COLEGIOS', canal: 'NACIONAL' },
  'obras de hospitales': { familia: 'OBRA', sector: 'HOSPITALES', canal: 'NACIONAL' },
  'servicios de suelos y afines': { familia: 'SERVICIO', sector: 'ENERGIA', canal: 'NACIONAL' },
  'obras por impuestos': { familia: 'CONSULTORIA', canal: 'OXI' },
  internacionales: { canal: 'INTERNACIONAL' },
};

/** Lo que dice la hoja del Excel. Las líneas que escribió el radar, en mayúsculas, no son hojas. */
export function deLaHoja(linea: string | null | undefined): { familia?: Familia; sector?: string; canal?: Canal } {
  if (!linea || linea === linea.toUpperCase()) return {};
  return HOJAS[linea.trim().toLowerCase()] ?? {};
}

/** La columna CLASE del Excel, tal como la escribe Mónica (sin tildes, para no depender de ellas). */
const CLASE: Record<string, Familia> = { 'CONSULTORIA DE OBRA': 'CONSULTORIA', OBRA: 'OBRA', SERVICIO: 'SERVICIO' };
const deLaClase = (tipo: string | null | undefined): Familia | undefined => CLASE[normalizar(tipo).replace(/\s+/g, ' ').trim()];

/** Si un `tipo` guardado es una CLASE del Excel y no un tipo de procedimiento del SEACE. */
export const esClase = (tipo: string | null | undefined): boolean => deLaClase(tipo) !== undefined;

/**
 * El canal según de dónde vino la detección. Un proceso sin detección viene del Excel o del alta
 * manual, que son licitaciones del Perú salvo que la hoja o la persona digan otra cosa. Una fuente
 * que no se conoce no se supone nacional: queda por confirmar.
 */
const CANAL_DE_FUENTE: Record<string, Canal> = { SEACE: 'NACIONAL', OXI: 'OXI', MULTILATERAL: 'INTERNACIONAL' };
const canalDeFuente = (fuente: string | null | undefined): Canal | null => (fuente ? (CANAL_DE_FUENTE[fuente] ?? null) : 'NACIONAL');

/**
 * Los estudios de suelos y geotecnia van como servicio, igual que la hoja «Servicios de suelos y
 * afines». No cuando el objeto es una supervisión: el radar le da el mismo rol de consultoría, y su
 * sector de suelos también se activa con «perforación» (supervisar la perforación de pozos es
 * consultoría de obra). Una obra ya llega con rol de ejecución.
 */
const SUELOS_DEL_RADAR = 'SERVICIOS DE SUELOS Y AFINES';

/** El rol del radar en la cartera: GBO supervisa (consultoría) o se trata de la obra misma. */
const DEL_ROL: Record<string, Familia> = { CONSULTORIA: 'CONSULTORIA', EJECUCION: 'OBRA' };

/**
 * Lo que dice el objeto. En Obras por Impuestos se convoca por separado a la entidad privada
 * supervisora, que es lo de GBO, y a la empresa privada que financia y ejecuta.
 */
export function familiaDelObjeto(objeto: string | null, canal: string | null): Familia | null {
  const rol = DEL_ROL[rolDe(objeto, null)];
  if (rol) return rol;
  if (canal !== 'OXI') return null;
  const d = normalizar(objeto);
  if (/SUPERVISOR|\bEPS\b/.test(d)) return 'CONSULTORIA';
  if (/EMPRESA PRIVADA/.test(d)) return 'OBRA';
  return null;
}

interface Fila {
  id: string;
  linea: string | null;
  tipo: string | null;
  objeto: string | null;
  entidad: string | null;
  familia: string | null;
  sector: string | null;
  canal: string | null;
  rol: string | null;
  sector_radar: string | null;
  fuente: string | null;
}

/** Tipo, sector y canal que corresponden a una fila, sin mirar lo que ya tiene. */
export function clasificacionDe(f: Omit<Fila, 'id' | 'familia' | 'sector' | 'canal'> & { canal?: string | null }): { familia: Familia | null; sector: string | null; canal: Canal | null } {
  const hoja = deLaHoja(f.linea);
  const canal = (f.canal as Canal | null | undefined) ?? hoja.canal ?? canalDeFuente(f.fuente);
  const suelos = f.sector_radar === SUELOS_DEL_RADAR && f.rol === 'CONSULTORIA' && !/SUPERVISI/.test(normalizar(f.objeto)) ? ('SERVICIO' as const) : undefined;
  const familia =
    hoja.familia ?? deLaClase(f.tipo) ?? suelos ?? (f.rol ? DEL_ROL[f.rol] : undefined) ?? familiaDelObjeto(f.objeto, canal);
  const sector =
    hoja.sector ?? (f.sector_radar ? SECTOR_DEL_RADAR[f.sector_radar] : undefined) ?? SECTOR_DEL_RADAR[sectorDe(f.objeto, f.entidad) ?? ''] ?? null;
  return { familia: familia ?? null, sector, canal };
}

/** Lo que dice el Excel de Mónica, y nada más: la hoja y la CLASE. */
export function delExcel(linea: string | null | undefined, tipo: string | null | undefined): { familia?: Familia; sector?: string; canal?: Canal } {
  const hoja = deLaHoja(linea);
  const familia = hoja.familia ?? deLaClase(tipo);
  return { ...hoja, ...(familia ? { familia } : {}) };
}

const CAMPOS = ['familia', 'sector', 'canal'] as const;

/**
 * Los campos que una persona eligió en la plataforma, que ninguna regla vuelve a tocar. Se leen del
 * historial: el sistema firma como 'sistema'; el alta manual, con el usuario.
 */
function elegidosPorPersona(db: DB): Set<string> {
  const filas = db
    .prepare(`SELECT DISTINCT proceso_id, campo FROM historial WHERE campo IN ('familia', 'sector', 'canal') AND autor <> 'sistema' AND proceso_id IS NOT NULL`)
    .all() as { proceso_id: string; campo: string }[];
  return new Set(filas.map((f) => `${f.proceso_id}|${f.campo}`));
}

/**
 * Los valores de antes de la 051, si un servidor sin reconstruir todavía los escribe: la misma regla
 * de la migración, ahora con su rastro en el historial (la 051 los cambió sin dejarlo).
 */
function normalizarAnteriores(db: DB): void {
  const viejos = db
    .prepare(`SELECT id, familia, sector, canal FROM procesos WHERE familia = 'OXI' OR sector IN ('INTERNACIONAL', 'SUELOS')`)
    .all() as { id: string; familia: string | null; sector: string | null; canal: string | null }[];
  for (const v of viejos) {
    const nuevo = {
      familia: v.familia === 'OXI' ? null : v.familia,
      sector: v.sector === 'INTERNACIONAL' ? null : v.sector === 'SUELOS' ? 'ENERGIA' : v.sector,
      canal: v.canal ?? (v.familia === 'OXI' ? 'OXI' : v.sector === 'INTERNACIONAL' ? 'INTERNACIONAL' : null),
    };
    db.prepare('UPDATE procesos SET familia = ?, sector = ?, canal = ? WHERE id = ?').run(nuevo.familia, nuevo.sector, nuevo.canal, v.id);
    for (const campo of CAMPOS)
      if (nuevo[campo] !== v[campo])
        registrarHistorial(db, { autor: 'sistema', proceso_id: v.id, campo, valor_anterior: v[campo], valor_nuevo: nuevo[campo], tipo: 'CAMBIO' });
  }
}

/**
 * Llena el tipo, el sector y el canal vacíos, y corrige lo que una regla puso distinto de lo que
 * dice el Excel. Corre al importar el Excel, al enlazar una detección
 * con un proceso que ya existía y en la pasada de 15 minutos, así que un proceso que entra sin
 * clasificar por cualquier camino se completa solo. Devuelve cuántos campos escribió.
 */
export function completarClasificacion(db: DB, ids?: readonly string[]): number {
  normalizarAnteriores(db);
  const dePersona = elegidosPorPersona(db);
  return filasDe(db, 'p.familia IS NULL OR p.sector IS NULL OR p.canal IS NULL OR p.linea IS NOT NULL OR p.tipo IS NOT NULL', ids).reduce(
    (n, f) => n + escribir(db, f, delExcel(f.linea, f.tipo), dePersona).length,
    0,
  );
}

/**
 * Lo que dice una fila del Excel sobre un proceso que ya existía. Si lo trajo el radar, `tipo`
 * guarda el tipo de procedimiento del SEACE y la CLASE no tiene dónde quedar: se aplica aquí, en el
 * momento de importar. A diferencia de la pasada, corrige también lo elegido en el alta manual (el
 * Excel es lo último que dijo una persona) y devuelve un aviso por cada uno de esos cambios.
 */
export function aplicarDelExcel(db: DB, id: string, hoja: string | null, clase: string | null): string[] {
  const dePersona = elegidosPorPersona(db);
  return filasDe(db, '1 = 1', [id]).flatMap((f) =>
    escribir(db, f, delExcel(hoja, clase), dePersona, true)
      .filter((c) => c.dePersona)
      .map((c) => `${f.id}: el Excel dice ${NOMBRE_CAMPO[c.campo]} «${nombreDe(c.campo, c.nuevo)}»; reemplaza «${nombreDe(c.campo, c.anterior)}», elegido al registrarlo a mano.`),
  );
}

const NOMBRE_CAMPO = { familia: 'tipo de trabajo', sector: 'sector', canal: 'canal' } as const;
const nombreDe = (campo: (typeof CAMPOS)[number], v: string | null) =>
  v === null ? (campo === 'sector' ? 'Sin sector' : 'sin dato') : ({ familia: NOMBRE_TIPO, sector: NOMBRE_SECTOR, canal: NOMBRE_CANAL }[campo][v] ?? v);

function filasDe(db: DB, condicion: string, ids?: readonly string[]): Fila[] {
  return db
    .prepare(
      `SELECT p.id, p.linea, p.tipo, p.objeto, p.entidad, p.familia, p.sector, p.canal,
              o.rol, o.sector AS sector_radar, o.fuente
       FROM procesos p
       LEFT JOIN oportunidades o ON o.id = (SELECT MIN(x.id) FROM oportunidades x WHERE x.proceso_id = p.id)
       WHERE (${condicion})
         ${ids ? `AND p.id IN (${ids.map(() => '?').join(', ')})` : ''}`,
    )
    .all(...(ids ?? [])) as Fila[];
}

interface Cambio {
  campo: (typeof CAMPOS)[number];
  anterior: string | null;
  nuevo: string;
  /** Si reemplazó lo que había elegido una persona. */
  dePersona: boolean;
}

function escribir(db: DB, f: Fila, excel: ReturnType<typeof delExcel>, dePersona: Set<string>, sobrePersona = false): Cambio[] {
  const c = clasificacionDe(f);
  const cambios: Cambio[] = [];
  for (const campo of CAMPOS) {
    const elegido = dePersona.has(`${f.id}|${campo}`);
    // Lo del Excel lo escribió Mónica: manda sobre lo que dedujo una regla. Lo demás sólo llena lo vacío.
    const valor = elegido ? (sobrePersona ? excel[campo] : undefined) : (excel[campo] ?? (f[campo] === null ? c[campo] : null));
    if (valor == null || valor === f[campo]) continue;
    db.prepare(`UPDATE procesos SET ${campo} = ? WHERE id = ?`).run(valor, f.id);
    registrarHistorial(db, { autor: 'sistema', proceso_id: f.id, campo, valor_anterior: f[campo], valor_nuevo: valor, tipo: 'CAMBIO' });
    cambios.push({ campo, anterior: f[campo], nuevo: valor, dePersona: elegido });
  }
  return cambios;
}
