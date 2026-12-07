/**
 * Tipo de trabajo, sector y canal de la cartera: cómo quedan y qué se escribiría (Willy, 2026-12-07).
 *
 *   npx tsx scripts/clasificacion-cartera.ts            # ensayo: muestra y no escribe
 *   npx tsx scripts/clasificacion-cartera.ts --aplicar  # llena lo vacío y aplica lo que dice el Excel, con rastro en el historial
 *
 * Al abrir la base corre la migración 051 si falta. Lo mismo hace solo la pasada de 15 minutos
 * (`incorporacion.ts`); este script sirve para hacerlo en el acto y medirlo. Sin red.
 */
import { abrirBase } from '../lib/db';
import { completarClasificacion } from '../core/cartera/tipologia';

const db = abrirBase(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');
const aplicar = process.argv.includes('--aplicar');

const reparto = (titulo: string) => {
  console.log(`\n${titulo} (filas de procesos: todas / abiertas)`);
  for (const campo of ['familia', 'sector', 'canal'] as const) {
    const filas = db
      .prepare(`SELECT COALESCE(${campo}, '(vacío)') v, COUNT(*) n, SUM(cerrado_en IS NULL) a FROM procesos GROUP BY 1 ORDER BY 2 DESC`)
      .all() as { v: string; n: number; a: number }[];
    console.log(`  ${campo.padEnd(8)} ${filas.map((f) => `${f.v} ${f.n}/${f.a}`).join(' · ')}`);
  }
};

reparto('Antes');
const antes = (db.prepare('SELECT MAX(id) m FROM historial').get() as { m: number }).m;
let n = 0;
let detalle: { proceso_id: string; campo: string; valor_nuevo: string }[] = [];
try {
  db.transaction(() => {
    n = completarClasificacion(db);
    detalle = db.prepare('SELECT proceso_id, campo, valor_nuevo FROM historial WHERE id > ? ORDER BY proceso_id, campo').all(antes) as typeof detalle;
    reparto(aplicar ? 'Después' : 'Después (ensayo)');
    if (!aplicar) throw new Error('ENSAYO');
  })();
} catch (e) {
  if ((e as Error).message !== 'ENSAYO') throw e;
}

const porCampo = new Map<string, number>();
for (const d of detalle) porCampo.set(`${d.campo} = ${d.valor_nuevo}`, (porCampo.get(`${d.campo} = ${d.valor_nuevo}`) ?? 0) + 1);
console.log(`\n${n} campos ${aplicar ? 'escritos' : 'por escribir'} en ${new Set(detalle.map((d) => d.proceso_id)).size} procesos:`);
for (const [k, v] of [...porCampo].sort()) console.log(`  ${k}: ${v}`);
if (!aplicar) console.log('\nEnsayo: nada escrito. Con --aplicar se escribe.');
