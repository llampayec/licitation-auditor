#!/usr/bin/env node
/** Lista los modelos que la cuenta de Groq tiene disponibles, para saber cuáles navegan. */
const k = process.env.GROQ_API_KEY ?? (await import('node:fs')).readFileSync('.env','utf8').match(/GROQ_API_KEY=(.+)/)?.[1]?.trim();
if (!k) { console.error('No encontré GROQ_API_KEY en el entorno ni en .env'); process.exit(1); }
const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${k}` } });
if (!r.ok) { console.error(`Groq respondió ${r.status}: ${(await r.text()).slice(0,200)}`); process.exit(1); }
const j = await r.json();
const ids = j.data.map((m) => m.id).sort();
console.log(`${ids.length} modelos disponibles:\n`);
for (const id of ids) console.log('  ' + id);
const agentes = ids.filter((i) => /compound|search|browse|agent/i.test(i));
console.log(`\nCon capacidad agéntica o de búsqueda: ${agentes.length ? agentes.join(', ') : 'NINGUNO'}`);
