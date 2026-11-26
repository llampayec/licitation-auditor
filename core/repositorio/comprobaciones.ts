import type { DB } from '@/lib/db';

/**
 * Lo que una persona revisó a mano, con su nombre y la fecha.
 *
 * La plataforma comprueba lo que puede desde los datos y deja anotado el resto. Ese resto —el
 * registro oficial de la obra, las paralizaciones, el rol en el consorcio— lo revisa alguien
 * mirando papeles y portales, y hasta aquí ese trabajo no dejaba rastro: se hacía, se cerraba la
 * pestaña, y el reporte seguía diciendo «sin consultar». El siguiente lo repetía.
 *
 * Marcar no es aprobar. «Con observación» es tan válido como «conforme», y a propósito: quien
 * revisa a veces encuentra algo que la regla no sabe mirar, y eso tiene que caber en el reporte en
 * vez de quedar fuera por no ser un sí.
 */

export const CLAVES_MANUALES = [
  'REGISTRO_OFICIAL',
  'PARALIZACIONES',
  'ROL_CONSORCIO',
  'NOMBRE_DEL_PAPEL',
  'CARGO_DEL_PAPEL',
] as const;
export type ClaveManual = (typeof CLAVES_MANUALES)[number];

export const NOMBRE_MANUAL: Record<ClaveManual, string> = {
  REGISTRO_OFICIAL: 'Registro oficial de la obra',
  PARALIZACIONES: 'Paralizaciones',
  ROL_CONSORCIO: 'Rol en el consorcio',
  NOMBRE_DEL_PAPEL: 'El certificado nombra a esta persona',
  CARGO_DEL_PAPEL: 'El cargo del papel es el que se presenta',
};

/**
 * Lo que una persona mira en el papel, frente a lo que mira en un portal.
 *
 * Las tres primeras exigen salir de la plataforma —ir al registro, averiguar si la obra estuvo
 * parada, revisar el rol en el consorcio—. Las dos últimas se resuelven abriendo la página del
 * certificado, que está a un clic. Separarlas permite que la hoja ponga cada grupo donde
 * corresponde en vez de mezclar seis botones iguales.
 */
export const SE_MIRA_EN_EL_PAPEL: readonly ClaveManual[] = ['NOMBRE_DEL_PAPEL', 'CARGO_DEL_PAPEL'];

export const ESTADOS_MANUALES = ['CONFORME', 'OBSERVADA'] as const;
export type EstadoManual = (typeof ESTADOS_MANUALES)[number];

export interface Comprobacion {
  clave: ClaveManual;
  estado: EstadoManual;
  nota: string | null;
  autor: string | null;
  fecha: string;
}

function siguienteId(db: DB): string {
  const f = db.prepare("SELECT MAX(CAST(SUBSTR(id, 5) AS INTEGER)) AS n FROM rep_comprobaciones").get() as { n: number | null };
  return `CMP-${String((f.n ?? 0) + 1).padStart(4, '0')}`;
}

/** Deja la marca. Volver a marcar el mismo ítem lo reemplaza: vale el estado actual y quién lo dejó así. */
export function marcar(
  db: DB,
  experienciaId: string,
  clave: ClaveManual,
  estado: EstadoManual,
  nota: string | null,
  autor: string | null,
): boolean {
  if (!db.prepare('SELECT 1 FROM rep_experiencias WHERE id = ?').get(experienciaId)) return false;
  db.prepare(
    `INSERT INTO rep_comprobaciones (id, experiencia_id, clave, estado, nota, autor, fecha)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (experiencia_id, clave)
     DO UPDATE SET estado = excluded.estado, nota = excluded.nota, autor = excluded.autor, fecha = excluded.fecha`,
  ).run(siguienteId(db), experienciaId, clave, estado, nota?.trim() || null, autor, new Date().toISOString());
  registrarEnHistorial(db, experienciaId, clave, estado, nota?.trim() || null, autor);
  return true;
}

/**
 * Deja la marca en el historial, que nunca se edita ni se borra.
 *
 * La tabla de marcas guarda el estado actual y se reemplaza; esta guarda cada decisión. Sin ella,
 * cambiar una confirmación borraba la anterior, y la pregunta «quién dijo qué y cuándo» quedaba sin
 * respuesta justo en el producto que existe para responderla.
 */
function registrarEnHistorial(db: DB, experienciaId: string, clave: string, estado: string, nota: string | null, autor: string | null): void {
  db.prepare(
    `INSERT INTO rep_comprobaciones_historial (experiencia_id, clave, estado, nota, autor, fecha) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(experienciaId, clave, estado, nota, autor, new Date().toISOString());
}

export interface MarcaHistorica {
  clave: string;
  estado: string;
  nota: string | null;
  autor: string | null;
  fecha: string;
}

/** Todas las decisiones sobre una obra, de la más reciente a la más antigua. */
export function historialDe(db: DB, experienciaId: string): MarcaHistorica[] {
  return db
    .prepare('SELECT clave, estado, nota, autor, fecha FROM rep_comprobaciones_historial WHERE experiencia_id = ? ORDER BY fecha DESC, id DESC')
    .all(experienciaId) as MarcaHistorica[];
}

/** Quita la marca, para cuando se marcó por error. */
export function desmarcar(db: DB, experienciaId: string, clave: ClaveManual, autor: string | null = null): void {
  const habia = db.prepare('DELETE FROM rep_comprobaciones WHERE experiencia_id = ? AND clave = ?').run(experienciaId, clave).changes > 0;
  // Deshacer también es una decisión: queda quién la deshizo y cuándo.
  if (habia) registrarEnHistorial(db, experienciaId, clave, 'QUITADA', null, autor);
}

export function comprobacionesDe(db: DB, experienciaId: string): Comprobacion[] {
  return db
    .prepare('SELECT clave, estado, nota, autor, fecha FROM rep_comprobaciones WHERE experiencia_id = ?')
    .all(experienciaId) as Comprobacion[];
}
