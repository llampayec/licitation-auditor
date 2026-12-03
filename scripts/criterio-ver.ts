#!/usr/bin/env tsx
/** Aplica el criterio de GBO a las oportunidades detectadas y muestra cómo las reparte. */
import { db } from '@/lib/db';
import { juzgar } from '@/core/postulaciones/engine/criterio';

const filas = db()
  .prepare('SELECT nomenclatura, entidad, objeto, categoria, valor_referencial AS valor FROM oportunidades')
  .all() as { nomenclatura: string | null; entidad: string | null; objeto: string | null; categoria: string | null; valor: number | null }[];

const cuenta = <T extends string>(xs: T[]) =>
  [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>())].sort((a, b) => b[1] - a[1]);

const juicios = filas.map((f) => ({ f, j: juzgar(f) }));

console.log(`\n${filas.length} oportunidades detectadas\n`);
console.log('Radar:');
for (const [k, n] of cuenta(juicios.map((x) => x.j.radar))) console.log(`  ${String(k).padEnd(16)} ${n}`);
console.log('\nRol:');
for (const [k, n] of cuenta(juicios.map((x) => x.j.rol))) console.log(`  ${String(k).padEnd(16)} ${n}`);
console.log('\nSector:');
for (const [k, n] of cuenta(juicios.map((x) => x.j.sector ?? '(sin sector)'))) console.log(`  ${String(k).padEnd(36)} ${n}`);

const foco = juicios.filter((x) => x.j.radar === 'PRINCIPAL' && x.j.rol === 'CONSULTORIA');
console.log(`\n>> Radar principal + consultoría: ${foco.length}  (es la lista que vería Mónica)\n`);
for (const { f, j } of foco.slice(0, 15))
  console.log(`  [${j.sector ?? 'sin sector'}] ${f.nomenclatura ?? 's/código'} · S/ ${Number(f.valor).toLocaleString('es-PE')}\n      ${String(f.objeto).slice(0, 86)}`);

const limaInferida = juicios.filter((x) => x.j.lima);
console.log(`\nTomadas por limeñas (inferido del nombre de la entidad): ${limaInferida.length}`);
for (const { f } of limaInferida.slice(0, 8)) console.log(`  ${f.entidad}`);
