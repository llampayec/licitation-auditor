#!/usr/bin/env node
/**
 * Prueba del criterio de GBO sobre las oportunidades detectadas, con un modelo de Groq.
 *
 * Mide una sola cosa: si el modelo clasifica como el sistema donde el sistema ya clasificó. Sobre
 * las que tienen `linea_sugerida` la respuesta se puede verificar; si acierta ahí, su juicio sobre
 * las que están sin clasificar vale algo. Si no acierta, no.
 *
 * No navega ni inventa datos: solo lee el objeto y la entidad que ya tenemos y emite un juicio.
 *
 * Uso: node scripts/criterio-prueba.mjs [limite]
 */
import { readFileSync } from 'node:fs';
import Database from 'better-sqlite3';

const K = process.env.GROQ_API_KEY ?? readFileSync('.env', 'utf8').match(/GROQ_API_KEY=(.+)/)?.[1]?.trim();
const MODELO = process.env.GROQ_MODEL ?? 'openai/gpt-oss-120b';
const LIMITE = Number(process.argv[2]) || 132;

const db = new Database(process.env.DATABASE_PATH ?? './data/licitation-auditor.db', { readonly: true });
const filas = db.prepare(
  `SELECT id, nomenclatura, entidad, objeto, tipo, categoria, valor_referencial, linea_sugerida
     FROM oportunidades WHERE valor_referencial > 900000 ORDER BY valor_referencial DESC LIMIT ?`,
).all(LIMITE);

const SISTEMA = `Clasificás convocatorias públicas del Perú para GBO Ingenieros, una consultora que
SUPERVISA obras y elabora EXPEDIENTES TÉCNICOS. No ejecuta obra.

Para cada convocatoria devolvé:
- linea: CARRETERAS | COLEGIOS | HOSPITALES | SANEAMIENTO | ENERGIA | SUELOS | OTRO
- rol: CONSULTORIA (supervisión, expediente técnico, estudios) | EJECUCION (construir la obra)
- veredicto: GO (encaja con lo que GBO hace) | REVISAR (podría, hay que mirarlo) | NO_GO (no es su negocio)
- razon: una línea, en castellano, basada ÚNICAMENTE en el objeto y la entidad que se te dan.

No inventes datos que no estén en el texto. Respondé solo con un arreglo JSON:
[{"id":"...","linea":"...","rol":"...","veredicto":"...","razon":"..."}]`;

const lotes = [];
for (let i = 0; i < filas.length; i += 20) lotes.push(filas.slice(i, i + 20));

const salida = [];
for (const [n, lote] of lotes.entries()) {
  process.stdout.write(`lote ${n + 1}/${lotes.length}… `);
  const entrada = lote.map((f) => ({ id: f.id, entidad: f.entidad, objeto: (f.objeto ?? '').slice(0, 260), tipo: f.tipo, categoria: f.categoria }));
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODELO,
      temperature: 0,
      messages: [{ role: 'system', content: SISTEMA }, { role: 'user', content: JSON.stringify(entrada) }],
    }),
  });
  if (!r.ok) { console.error(`\nGroq respondió ${r.status}: ${(await r.text()).slice(0, 300)}`); process.exit(1); }
  const txt = (await r.json()).choices[0].message.content;
  const m = txt.match(/\[[\s\S]*\]/);
  if (!m) { console.error(`\nNo devolvió JSON:\n${txt.slice(0, 300)}`); continue; }
  salida.push(...JSON.parse(m[0]));
  console.log('ok');
}

const porId = new Map(filas.map((f) => [f.id, f]));
let conocidas = 0, aciertos = 0;
const cuenta = { GO: 0, REVISAR: 0, NO_GO: 0 };
const rol = { CONSULTORIA: 0, EJECUCION: 0 };
for (const s of salida) {
  const f = porId.get(s.id);
  if (!f) continue;
  cuenta[s.veredicto] = (cuenta[s.veredicto] ?? 0) + 1;
  rol[s.rol] = (rol[s.rol] ?? 0) + 1;
  if (f.linea_sugerida) { conocidas++; if (String(f.linea_sugerida).toUpperCase() === String(s.linea).toUpperCase()) aciertos++; }
}

console.log(`\n== ${salida.length} convocatorias clasificadas con ${MODELO} ==\n`);
console.log(`  Coincide con la línea que el sistema ya había asignado: ${aciertos} de ${conocidas}`);
console.log(`  Rol:       consultoría ${rol.CONSULTORIA ?? 0} · ejecución ${rol.EJECUCION ?? 0}`);
console.log(`  Veredicto: GO ${cuenta.GO ?? 0} · REVISAR ${cuenta.REVISAR ?? 0} · NO_GO ${cuenta.NO_GO ?? 0}\n`);
console.log('  Discrepancias con la clasificación existente:');
for (const s of salida) {
  const f = porId.get(s.id);
  if (f?.linea_sugerida && String(f.linea_sugerida).toUpperCase() !== String(s.linea).toUpperCase())
    console.log(`    ${s.id}  sistema=${f.linea_sugerida}  modelo=${s.linea}  — ${String(f.objeto).slice(0, 70)}`);
}
console.log('\n  Muestra de los GO:');
for (const s of salida.filter((x) => x.veredicto === 'GO').slice(0, 8))
  console.log(`    [${s.linea}/${s.rol}] ${String(porId.get(s.id)?.objeto).slice(0, 62)}\n        ${s.razon}`);
