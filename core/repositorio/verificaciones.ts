import type { DB } from '@/lib/db';
import { reporteDe, type Reporte } from './reporte';

/**
 * Las verificaciones guardadas: una verificación es un acto con fecha, no un cálculo.
 *
 * El reporte en vivo sirve para trabajar; este sirve para acreditar. La diferencia importa: si
 * mañana alguien corrige una fecha del repositorio, un reporte que se recalcula cambia solo y ya no
 * puede decir qué se revisó antes de presentar. Por eso se guarda el contenido completo tal como
 * salió, y al abrirlo se muestra eso y no lo que diría hoy.
 */

export interface VerificacionGuardada {
  id: string;
  profesional_id: string;
  documento_id: string | null;
  generado_en: string;
  generado_por: string | null;
  bloquean: number;
  restan: number;
  faltan: number;
}

function siguienteId(db: DB): string {
  const f = db.prepare("SELECT MAX(CAST(SUBSTR(id, 5) AS INTEGER)) AS n FROM rep_verificaciones").get() as { n: number | null };
  return `VER-${String((f.n ?? 0) + 1).padStart(4, '0')}`;
}

/**
 * Corre la verificación y la guarda.
 *
 * Con `documento` se guarda la verificación de un solo certificado: el contenido es el mismo
 * reporte recortado a la obra que ese certificado acredita, porque un certificado no se puede
 * juzgar sin la obra a la que apunta ni sin la colegiatura de quien lo firma.
 */
export function ejecutarVerificacion(
  db: DB,
  profesionalId: string,
  usuario: string | null,
  documentoId?: string | null,
): { id: string; reporte: Reporte } | null {
  const completo = reporteDe(db, profesionalId);
  if (!completo) return null;

  let reporte = completo;
  if (documentoId) {
    const obras = completo.obras.filter((o) => o.certificados.some((c) => c.id === documentoId));
    const suelto = completo.sueltos.filter((c) => c.id === documentoId);
    if (obras.length === 0 && suelto.length === 0) return null;
    reporte = { ...completo, obras, sueltos: suelto, resumen: recontar(obras, completo) };
  }

  const id = siguienteId(db);
  db.prepare(
    `INSERT INTO rep_verificaciones (id, profesional_id, documento_id, generado_en, generado_por, bloquean, restan, faltan, contenido)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    profesionalId,
    documentoId ?? null,
    new Date().toISOString(),
    usuario,
    reporte.resumen.BLOQUEA,
    reporte.resumen.RESTA,
    reporte.resumen.FALTA_DATO,
    JSON.stringify(reporte),
  );
  return { id, reporte };
}

/** Al recortar a un certificado, los reparos generales del profesional siguen contando: lo afectan igual. */
function recontar(obras: Reporte['obras'], completo: Reporte): Reporte['resumen'] {
  const r: Reporte['resumen'] = { BLOQUEA: 0, RESTA: 0, FALTA_DATO: 0 };
  for (const x of [...completo.generales, ...obras.flatMap((o) => o.reparos)]) r[x.gravedad]++;
  return r;
}

export function listarVerificaciones(db: DB, profesionalId: string): VerificacionGuardada[] {
  return db
    .prepare(
      `SELECT id, profesional_id, documento_id, generado_en, generado_por, bloquean, restan, faltan
       FROM rep_verificaciones WHERE profesional_id = ? ORDER BY generado_en DESC`,
    )
    .all(profesionalId) as VerificacionGuardada[];
}

/** Una verificación guardada, con el reporte tal como salió. Devuelve null si el contenido ya no se puede leer. */
export function verificacionGuardada(db: DB, id: string): (VerificacionGuardada & { reporte: Reporte }) | null {
  const v = db.prepare('SELECT * FROM rep_verificaciones WHERE id = ?').get(id) as
    | (VerificacionGuardada & { contenido: string })
    | undefined;
  if (!v) return null;
  try {
    const { contenido, ...resto } = v;
    return { ...resto, reporte: JSON.parse(contenido) as Reporte };
  } catch {
    return null;
  }
}
