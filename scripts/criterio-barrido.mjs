#!/usr/bin/env node
/**
 * Objetivo A: que el sistema entregue lo mismo que Johvany busca a mano.
 *
 * Corre el criterio de GBO (docs/criterio/prompt_gbo.md) con un modelo que navega y pide la salida
 * como filas, no como informe. Acotado a un sector para que sea comparable y barato.
 *
 * La pregunta que contesta es una sola: ¿las filas que devuelve son las mismas que él encuentra?
 *
 * Uso: node scripts/criterio-barrido.mjs [sector] [dias]
 *   node scripts/criterio-barrido.mjs carreteras 30
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const K = process.env.ANTHROPIC_API_KEY ?? readFileSync('.env', 'utf8').match(/ANTHROPIC_API_KEY=(.+)/)?.[1]?.trim();
if (!K) { console.error('Falta ANTHROPIC_API_KEY'); process.exit(1); }
const MODELO = process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5';
const SECTOR = process.argv[2] ?? 'carreteras';
const DIAS = Number(process.argv[3]) || 30;

const criterio = readFileSync('docs/criterio/prompt_gbo.md', 'utf8');

const tarea = `${criterio}

---

ACOTACIÓN DE ESTA CORRIDA. Aplicá el criterio de arriba únicamente al sector **${SECTOR}**, y solo a
convocatorias publicadas en los últimos ${DIAS} días o cuya presentación de ofertas siga siendo futura.
Priorizá consultoría y supervisión sobre ejecución, como manda el criterio.

Buscá en las fuentes oficiales. No inventes ningún dato: si no lo viste en una página, va como null.

Respondé ÚNICAMENTE con un objeto JSON, sin texto alrededor:
{
  "fuentes_consultadas": [{"nombre": "...", "url": "...", "cargo": true}],
  "filas": [{
    "nombre_corto": "...", "codigo": "...", "entidad": "...", "ubicacion": "...",
    "sector": "...", "rol": "CONSULTORIA|EJECUCION",
    "monto_servicio": null, "moneda": "PEN",
    "convocatoria": null, "integracion": null, "presentacion": null, "hora_presentacion": null,
    "derecho_participacion": null, "estado": "...",
    "veredicto": "GO|REVISAR|NO_GO", "razon_veredicto": "...",
    "urgencia": "URGENTE|PROXIMO|PLANIFICAR|VENCIDA|SIN_FECHA",
    "enlace": "...", "confianza": "ALTA|MEDIA|BAJA"
  }],
  "no_encontrado": ["qué buscaste y no apareció"]
}`;

console.log(`Barrido de «${SECTOR}», últimos ${DIAS} días, con ${MODELO}…\n`);
const r = await fetch('https://api.anthropic.com/v1/messages', {
  method: 'POST',
  headers: { 'x-api-key': K, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
  body: JSON.stringify({
    model: MODELO,
    max_tokens: 16000,
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 25 }],
    messages: [{ role: 'user', content: tarea }],
  }),
});
if (!r.ok) { console.error(`La API respondió ${r.status}: ${(await r.text()).slice(0, 400)}`); process.exit(1); }
const j = await r.json();

const busquedas = j.content.filter((b) => b.type === 'server_tool_use').length;
const texto = j.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
const m = texto.match(/\{[\s\S]*\}/);
if (!m) { console.error(`No devolvió JSON:\n${texto.slice(0, 600)}`); process.exit(1); }
const res = JSON.parse(m[0]);

mkdirSync('data/criterio', { recursive: true });
const destino = `data/criterio/barrido-${SECTOR}-${new Date().toISOString().slice(0, 10)}.json`;
writeFileSync(destino, JSON.stringify(res, null, 1));

const u = (k) => res.filas.filter((f) => f.urgencia === k).length;
console.log(`  búsquedas web: ${busquedas} · tokens: ${j.usage.input_tokens} entrada / ${j.usage.output_tokens} salida`);
console.log(`  fuentes que cargaron: ${(res.fuentes_consultadas ?? []).filter((f) => f.cargo).length} de ${(res.fuentes_consultadas ?? []).length}`);
console.log(`  filas: ${res.filas.length}  ·  GO ${res.filas.filter((f) => f.veredicto === 'GO').length} · REVISAR ${res.filas.filter((f) => f.veredicto === 'REVISAR').length} · NO_GO ${res.filas.filter((f) => f.veredicto === 'NO_GO').length}`);
console.log(`  urgencia: URGENTE ${u('URGENTE')} · PRÓXIMO ${u('PROXIMO')} · PLANIFICAR ${u('PLANIFICAR')} · sin fecha ${u('SIN_FECHA')}`);
console.log(`  con fecha de presentación: ${res.filas.filter((f) => f.presentacion).length} de ${res.filas.length}`);
console.log(`\n  guardado en ${destino}\n`);
for (const f of res.filas.slice(0, 12)) {
  console.log(`  [${f.veredicto}/${f.urgencia}] ${f.codigo ?? 's/código'} · ${String(f.nombre_corto).slice(0, 56)}`);
  console.log(`      ${f.entidad ?? ''} · ${f.monto_servicio ?? 's/monto'} · presentación ${f.presentacion ?? '—'} · confianza ${f.confianza}`);
}
if (res.no_encontrado?.length) console.log(`\n  No encontró: ${res.no_encontrado.join(' · ')}`);
