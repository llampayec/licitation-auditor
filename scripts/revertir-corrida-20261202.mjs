#!/usr/bin/env node
/**
 * Revierte el daño de la primera corrida diaria (EJEC-20261202-1809-3XH0) y deja las fechas
 * en disputa marcadas para que una persona decida.
 *
 * Qué revierte, y solo eso:
 *   - `objeto` donde la fuente pisó texto limpio con su codificación rota.
 *   - `tipo` donde la fuente pisó la categoría de negocio con el tipo de procedimiento.
 *   - `valor_referencial` donde la fuente escribió 0 sobre un monto real.
 *   - los hitos que la corrida marcó DIFERENCIA, es decir, fechas puestas por una persona.
 *
 * Qué NO toca, porque la corrida hizo bien: los hitos que creó donde no había ninguno, los que
 * confirmó con el mismo valor, los montos que rellenó donde faltaban, el avance de los pasos, y
 * el historial y la ejecución, que son la auditoría de lo ocurrido.
 *
 * Los valores originales salen del respaldo anterior a la corrida, no del historial, para
 * recuperar también la procedencia y el estado de cada hito.
 *
 * Uso:
 *   node scripts/revertir-corrida-20261202.mjs              → informe, no escribe nada
 *   node scripts/revertir-corrida-20261202.mjs --aplicar    → aplica
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';

const EJEC = 'EJEC-20261202-1809-3XH0';
const RESPALDO = 'respaldos/licitation-auditor-2026-12-02.db.gz';
const aplicar = process.argv.includes('--aplicar');

if (!existsSync(RESPALDO)) { console.error(`Falta el respaldo previo: ${RESPALDO}`); process.exit(1); }
const tmp = join(mkdtempSync(join(tmpdir(), 'rev-')), 'antes.db');
execFileSync('sh', ['-c', `gunzip -c ${RESPALDO} > ${tmp}`]);

const db = new Database(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');
const antes = new Database(tmp, { readonly: true });

if (antes.prepare('SELECT COUNT(*) n FROM ejecuciones').get().n !== 0) {
  console.error('El respaldo no es anterior a la corrida. Abortando.'); process.exit(1);
}

const plan = { objeto: [], tipo: [], valor: [], hitos: [] };

for (const p of db.prepare('SELECT id, objeto, tipo, valor_referencial FROM procesos').all()) {
  const v = antes.prepare('SELECT objeto, tipo, valor_referencial FROM procesos WHERE id = ?').get(p.id);
  if (!v) continue;
  if (p.objeto !== v.objeto && String(p.objeto ?? '').includes('¿')) plan.objeto.push({ id: p.id, de: p.objeto, a: v.objeto });
  if (p.tipo !== v.tipo && v.tipo) plan.tipo.push({ id: p.id, de: p.tipo, a: v.tipo });
  if (Number(p.valor_referencial) === 0 && Number(v.valor_referencial) > 0) plan.valor.push({ id: p.id, de: p.valor_referencial, a: v.valor_referencial });
}

for (const h of db.prepare(`SELECT proceso_id, campo, valor_anterior, valor_nuevo FROM historial WHERE ejecucion_id = ? AND tipo = 'DIFERENCIA' AND campo LIKE 'hito.%'`).all(EJEC)) {
  const tipo = h.campo.slice(5);
  const orig = antes.prepare('SELECT fecha, hora, valor_texto, fuente, estado_dato, confirmado_en FROM hitos WHERE proceso_id = ? AND tipo = ?').get(h.proceso_id, tipo);
  if (!orig) continue;
  plan.hitos.push({ proceso: h.proceso_id, tipo, equipo: h.valor_anterior, fuente_abierta: h.valor_nuevo, orig });
}

console.log(`\n== Reversión de ${EJEC} ==\n`);
console.log(`  objeto pisado con codificación rota : ${plan.objeto.length}`);
console.log(`  tipo pisado con el del procedimiento: ${plan.tipo.length}`);
console.log(`  monto puesto en 0 sobre uno real    : ${plan.valor.length}`);
console.log(`  fechas del equipo reemplazadas      : ${plan.hitos.length}`);
for (const v of plan.valor) console.log(`      ${v.id}: ${v.de} → ${v.a}`);
console.log(`\n  Las ${plan.hitos.length} fechas vuelven al valor del equipo y su proceso queda marcado para revisión`);
console.log(`  con las dos versiones a la vista. Ninguna se decide sola.\n`);

if (!aplicar) { console.log('  Informe únicamente. Volvé a correr con --aplicar para escribir.\n'); process.exit(0); }

const ahora = new Date().toISOString();
const hist = db.prepare(`INSERT INTO historial (fecha, autor, proceso_id, campo, valor_anterior, valor_nuevo, tipo) VALUES (?, 'reversion', ?, ?, ?, ?, 'CAMBIO')`);

db.transaction(() => {
  for (const x of plan.objeto) { db.prepare('UPDATE procesos SET objeto = ? WHERE id = ?').run(x.a, x.id); hist.run(ahora, x.id, 'objeto', x.de, x.a); }
  for (const x of plan.tipo)   { db.prepare('UPDATE procesos SET tipo = ? WHERE id = ?').run(x.a, x.id);   hist.run(ahora, x.id, 'tipo', x.de, x.a); }
  for (const x of plan.valor)  { db.prepare('UPDATE procesos SET valor_referencial = ? WHERE id = ?').run(x.a, x.id); hist.run(ahora, x.id, 'valor_referencial', String(x.de), String(x.a)); }
  for (const x of plan.hitos) {
    db.prepare(`UPDATE hitos SET fecha = ?, hora = ?, valor_texto = ?, fuente = ?, estado_dato = ?, confirmado_en = ? WHERE proceso_id = ? AND tipo = ?`)
      .run(x.orig.fecha, x.orig.hora, x.orig.valor_texto, x.orig.fuente, x.orig.estado_dato, x.orig.confirmado_en, x.proceso, x.tipo);
    hist.run(ahora, x.proceso, `hito.${x.tipo}`, x.fuente_abierta, x.equipo);
    db.prepare(`UPDATE procesos SET revision_pendiente = 1, motivo_revision = ? WHERE id = ?`)
      .run(`${x.tipo}: el registro del equipo dice ${x.equipo} y los datos abiertos ${x.fuente_abierta}. Confirmar en el SEACE cuál vale.`, x.proceso);
  }
}) ();

console.log('  Aplicado. Cada cambio quedó en el historial con autor «reversion».\n');
