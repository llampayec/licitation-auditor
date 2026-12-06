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
import { cargarEntorno } from '@/lib/entorno';
import { db } from '@/lib/db';
import { fuentesActivas, leerFuente, textoDePagina } from '@/core/postulaciones/engine/fuentesWeb';
import { lectorReal } from '@/core/postulaciones/engine/lectorWeb';
import { configIA } from '@/core/qc/ia/cliente';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

cargarEntorno();

const args = process.argv.slice(2);
const filtro = args.find((a) => !a.startsWith('--'))?.toUpperCase();
const guardar = !args.includes('--sin-guardar');
// Un cero puede ser «la página no trae convocatorias» o «el modelo no las vio». Son problemas
// distintos y solo se distinguen mirando el texto, así que se guarda siempre.
const CARPETA = './data/fuentes-web';

const base = db();
const lector = lectorReal();
mkdirSync(CARPETA, { recursive: true });
const fuentes = fuentesActivas(base).filter((f) => !filtro || f.nombre.toUpperCase().includes(filtro));

const cfg = configIA();
console.log(`${fuentes.length} portales · modelo: ${cfg.proveedor} (${cfg.modelo}) · guardar: ${guardar ? 'sí' : 'no'}`);
if (cfg.proveedor === 'simulado') {
  console.log('\nEl proveedor es «simulado»: no hay con qué extraer. Revisá AI_PROVIDER y la clave en .env.\n');
  process.exit(1);
}
console.log('');

for (const f of fuentes) {
  const t0 = Date.now();
  // Primero solo la página, para separar un portal que no responde de uno que no trae nada.
  let caracteres = 0;
  try {
    const texto = textoDePagina(await lector.traer(f.url));
    caracteres = texto.length;
    writeFileSync(path.join(CARPETA, `${f.nombre.replace(/[^\w]+/g, '_').slice(0, 50)}.txt`), texto);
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
  else {
    console.log(`${r.halladas ? '✓' : '·'} ${f.nombre}\n    ${caracteres} caracteres · ${r.halladas} convocatorias · ${r.nuevas} nuevas · ${seg}s`);
    const m = base
      .prepare("SELECT objeto, valor_referencial v FROM oportunidades WHERE fuente = ? ORDER BY id DESC LIMIT 2")
      .all(f.clase) as { objeto: string; v: number | null }[];
    for (const x of m) console.log(`      · ${x.objeto.replace(/\s+/g, ' ').slice(0, 90)}${x.v ? `  S/ ${x.v.toLocaleString('es-PE')}` : ''}`);
    console.log('');
  }
}

await lector.cerrar?.();

console.log(`El texto de cada portal quedó en ${CARPETA}. Ahí se ve si la página traía`);
console.log('convocatorias y el modelo no las vio, o si directamente no había nada que leer.');
