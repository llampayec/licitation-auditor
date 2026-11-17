import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { abrirBase } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';
import { diaLima, limpiarAntiguos, respaldar } from '@/core/mantenimiento/respaldo';

const carpeta = path.join(process.cwd(), 'data', 'pruebas-respaldo');
afterEach(() => {
  if (existsSync(carpeta)) for (const f of readdirSync(carpeta)) if (f !== '.gitkeep') rmSync(path.join(carpeta, f));
});

describe('respaldo de la base', () => {
  it('copia en caliente, verifica el contenido y se puede volver a abrir', async () => {
    const db = abrirBase(':memory:');
    db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES ('u', 'm@gbo.pe', 'M', 'x', 'ADMIN')`).run();
    db.transaction(() => crearProceso(db, { nomenclatura: 'CP-1', origen: 'SEACE', objeto: 'Obra', linea: 'COLEGIOS' }, 'u'))();

    const r = await respaldar(db, { carpeta });
    expect(r.procesos).toBe(1);
    expect(r.archivo.endsWith(`${diaLima()}.db.gz`)).toBe(true);
    expect(r.bytes).toBeGreaterThan(0);
    // No quedan restos de la copia temporal ni sus archivos hermanos del modo WAL.
    expect(readdirSync(carpeta).filter((f) => f.includes('parcial'))).toEqual([]);

    // La copia descomprimida abre y trae el proceso: un respaldo que no se puede restaurar no es un respaldo.
    const restaurada = path.join(carpeta, 'restaurada.db');
    await pipeline(createReadStream(r.archivo), createGunzip(), createWriteStream(restaurada));
    const copia = new Database(restaurada, { readonly: true });
    expect((copia.prepare('SELECT nomenclatura FROM procesos').get() as { nomenclatura: string }).nomenclatura).toBe('CP-1');
    copia.close();
  });

  it('borra las copias más antiguas que el plazo y conserva las recientes', () => {
    mkdirSync(carpeta, { recursive: true });
    const vieja = path.join(carpeta, 'demo-2026-01-01.db.gz');
    const nueva = path.join(carpeta, `demo-${diaLima()}.db.gz`);
    writeFileSync(vieja, 'x');
    writeFileSync(nueva, 'x');
    const hace40dias = Date.now() / 1000 - 40 * 86_400;
    utimesSync(vieja, hace40dias, hace40dias);
    expect(limpiarAntiguos(carpeta, 30)).toBe(1);
    expect(existsSync(vieja)).toBe(false);
    expect(existsSync(nueva)).toBe(true);
  });
});
