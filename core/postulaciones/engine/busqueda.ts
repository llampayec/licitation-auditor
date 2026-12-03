import type { DB } from '@/lib/db';
import type { ClienteOcds, OcdsSearchResultItem } from '@/core/cartera/ocds/client';
import { procesoPorNomenclatura } from '@/core/cartera/db/repo';
import { crearOportunidad, criteriosActivos, oportunidadPorOcid } from '../db/repo';
import type { CriterioBusqueda, Oportunidad } from '../db/schema';

/**
 * Búsqueda diaria de convocatorias nuevas (R0.1 a R0.4).
 *
 * La API del OECE no tiene filtro por día ni una ruta «desde esta fecha» que funcione, así que se
 * trae el mes en curso por categoría y se descarta lo ya conocido. Los criterios salen de los 87
 * procesos de la cartera (docs/specs/postulaciones/verificacion_busqueda.md).
 */

/** Quita tildes y pasa a mayúsculas para comparar objetos escritos de cualquier manera. */
export function normalizar(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const lista = (json: string): string[] => {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as string[]) : [];
  } catch {
    return [];
  }
};

export interface Convocatoria {
  ocid: string;
  nomenclatura: string | null;
  entidad: string | null;
  objeto: string | null;
  tipo: string | null;
  categoria: string | null;
  valor: number | null;
  moneda: string | null;
  publicada_en: string | null;
  presentacion: string | null;
}

/** Pasa el resultado de /search a los campos que usa la bandeja. */
export function aConvocatoria(item: OcdsSearchResultItem): Convocatoria | null {
  const c = item.compiledRelease;
  if (!c?.ocid) return null;
  const t = c.tender ?? {};
  return {
    ocid: c.ocid,
    nomenclatura: t.title ?? null,
    entidad: t.procuringEntity?.name ?? null,
    objeto: t.description ?? null,
    tipo: t.procurementMethodDetails ?? null,
    categoria: t.mainProcurementCategory ?? null,
    valor: t.value?.amount ?? null,
    moneda: t.value?.currency ?? null,
    publicada_en: (t.tenderPeriod?.startDate ?? t.datePublished ?? '').slice(0, 10) || null,
    presentacion: null,
  };
}

/** Palabras del objeto que sugieren una línea de la cartera. */
const LINEAS: [string, string[]][] = [
  ['HOSPITALES', ['HOSPITAL', 'SALUD', 'POSTA', 'CENTRO MEDICO']],
  ['CARRETERAS', ['CARRETERA', 'VIAL', 'CAMINO', 'TRANSITABILIDAD', 'PUENTE', 'PISTA', 'VEREDA']],
  ['COLEGIOS', ['EDUCATIV', 'COLEGIO', 'INSTITUTO', 'UNIVERSID', 'ESCUELA']],
  ['SANEAMIENTO', ['SANEAMIENTO', 'AGUA POTABLE', 'ALCANTARILL', 'DESAGUE', 'RESIDUOS']],
  ['SUELOS', ['GEOTECNI', 'GEOLOGIC', 'DIAMANTINA', 'MECANICA DE SUELOS', 'ESTUDIO DE SUELOS', 'PERFORACION']],
];

export function lineaSugerida(objeto: string | null, criterio: CriterioBusqueda): string | null {
  const d = normalizar(objeto);
  for (const [linea, palabras] of LINEAS) if (palabras.some((p) => d.includes(p))) return linea;
  return criterio.linea;
}

/** ¿La convocatoria cumple este criterio? El piso de valor solo se aplica si la fuente lo publica. */
export function cumple(c: Convocatoria, cr: CriterioBusqueda): boolean {
  const tipos = lista(cr.tipos);
  if (tipos.length > 0 && !tipos.includes(c.tipo ?? '')) return false;
  const objeto = normalizar(c.objeto);
  const incluir = lista(cr.incluir);
  if (incluir.length > 0 && !incluir.some((p) => objeto.includes(normalizar(p)))) return false;
  if (lista(cr.excluir).some((p) => objeto.includes(normalizar(p)))) return false;
  if (cr.valor_min !== null && c.valor !== null && c.valor > 0 && c.valor < cr.valor_min) return false;
  if (cr.valor_max !== null && c.valor !== null && c.valor > cr.valor_max) return false;
  const regiones = lista(cr.regiones);
  if (regiones.length > 0) {
    const entidad = normalizar(c.entidad);
    if (!regiones.some((r) => entidad.includes(normalizar(r)))) return false;
  }
  return true;
}

/** Primer criterio que acepta la convocatoria, o null. */
export function criterioQueAcepta(c: Convocatoria, criterios: CriterioBusqueda[]): CriterioBusqueda | null {
  return criterios.find((cr) => cumple(c, cr)) ?? null;
}

export interface ResultadoBusqueda {
  revisadas: number;
  nuevas: number;
  oportunidades: Oportunidad[];
}

export interface OpcionesBusqueda {
  ahora?: string;
  ejecucionId?: string | null;
  categorias?: ('services' | 'works' | 'goods')[];
  /** Tope de páginas por mes y categoría. Sin tope por defecto: ver buscarOportunidades. */
  paginaMaxima?: number;
  /** Meses a barrer, en formato AAAA-MM. Por defecto, el mes de `ahora` y los dos anteriores. */
  meses?: string[];
}

/**
 * Cuántos meses calendario barre cada corrida: el en curso y los tres anteriores.
 *
 * La API filtra por el mes de inicio de la convocatoria (tenderPeriod.startDate). Tres meses
 * calendario cubren entre 62 y 92 días según el día del mes, y el prompt pide como mínimo 90: el
 * 3/12/2026 dejaban fuera CP CON-SM-11-2026-CS-GRP-1 (convocada el 17/09) y LP-SM-34-2026-GRJ-1
 * (29/09), ambas en el radar de GBO. Con cuatro, la cobertura es siempre de al menos 90 días.
 */
export const DIAS_DE_BARRIDO = 90;

/**
 * Los meses que hacen falta para cubrir esos días, derivados de la fecha de corte y no fijados
 * a mano. Contar meses calendario no alcanza: cuatro meses parados el 1 de mayo llegan solo
 * hasta el 1 de febrero, que son 89 días. Se mide hacia atrás desde el corte y se toman los
 * meses que caen dentro.
 */
function mesesPorDefecto(hoy: string): string[] {
  const fin = new Date(`${hoy.slice(0, 10)}T00:00:00.000Z`);
  const inicio = new Date(fin.getTime() - DIAS_DE_BARRIDO * 86_400_000);
  const meses: string[] = [];
  const cursor = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), 1));
  while (cursor <= fin) {
    meses.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return meses;
}

/**
 * Trae las convocatorias del periodo, se queda con las que cumplen algún criterio y
 * guarda las que no estaban ni en la bandeja ni en la cartera.
 *
 * Una oportunidad todavía no es un proceso de la cartera: sus pasos 1 y 2 viven en la propia
 * oportunidad (publicada_en, detectada_en, decidida_en) y se copian a la postulación el día que
 * alguien decide postular. Así la cartera solo tiene lo que GBO decidió seguir (decisión 36).
 */
export async function buscarOportunidades(
  db: DB,
  cliente: ClienteOcds,
  opciones: OpcionesBusqueda = {},
): Promise<ResultadoBusqueda> {
  const ahora = opciones.ahora ?? new Date().toISOString();
  const hoy = ahora.slice(0, 10);
  const criterios = criteriosActivos(db);
  const categorias = opciones.categorias ?? (['services', 'works'] as const).slice();
  // Sin tope por defecto. La API ordena cada mes por la última actualización del proceso, de la
  // más antigua a la más reciente, así que cortar en la página 40 descartaba siempre lo más vivo:
  // el 3/12/2026 servicios de octubre tenía 58 páginas y noviembre 49, y tres procesos del radar
  // de GBO estaban en las páginas 45, 46 y 49.
  const paginaMaxima = opciones.paginaMaxima ?? Number.POSITIVE_INFINITY;
  const out: ResultadoBusqueda = { revisadas: 0, nuevas: 0, oportunidades: [] };
  if (criterios.length === 0) return out;

  for (const mes of opciones.meses ?? mesesPorDefecto(hoy)) {
    const [year, month] = mes.split('-').map(Number) as [number, number];
    for (const category of categorias) {
      let page = 1;
      let paginas = 1;
      do {
        const res = await cliente.explorar({ year, month, category, page, paginateBy: 50 });
        paginas = res.pagination?.num_pages ?? 1;
        for (const item of res.results ?? []) {
          const c = aConvocatoria(item);
          if (!c) continue;
          out.revisadas++;
          const criterio = criterioQueAcepta(c, criterios);
          if (!criterio) continue;
          if (oportunidadPorOcid(db, c.ocid)) continue;
          if (c.nomenclatura && procesoPorNomenclatura(db, c.nomenclatura)) continue;
          const o = db.transaction(() =>
            guardarOportunidad(db, c, criterio, ahora, opciones.ejecucionId ?? null),
          )();
          if (o) {
            out.nuevas++;
            out.oportunidades.push(o);
          }
        }
        page++;
      } while (page <= paginas && page <= paginaMaxima);
    }
  }
  return out;
}

/** Guarda la convocatoria en la bandeja con el criterio que la encontró y su línea sugerida. */
export function guardarOportunidad(
  db: DB,
  c: Convocatoria,
  criterio: CriterioBusqueda,
  ahora: string,
  ejecucionId: string | null,
): Oportunidad | null {
  const o = crearOportunidad(
    db,
    {
      ...c,
      valor_referencial: c.valor,
      criterio_id: criterio.id,
      linea_sugerida: lineaSugerida(c.objeto, criterio),
    },
    ahora,
    ejecucionId,
  );
  return o;
}
