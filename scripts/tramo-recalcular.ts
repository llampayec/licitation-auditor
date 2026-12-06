#!/usr/bin/env tsx
/**
 * Aplica el umbral de GBO a todas las oportunidades y guarda el tramo de cada una.
 *
 * Recalcula siempre, no sólo lo que está vacío, porque ése es el punto: cuando GBO mueva un corte
 * se cambia el número en core/postulaciones/engine/umbral.ts, se corre esto, y toda la base queda
 * consistente con la regla nueva. Informa cuántas cambiaron de tramo para que el efecto del cambio
 * sea visible en vez de silencioso.
 *
 * Uso:  npx tsx scripts/tramo-recalcular.ts
 */
import { cargarEntorno } from '@/lib/entorno';
import { db } from '@/lib/db';
import { NOMBRE_TRAMO, tramoDe, type Tramo } from '@/core/postulaciones/engine/umbral';

cargarEntorno();

const base = db();
const filas = base
  .prepare('SELECT id, region, valor_referencial, tramo FROM oportunidades')
  .all() as { id: string; region: string | null; valor_referencial: number | null; tramo: string | null }[];

const escribir = base.prepare('UPDATE oportunidades SET tramo = ? WHERE id = ?');
const cuenta = new Map<Tramo, number>();
const movidas: { id: string; de: string; a: Tramo }[] = [];

base.transaction(() => {
  for (const f of filas) {
    const tramo = tramoDe({ departamento: f.region, monto: f.valor_referencial });
    cuenta.set(tramo, (cuenta.get(tramo) ?? 0) + 1);
    if (f.tramo !== tramo) {
      if (f.tramo !== null) movidas.push({ id: f.id, de: f.tramo, a: tramo });
      escribir.run(tramo, f.id);
    }
  }
})();

const orden: Tramo[] = ['PRINCIPAL', 'COMPLEMENTARIO', 'FUERA_DE_SEGUIMIENTO', 'SIN_MONTO', 'SIN_UBICACION'];
console.log(`Clasificadas ${filas.length} oportunidades con el umbral de GBO.\n`);
for (const t of orden) {
  const n = cuenta.get(t) ?? 0;
  console.log(`  ${String(n).padStart(5)}  ${NOMBRE_TRAMO[t]}`);
}

if (movidas.length) {
  console.log(`\nCambiaron de tramo: ${movidas.length}`);
  for (const m of movidas.slice(0, 20)) console.log(`  ${m.id}  ${m.de} → ${m.a}`);
  if (movidas.length > 20) console.log(`  … y ${movidas.length - 20} más`);
}
