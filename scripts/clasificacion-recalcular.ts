#!/usr/bin/env tsx
/**
 * Recalcula la clasificación guardada de todas las oportunidades: tramo, rol, sector y vigencia.
 *
 * Dos pasos. Primero aplica las reglas de `clasificacion.ts` a lo que ya está en la base, sin red.
 * Después, salvo con --sin-red, consulta el registro OCDS de cada fila abierta para leer la señal
 * de cierre y las fechas del cronograma, y vuelve a clasificar. La corrida diaria hace lo mismo de a poco; esto es para la
 * primera vez o para después de cambiar una regla.
 *
 * Respaldar antes: npm run respaldo:github.
 *
 *   npx tsx scripts/clasificacion-recalcular.ts             (con red: una consulta por fila abierta)
 *   npx tsx scripts/clasificacion-recalcular.ts --sin-red
 */
import { cargarEntorno } from '@/lib/entorno';

cargarEntorno();
const { db } = await import('@/lib/db');
const { ClienteOcds } = await import('@/core/cartera/ocds/client');
const { reclasificar, revisarRegistros } = await import('@/core/postulaciones/engine/reclasificacion');

const base = db();
const hoy = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10); // fecha de Lima

const mostrarMovimientos = (r: ReturnType<typeof reclasificar>) => {
  console.log(`  ${r.cambiadas} de ${r.filas} filas cambiaron.`);
  for (const [campo, pares] of Object.entries(r.movimientos)) {
    const lista = Object.entries(pares).sort((a, b) => b[1] - a[1]);
    if (lista.length === 0) continue;
    console.log(`  ${campo}:`);
    for (const [par, n] of lista.slice(0, 12)) console.log(`    ${String(n).padStart(5)}  ${par}`);
    if (lista.length > 12) console.log(`    … y ${lista.length - 12} pares más`);
  }
};

console.log(`1. Reglas aplicadas a lo guardado, al ${hoy} (sin red):`);
mostrarMovimientos(reclasificar(base, hoy));

if (!process.argv.includes('--sin-red')) {
  console.log('\n2. Señal de cierre y fechas del cronograma, del registro OCDS de cada fila abierta:');
  const r = await revisarRegistros(base, new ClienteOcds(), {
    hoy,
    maximo: Number.POSITIVE_INFINITY,
    cadaDias: 0,
    cadaDiasPrincipal: 0,
    alAvanzar: (i, total) => {
      if (i % 100 === 0) console.log(`  ${i} de ${total}…`);
    },
  });
  console.log(`  Consultadas ${r.consultadas}, con señal de cierre ${r.cerradas}, con fechas nuevas ${r.con_fechas_nuevas}, errores ${r.errores}.`);
}

const reparto = base
  .prepare(
    `SELECT tramo, vigencia, rol, COUNT(*) n FROM oportunidades
     GROUP BY tramo, vigencia, rol ORDER BY tramo, vigencia, rol`,
  )
  .all() as { tramo: string; vigencia: string; rol: string; n: number }[];
console.log('\nReparto final (filas, con obras y con cerradas):');
for (const f of reparto) console.log(`  ${String(f.n).padStart(5)}  ${f.tramo.padEnd(21)} ${f.vigencia.padEnd(17)} ${f.rol}`);
