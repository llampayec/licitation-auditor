import type { DB } from '@/lib/db';
import { leerSectores } from '@/core/cartera/clasificacion';

/**
 * La obra de una experiencia, contrastada contra el registro oficial.
 *
 * Quien verifica no tiene por qué creerle al certificado ni al repositorio: le cree al registro de
 * la obra. Esto guarda lo que ese registro dice, con la fecha en que se consultó, porque un reporte
 * de verificación sin fecha no acredita nada —el registro cambia y hay que poder decir cuándo se
 * miró.
 *
 * Las dos fuentes no se consultan igual, y la diferencia la impone el portal:
 *
 *  - **Infobras** expone una API en su propio origen y responde por nombre de obra devolviendo el
 *    CUI y el código SNIP. La extensión la consulta sola.
 *  - **Invierte.pe** exige un captcha. La extensión llena el código y deja que la persona resuelva
 *    el captcha: automatizar eso no se hace, de modo que ahí el trabajo es asistir, no sustituir.
 *
 * Por eso se guarda `fuente`: un dato traído de Infobras y otro leído por una persona en el MEF no
 * valen lo mismo y el reporte tiene que poder decir cuál es cuál.
 */

export const FUENTES_OFICIALES = ['INFOBRAS', 'INVIERTE', 'ENTIDAD'] as const;
export type FuenteOficial = (typeof FUENTES_OFICIALES)[number];

export const NOMBRE_FUENTE: Record<FuenteOficial, string> = {
  INFOBRAS: 'Infobras (Contraloría)',
  INVIERTE: 'Invierte.pe (MEF)',
  ENTIDAD: 'Constancia de la entidad',
};

export interface ConsultaOficial {
  codigo: string | null;
  cui: string | null;
  snip: string | null;
  nombre: string | null;
  estado: string | null;
  /** Lo que el registro dice que duró la obra, que no siempre es lo que dice el certificado. */
  fecha_inicio?: string | null;
  fecha_fin?: string | null;
  /** Quién la ejecutó, para comprobar que el consorcio del certificado es el que corresponde. */
  contratista?: string | null;
  entidad?: string | null;
  fuente: FuenteOficial;
}

export interface OficialGuardado extends ConsultaOficial {
  consultado_en: string | null;
  consultado_por: string | null;
}

const vacio = (t: string | null | undefined): string | null => {
  const s = (t ?? '').trim();
  return s ? s : null;
};

/**
 * Escribe la consulta sobre la experiencia.
 *
 * No borra lo que ya había con un dato vacío: si Infobras trae el SNIP y no el CUI, y el CUI ya
 * estaba porque alguien lo leyó en el MEF, el CUI se queda. Cada fuente sabe lo suyo y ninguna
 * tiene por qué pisar a la otra.
 */
export function guardarOficial(db: DB, experienciaId: string, c: ConsultaOficial, usuario: string | null): boolean {
  const existe = db.prepare('SELECT 1 FROM rep_experiencias WHERE id = ?').get(experienciaId);
  if (!existe) return false;
  db.prepare(
    `UPDATE rep_experiencias SET
       oficial_codigo = COALESCE(?, oficial_codigo),
       oficial_cui = COALESCE(?, oficial_cui),
       oficial_snip = COALESCE(?, oficial_snip),
       oficial_nombre = COALESCE(?, oficial_nombre),
       oficial_estado = COALESCE(?, oficial_estado),
       oficial_fecha_inicio = COALESCE(?, oficial_fecha_inicio),
       oficial_fecha_fin = COALESCE(?, oficial_fecha_fin),
       oficial_contratista = COALESCE(?, oficial_contratista),
       oficial_entidad = COALESCE(?, oficial_entidad),
       oficial_fuente = ?,
       oficial_consultado_en = ?,
       oficial_consultado_por = ?
     WHERE id = ?`,
  ).run(
    vacio(c.codigo),
    vacio(c.cui),
    vacio(c.snip),
    vacio(c.nombre),
    vacio(c.estado),
    vacio(c.fecha_inicio ?? null),
    vacio(c.fecha_fin ?? null),
    vacio(c.contratista ?? null),
    vacio(c.entidad ?? null),
    c.fuente,
    new Date().toISOString(),
    usuario,
    experienciaId,
  );
  return true;
}

export function oficialDe(db: DB, experienciaId: string): OficialGuardado | null {
  const r = db
    .prepare(
      `SELECT oficial_codigo AS codigo, oficial_cui AS cui, oficial_snip AS snip, oficial_nombre AS nombre,
              oficial_estado AS estado, oficial_fecha_inicio AS fecha_inicio, oficial_fecha_fin AS fecha_fin,
              oficial_contratista AS contratista, oficial_entidad AS entidad,
              oficial_fuente AS fuente, oficial_consultado_en AS consultado_en, oficial_consultado_por AS consultado_por
       FROM rep_experiencias WHERE id = ?`,
    )
    .get(experienciaId) as (OficialGuardado & { fuente: FuenteOficial | null }) | undefined;
  if (!r || !r.consultado_en) return null;
  return { ...r, fuente: r.fuente ?? 'INFOBRAS' };
}

/** Las obras de un profesional que la extensión tiene que ir a consultar. */
export function porConsultar(db: DB, profesionalId: string): { id: string; objeto: string; contratante: string | null }[] {
  return db
    .prepare(
      `SELECT id, objeto, contratante FROM rep_experiencias
       WHERE profesional_id = ? AND oficial_consultado_en IS NULL ORDER BY IFNULL(fecha_inicio, '9999') DESC`,
    )
    .all(profesionalId) as { id: string; objeto: string; contratante: string | null }[];
}

export interface ObraPendiente {
  id: string;
  objeto: string;
  contratante: string | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  cui: string | null;
  profesional_id: string;
  profesional: string;
  sectores: string | null;
  certificados: number;
}

/**
 * Todas las obras del personal clave que aún no se han contrastado contra ninguna fuente externa.
 *
 * `porConsultar` responde lo mismo para un profesional, que es lo que necesita su hoja. Esta
 * atraviesa el repositorio entero porque contrastar es trabajo seguido: se hace de una sentada,
 * obra tras obra, y una cola que se vacía se termina —entrar al perfil de cada uno a buscar qué
 * falta, no.
 */
export function pendientesDeContraste(db: DB, sector?: string): ObraPendiente[] {
  const filas = db
    .prepare(
      `SELECT e.id, e.objeto, e.contratante, e.fecha_inicio, e.fecha_fin,
              e.oficial_cui AS cui, p.id AS profesional_id, p.nombres AS profesional, p.sectores,
              (SELECT COUNT(*) FROM rep_documentos d WHERE d.id = e.documento_id) AS certificados
         FROM rep_experiencias e
         JOIN rep_profesionales p ON p.id = e.profesional_id
        WHERE e.oficial_consultado_en IS NULL
        ORDER BY p.nombres, IFNULL(e.fecha_inicio, '9999') DESC`,
    )
    .all() as ObraPendiente[];
  return sector ? filas.filter((f) => leerSectores(f.sectores).includes(sector)) : filas;
}

/**
 * Cuántas obras declaradas por el personal clave están contrastadas contra una fuente externa.
 *
 * Es la medida que pide el Acuerdo de Sala Plena 004-2026: lo que el Tribunal corrobora no es que
 * los papeles de GBO concuerden entre sí, sino que su contenido corresponda a la realidad. Una obra
 * sin contrastar puede estar perfectamente coherente en el repositorio y seguir siendo inexacta.
 */
export function coberturaDeContraste(db: DB, sector?: string): { total: number; contrastadas: number } {
  const filas = db
    .prepare(
      `SELECT CASE WHEN e.oficial_consultado_en IS NULL THEN 0 ELSE 1 END AS hecha, p.sectores
         FROM rep_experiencias e JOIN rep_profesionales p ON p.id = e.profesional_id`,
    )
    .all() as { hecha: number; sectores: string | null }[];
  const rel = sector ? filas.filter((f) => leerSectores(f.sectores).includes(sector)) : filas;
  return { total: rel.length, contrastadas: rel.filter((f) => f.hecha === 1).length };
}

/**
 * Borra el registro oficial guardado en una obra.
 *
 * Es el deshacer de una confirmación: si alguien dio por buena una obra del registro por error,
 * el dato oficial no puede quedarse pegado a la experiencia como si alguien lo hubiera verificado.
 */
export function quitarOficial(db: DB, experienciaId: string): void {
  db.prepare(
    `UPDATE rep_experiencias SET
       oficial_codigo = NULL, oficial_cui = NULL, oficial_snip = NULL, oficial_nombre = NULL,
       oficial_estado = NULL, oficial_fecha_inicio = NULL, oficial_fecha_fin = NULL,
       oficial_contratista = NULL, oficial_entidad = NULL, oficial_fuente = NULL,
       oficial_consultado_en = NULL, oficial_consultado_por = NULL
     WHERE id = ?`,
  ).run(experienciaId);
}
