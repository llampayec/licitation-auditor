#!/usr/bin/env tsx
/**
 * Qué cambiaría si lo detectado se clasificara con `clasificacion.ts` (sin red, no escribe nada).
 *
 * Compara el tramo guardado en `oportunidades.tramo` con el que da el clasificador único, lista
 * cada fila que cambia y reparte rol, sector y vigencia. Sirve para decidir el recálculo antes de
 * hacerlo.
 *
 * La vigencia sale acá sin la señal de cierre, que vive en el registro OCDS y no se guarda: es la
 * vigencia por edad y por presentación conocida, una cota. Con la señal, parte de las «vigentes
 * probables» pasarían a «cerradas» (evidencia §6).
 *
 *   npx tsx scripts/clasificacion-comparar.ts [AAAA-MM-DD]
 */
import { cargarEntorno } from '@/lib/entorno';

cargarEntorno();
const { db } = await import('@/lib/db');
const { clasificar } = await import('@/core/postulaciones/engine/clasificacion');

const hoy = process.argv[2] ?? new Date().toISOString().slice(0, 10);

const filas = db()
  .prepare(
    `SELECT nomenclatura, entidad, objeto, categoria, region, valor_referencial, publicada_en, presentacion, tramo
     FROM oportunidades`,
  )
  .all() as {
  nomenclatura: string | null; entidad: string | null; objeto: string | null; categoria: string | null;
  region: string | null; valor_referencial: number | null; publicada_en: string | null; presentacion: string | null;
  tramo: string | null;
}[];

const cuenta = (xs: string[]) =>
  [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
const mostrar = (titulo: string, xs: string[]) => {
  console.log(`\n${titulo}`);
  for (const [k, n] of cuenta(xs)) console.log(`  ${String(n).padStart(5)}  ${k}`);
};

const res = filas.map((f) => ({
  f,
  c: clasificar(
    {
      departamento: f.region, entidad: f.entidad, objeto: f.objeto, categoria: f.categoria, monto: f.valor_referencial,
      senal: null, publicada_en: f.publicada_en, presentacion: f.presentacion,
    },
    hoy,
  ),
}));

console.log(`${filas.length} filas en oportunidades (con obras y con cerradas), clasificadas al ${hoy}.`);

const cambian = res.filter(({ f, c }) => f.tramo !== c.tramo);
mostrar('Tramo: guardado → nuevo (sólo las que cambian)', cambian.map(({ f, c }) => `${f.tramo ?? '(vacío)'} → ${c.tramo}`));
console.log('');
for (const { f, c } of cambian) {
  console.log(`  ${(f.nomenclatura ?? 's/código').padEnd(40)} ${String(f.tramo).padEnd(20)} → ${c.tramo.padEnd(20)} S/ ${Number(f.valor_referencial ?? 0).toLocaleString('es-PE').padStart(14)}  ${(f.entidad ?? '').slice(0, 50)}`);
  console.log(`  ${''.padEnd(40)} ${c.razones.tramo}`);
}

mostrar('Tramo nuevo', res.map(({ c }) => c.tramo));
mostrar('Rol', res.map(({ c }) => c.rol));
mostrar('Sector', res.map(({ c }) => c.sector ?? '(sin sector: obras en general)'));
mostrar('Vigencia, sin señal de cierre', res.map(({ c }) => c.vigencia));
mostrar('Radar principal, por rol y vigencia', res.filter(({ c }) => c.tramo === 'PRINCIPAL').map(({ c }) => `${c.rol} · ${c.vigencia}`));
