#!/usr/bin/env tsx
/**
 * Corre el lector de portales una sola vez y muestra qué devolvió cada uno.
 *
 * Es la única forma de saber si una URL sembrada sirve tal cual: una página puede responder 200
 * y no traer convocatorias porque las carga con JavaScript, o porque el listado vive en otra
 * dirección. Eso no se adivina, se mira.
 *
 * Uso:  npx tsx scripts/fuentes-web-probar.ts            (todos los portales activos)
 *       npx tsx scripts/fuentes-web-probar.ts UNGM       (solo los que contengan ese texto)
 *       npx tsx scripts/fuentes-web-probar.ts --sin-guardar
 */
import { db } from '@/lib/db';
import { fuentesActivas, leerFuente, textoDePagina } from '@/core/postulaciones/engine/fuentesWeb';
import { lectorReal } from '@/core/postulaciones/engine/lectorWeb';

const args = process.argv.slice(2);
const filtro = args.find((a) => !a.startsWith('--'))?.toUpperCase();
const guardar = !args.includes('--sin-guardar');

const base = db();
const lector = lectorReal();
const fuentes = fuentesActivas(base).filter((f) => !filtro || f.nombre.toUpperCase().includes(filtro));

console.log(`${fuentes.length} portales. Guardar lo hallado: ${guardar ? 'sí' : 'no'}.\n`);

for (const f of fuentes) {
  const t0 = Date.now();
  // Primero solo la página, para separar un portal que no responde de uno que no trae nada.
  let caracteres = 0;
  try {
    caracteres = textoDePagina(await lector.traer(f.url)).length;
  } catch (e) {
    console.log(`✗ ${f.nombre}\n    no se pudo abrir: ${(e as Error).message}\n`);
    continue;
  }

  if (!guardar) {
    console.log(`· ${f.nombre}\n    ${caracteres} caracteres de texto · ${((Date.now() - t0) / 1000).toFixed(1)}s\n`);
    continue;
  }

  const r = await leerFuente(base, f, lector, new Date().toISOString());
  const seg = ((Date.now() - t0) / 1000).toFixed(1);
  if (r.error) console.log(`✗ ${f.nombre}\n    ${r.error}\n`);
  else console.log(`${r.halladas ? '✓' : '·'} ${f.nombre}\n    ${caracteres} caracteres · ${r.halladas} convocatorias · ${r.nuevas} nuevas · ${seg}s\n`);
}

console.log('Un portal con muchos caracteres y cero convocatorias probablemente carga el listado');
console.log('con JavaScript, o el listado está en otra dirección. Eso se arregla cambiando la URL.');
