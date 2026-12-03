#!/usr/bin/env node
/**
 * ¿El barrido se está truncando?
 *
 * buscarOportunidades pide páginas de 50 con un tope de 40, o sea 2.000 resultados por mes y
 * por categoría. Si la API reporta más páginas que el tope, todo lo que sigue se descarta sin
 * aviso, y el corte es sistemático. Este script solo pregunta cuántas páginas hay.
 *
 * Uso:  node scripts/barrido-tope.mjs
 */
const API = 'https://contratacionesabiertas.oece.gob.pe/api/v1';
const TOPE = 40;
const meses = ['2026-10', '2026-11', '2026-12'];
const categorias = ['services', 'works'];

console.log(`Tope actual: ${TOPE} páginas de 50 = ${TOPE * 50} resultados por mes y categoría.\n`);
let trunca = false;

for (const mes of meses) {
  const [year, month] = mes.split('-');
  for (const category of categorias) {
    const u = `${API}/search?year=${year}&month=${Number(month)}&category=${category}&page=1&paginateBy=50`;
    try {
      const r = await fetch(u);
      if (!r.ok) { console.log(`${mes} ${category.padEnd(9)} HTTP ${r.status}`); continue; }
      const j = await r.json();
      const n = j.pagination?.num_pages ?? 0;
      const total = j.pagination?.total_results ?? n * 50;
      const malo = n > TOPE;
      if (malo) trunca = true;
      console.log(
        `${mes} ${category.padEnd(9)} ${String(n).padStart(4)} páginas · ${String(total).padStart(6)} resultados` +
          (malo ? `  <-- SE PIERDEN ~${(n - TOPE) * 50}` : ''),
      );
    } catch (e) {
      console.log(`${mes} ${category.padEnd(9)} error: ${e.message}`);
    }
  }
}

console.log(
  trunca
    ? '\nEl barrido se trunca. El tope de 40 páginas explica parte del hueco contra el radar.'
    : '\nNingún mes supera el tope. El hueco contra el radar viene de otro lado.',
);
