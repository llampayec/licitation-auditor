#!/usr/bin/env tsx
/**
 * Repara la clave foránea que rompió la primera versión de la migración 044.
 *
 * Aquella renombraba «oportunidades» antes de crear la tabla nueva, y SQLite, al renombrar,
 * reescribe las referencias que apuntan a la tabla renombrada: postulaciones.oportunidad_id pasó a
 * decir REFERENCES "oportunidades_anterior" (id), y al borrar esa tabla quedó colgando. PRAGMA
 * foreign_key_check no lo acusa porque todas las filas tienen ese campo en NULL y una clave foránea
 * nula no se comprueba; el error aparece al insertar una postulación con oportunidad.
 *
 * No es una migración porque no puede serlo. El runner corre cada archivo .sql dentro de una
 * transacción, y ahí PRAGMA writable_schema no surte efecto; además better-sqlite3 abre en modo
 * defensivo, que prohíbe escribir sqlite_master. Las dos cosas se resuelven desde un script que
 * maneja su propia conexión.
 *
 * postulaciones no se reconstruye copiando a una tabla nueva porque pasos_postulacion y
 * qc_revisiones cuelgan de ella. Se corrige el texto del esquema, que es el remedio que la
 * documentación de SQLite indica para este caso.
 *
 * Uso:  npx tsx scripts/reparar-fk-postulaciones.ts [ruta.db]
 *       Es inofensivo repetirlo: si la referencia ya está bien, no toca nada.
 */
import Database from 'better-sqlite3';

const ruta = process.argv[2] ?? process.env.DATABASE_PATH ?? './data/licitation-auditor.db';
const ROTA = 'REFERENCES "oportunidades_anterior" (id)';
const SANA = 'REFERENCES oportunidades (id)';

const db = new Database(ruta);

const fila = db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'postulaciones'`).get() as
  | { sql: string }
  | undefined;

if (!fila) {
  console.error(`No hay tabla «postulaciones» en ${ruta}.`);
  process.exit(1);
}

if (!fila.sql.includes(ROTA)) {
  console.log(`Nada que reparar: postulaciones ya referencia a «oportunidades».`);
  process.exit(0);
}

// La tabla «oportunidades» tiene que existir antes de apuntarle.
const destino = db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'oportunidades'`).get();
if (!destino) {
  console.error('No existe la tabla «oportunidades»: la 044 no llegó a completarse. Restaure el respaldo.');
  process.exit(1);
}

db.unsafeMode(true);
db.pragma('writable_schema = ON');
const r = db
  .prepare(
    `UPDATE sqlite_master SET sql = replace(sql, @rota, @sana)
      WHERE type = 'table' AND name = 'postulaciones' AND sql LIKE '%oportunidades_anterior%'`,
  )
  .run({ rota: ROTA, sana: SANA });
db.pragma('writable_schema = RESET');
db.unsafeMode(false);

console.log(`Filas de esquema corregidas: ${r.changes}`);

// Comprobación sobre una conexión nueva, que es la que relee el esquema de verdad.
db.close();
const otra = new Database(ruta, { readonly: true });
const ahora = (otra.prepare(`SELECT sql FROM sqlite_master WHERE name = 'postulaciones'`).get() as { sql: string }).sql;
const integridad = otra.pragma('integrity_check') as { integrity_check: string }[];
const huerfanas = otra.pragma('foreign_key_check') as unknown[];
otra.close();

const ok = ahora.includes(SANA) && !ahora.includes('oportunidades_anterior');
console.log(`Referencia ahora:      ${ok ? 'oportunidades ✓' : 'SIGUE MAL ✗'}`);
console.log(`integrity_check:       ${integridad[0]?.integrity_check ?? '?'}`);
console.log(`claves huérfanas:      ${huerfanas.length}`);
process.exit(ok && integridad[0]?.integrity_check === 'ok' ? 0 : 1);
