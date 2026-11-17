import { createHash, randomBytes } from 'node:crypto';
import type { DB } from '@/lib/db';
import { ahoraISO } from './repo';

const resumen = (clave: string) => createHash('sha256').update(clave, 'utf8').digest('hex');

/**
 * Crea una clave personal para la extensión. Revoca las anteriores del mismo usuario.
 * Devuelve la clave completa: es la única vez que existe en claro.
 */
export function crearClaveExtension(db: DB, usuarioId: string): string {
  const clave = `gbo_${randomBytes(32).toString('base64url')}`;
  db.transaction(() => {
    db.prepare('UPDATE claves_extension SET revocada_en = ? WHERE usuario_id = ? AND revocada_en IS NULL').run(ahoraISO(), usuarioId);
    db.prepare('INSERT INTO claves_extension (usuario_id, prefijo, resumen, creada_en) VALUES (?, ?, ?, ?)').run(
      usuarioId,
      clave.slice(0, 10),
      resumen(clave),
      ahoraISO(),
    );
  })();
  return clave;
}

/** Usuario dueño de una clave vigente (y activo), o null. */
export function usuarioDeClave(db: DB, clave: string | null | undefined): string | null {
  if (!clave || !clave.startsWith('gbo_') || clave.length < 40) return null;
  const fila = db
    .prepare(
      `SELECT c.id, c.usuario_id FROM claves_extension c JOIN users u ON u.id = c.usuario_id
       WHERE c.resumen = ? AND c.revocada_en IS NULL AND u.activo = 1`,
    )
    .get(resumen(clave)) as { id: number; usuario_id: string } | undefined;
  if (!fila) return null;
  db.prepare('UPDATE claves_extension SET usada_en = ? WHERE id = ?').run(ahoraISO(), fila.id);
  return fila.usuario_id;
}

export function revocarClavesExtension(db: DB, usuarioId: string): number {
  return db.prepare('UPDATE claves_extension SET revocada_en = ? WHERE usuario_id = ? AND revocada_en IS NULL').run(ahoraISO(), usuarioId).changes;
}
