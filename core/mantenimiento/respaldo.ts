import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createGzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { DB } from '@/lib/db';

/**
 * Respaldo de la base en caliente. Usa la copia que ofrece SQLite, que es segura con la plataforma encendida,
 * a diferencia de copiar el archivo desde el Finder: un archivo abierto se copia a medias.
 * Cada copia se verifica antes de darse por buena y se guarda comprimida con la fecha del día.
 */

export interface Respaldo {
  archivo: string;
  bytes: number;
  procesos: number;
  borrados: number;
}

export const carpetaRespaldos = (): string => process.env.RESPALDO_DIR ?? path.join(process.cwd(), 'respaldos');

/** Día de Lima, que es el que entiende quien busca «el respaldo de ayer». */
export const diaLima = (ahora = new Date()): string => new Date(ahora.getTime() - 5 * 3600_000).toISOString().slice(0, 10);

/** Comprueba que la copia se abre, no está corrupta y trae los datos; si no, no es un respaldo. */
function verificar(ruta: string): number {
  const copia = new Database(ruta, { readonly: true });
  try {
    const integridad = (copia.pragma('integrity_check') as { integrity_check: string }[])[0]?.integrity_check;
    if (integridad !== 'ok') throw new Error(`La copia quedó dañada: ${integridad}`);
    return (copia.prepare('SELECT COUNT(*) AS n FROM procesos').get() as { n: number }).n;
  } finally {
    copia.close();
  }
}

/** Borra las copias con más días de los que se guardan. Devuelve cuántas quitó. */
export function limpiarAntiguos(carpeta: string, dias = Number(process.env.RESPALDO_DIAS) || 30, ahora = new Date()): number {
  if (!existsSync(carpeta)) return 0;
  const limite = ahora.getTime() - dias * 86_400_000;
  let n = 0;
  for (const f of readdirSync(carpeta)) {
    if (!/\.db\.gz$/.test(f)) continue;
    const ruta = path.join(carpeta, f);
    if (statSync(ruta).mtimeMs < limite) {
      rmSync(ruta);
      n++;
    }
  }
  return n;
}

export async function respaldar(db: DB, opciones: { carpeta?: string; ahora?: Date } = {}): Promise<Respaldo> {
  const carpeta = opciones.carpeta ?? carpetaRespaldos();
  const ahora = opciones.ahora ?? new Date();
  mkdirSync(carpeta, { recursive: true });
  const nombre = path.basename(process.env.DATABASE_PATH ?? 'licitation-auditor.db').replace(/\.db$/, '');
  const temporal = path.join(carpeta, `.${nombre}-${diaLima(ahora)}.parcial`);
  const destino = path.join(carpeta, `${nombre}-${diaLima(ahora)}.db.gz`);
  // La copia hereda el modo WAL, así que al abrirla para verificarla aparecen sus archivos hermanos.
  const sueltos = [temporal, `${temporal}-wal`, `${temporal}-shm`];
  const limpiar = () => {
    for (const f of sueltos) if (existsSync(f)) rmSync(f);
  };
  limpiar();
  await db.backup(temporal);
  try {
    const procesos = verificar(temporal);
    await pipeline(createReadStream(temporal), createGzip({ level: 6 }), createWriteStream(destino));
    return { archivo: destino, bytes: statSync(destino).size, procesos, borrados: limpiarAntiguos(carpeta, undefined, ahora) };
  } finally {
    limpiar();
  }
}
