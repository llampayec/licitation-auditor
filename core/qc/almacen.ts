import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Archivos originales de cada revisión: una carpeta por revisión, escritos una vez y en solo lectura. */

export const FORMATOS = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  md: 'text/markdown',
  txt: 'text/plain',
} as const;

export const raizDatos = () => path.resolve(process.env.DATA_ROOT ?? './data/revisiones');
export const maxSubidaBytes = () => Number(process.env.MAX_UPLOAD_MB ?? 50) * 1024 * 1024;

export const sha256 = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');

export const carpetaRevision = (revisionId: string) => {
  if (!/^REV-\d{4,}$/.test(revisionId)) throw new Error('Identificador de revisión no válido');
  return path.join(raizDatos(), revisionId);
};

/**
 * Resuelve una ruta relativa dentro de la carpeta de una revisión.
 * Lanza un error si el resultado escapa de esa carpeta: ninguna función lee fuera de la revisión que procesa.
 */
export function resolverRuta(revisionId: string, relativa: string): string {
  const base = carpetaRevision(revisionId);
  const destino = path.resolve(base, relativa);
  if (destino !== base && !destino.startsWith(base + path.sep)) throw new Error('Ruta fuera de la carpeta de la revisión');
  return destino;
}

export const extensionDe = (nombre: string) => path.extname(nombre).slice(1).toLowerCase();

export function nombreSeguro(nombre: string): string {
  const base = path.basename(nombre).normalize('NFC').replace(/[^\p{L}\p{N}._ ()-]/gu, '_').slice(0, 120);
  return base || 'archivo';
}

/** Guarda un original y lo deja en solo lectura. Devuelve la ruta relativa a la carpeta de la revisión. */
export function guardarOriginal(revisionId: string, rol: 'bases' | 'expediente', codigo: string, nombre: string, contenido: Buffer): string {
  const seguro = nombreSeguro(nombre);
  let relativa = path.join('originales', rol, `${codigo}_${seguro}`);
  let destino = resolverRuta(revisionId, relativa);
  mkdirSync(path.dirname(destino), { recursive: true });
  // Nunca se sobrescribe un original: si el nombre ya está ocupado (restos de un intento anterior), se usa otro.
  for (let n = 2; existsSync(destino); n++) {
    relativa = path.join('originales', rol, `${codigo}_${n}_${seguro}`);
    destino = resolverRuta(revisionId, relativa);
  }
  writeFileSync(destino, contenido);
  chmodSync(destino, 0o444);
  return relativa;
}

export function quitarOriginal(revisionId: string, relativa: string) {
  try {
    rmSync(resolverRuta(revisionId, relativa), { force: true });
  } catch {
    /* resto inofensivo */
  }
}

export function borrarCarpeta(revisionId: string) {
  const c = carpetaRevision(revisionId);
  if (existsSync(c)) {
    // los originales están en solo lectura: se habilita la escritura solo para poder eliminarlos
    rmSync(c, { recursive: true, force: true });
  }
}
