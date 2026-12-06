#!/usr/bin/env tsx
/**
 * Cuántos de los códigos de un radar de GBO tiene el sistema, y dónde.
 *
 * El radar de Johvany es la única referencia externa de la detección. Esto cruza sus códigos del
 * SEACE contra la base: si los detectó el barrido (`oportunidades`), si sólo están en la cartera
 * (`procesos`, que el barrido salta a propósito para no duplicar), o si faltan. Compara por raíz
 * normalizada además de por código exacto, porque una reconvocatoria (-1 → -2) es el mismo proceso.
 *
 * No cambia nada. No sale a la red.
 *
 * Uso:  npx tsx scripts/radar-cobertura.ts [docs/criterio/radar_2026-11-19_codigos.txt]
 */
import { readFileSync } from 'node:fs';
import { cargarEntorno } from '@/lib/entorno';
import { db } from '@/lib/db';
import { raizNomenclatura } from '@/core/cartera/engine/lifecycle';

cargarEntorno();

const archivo = process.argv[2] ?? 'docs/criterio/radar_2026-11-19_codigos.txt';
const clave = (s: string | null) => (s ?? '').toUpperCase().replace(/[\s._/-]/g, '');
const base = db();

type Op = { nomenclatura: string; tramo: string | null; publicada_en: string | null; estado: string };
const ops = base.prepare('SELECT nomenclatura, tramo, publicada_en, estado FROM oportunidades WHERE nomenclatura IS NOT NULL').all() as Op[];
const procs = base.prepare('SELECT nomenclatura FROM procesos WHERE nomenclatura IS NOT NULL').all() as { nomenclatura: string }[];

const opExacta = new Map(ops.map((o) => [clave(o.nomenclatura), o]));
const opRaiz = new Map(ops.map((o) => [clave(raizNomenclatura(o.nomenclatura)), o]));
const enCartera = new Set(procs.flatMap((p) => [clave(p.nomenclatura), clave(raizNomenclatura(p.nomenclatura))]));

const cuenta = new Map<string, Map<string, number>>();
for (const linea of readFileSync(archivo, 'utf8').split('\n')) {
  if (!linea.trim() || linea.startsWith('#')) continue;
  const [seccion, codigo] = linea.split('|') as [string, string];
  const exacta = opExacta.get(clave(codigo));
  const porRaiz = opRaiz.get(clave(raizNomenclatura(codigo)));
  const donde = exacta
    ? 'detectada'
    : porRaiz
      ? 'detectada (otra llamada)'
      : enCartera.has(clave(codigo)) || enCartera.has(clave(raizNomenclatura(codigo)))
        ? 'sólo en la cartera'
        : 'FALTA';
  const o = exacta ?? porRaiz;
  console.log(`${seccion.padEnd(8)} ${codigo.padEnd(40)} ${donde}${o ? ` · ${o.tramo ?? 'sin tramo'} · publicada ${o.publicada_en ?? '?'}${porRaiz && !exacta ? ` · como ${o.nomenclatura}` : ''}` : ''}`);
  const porSeccion = cuenta.get(seccion) ?? new Map<string, number>();
  porSeccion.set(donde, (porSeccion.get(donde) ?? 0) + 1);
  cuenta.set(seccion, porSeccion);
}

console.log('\nResumen por sección:');
for (const [s, m] of cuenta) console.log(`  ${s.padEnd(8)} ${[...m].map(([k, v]) => `${k}: ${v}`).join(' · ')}`);
