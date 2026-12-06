#!/usr/bin/env tsx
/**
 * Rellena el departamento de las oportunidades que no lo tienen.
 *
 * Se guarda en la columna `region` porque en el habla peruana —y en el prompt de GBO, que dice
 * «región Lima»— región y departamento son lo mismo. El campo del OCDS que se llama `region` no lo
 * es: ése trae la provincia. La distinción está explicada en core/postulaciones/engine/ubicacion.ts.
 *
 * El umbral de GBO separa Lima del resto del país, así que sin región no hay umbral que aplicar. El
 * dato no viaja en /search —la consulta del barrido— sino en /record, de modo que cuesta una llamada
 * por convocatoria. Eso es trivial en régimen, donde entran decenas por día, y es un lote largo una
 * sola vez para lo que ya está guardado.
 *
 * Sólo toca las filas sin región, así que repetirlo es inofensivo y sirve igual como carga inicial
 * y como repaso. Se puede interrumpir y retomar: lo escrito queda escrito.
 *
 * Uso:  npx tsx scripts/ubicacion-rellenar.ts            (todas las que falten)
 *       npx tsx scripts/ubicacion-rellenar.ts 50         (sólo las primeras 50, para probar)
 */
import { cargarEntorno } from '@/lib/entorno';
import { db } from '@/lib/db';
import { ClienteOcds } from '@/core/cartera/ocds/client';
import { reclasificar } from '@/core/postulaciones/engine/reclasificacion';
import { departamentoDeConvocante } from '@/core/postulaciones/engine/ubicacion';

cargarEntorno();

const tope = Number(process.argv[2]) || Number.POSITIVE_INFINITY;
const base = db();
const cliente = new ClienteOcds({ pausaMs: 400 });

const hoy = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const pendientes = base
  .prepare(
    `SELECT id, ocid, nomenclatura FROM oportunidades
      WHERE (region IS NULL OR region = '') AND ocid LIKE 'ocds-%'
      ORDER BY detectada_en DESC`,
  )
  .all() as { id: string; ocid: string; nomenclatura: string | null }[];

const lote = pendientes.slice(0, tope === Number.POSITIVE_INFINITY ? undefined : tope);
console.log(`Sin departamento: ${pendientes.length}. Se van a leer ${lote.length}.\n`);

const escribir = base.prepare('UPDATE oportunidades SET region = ? WHERE id = ?');
const cuenta = new Map<string, number>();
let leidas = 0;
let sinDato = 0;
let fallidas = 0;

for (const [i, o] of lote.entries()) {
  const marca = `${String(i + 1).padStart(4)}/${lote.length}  ${o.nomenclatura ?? o.ocid}`;
  try {
    const r = await cliente.obtenerRecord(o.ocid);
    const c = r.records?.[0]?.compiledRelease;
    if (!c) {
      fallidas++;
      console.log(`${marca} · el registro vino vacío`);
      continue;
    }
    const region = departamentoDeConvocante(c);
    if (!region) {
      sinDato++;
      console.log(`${marca} · el registro no trae departamento`);
      continue;
    }
    escribir.run(region, o.id);
    reclasificar(base, hoy, [o.id]); // el tramo depende del departamento
    leidas++;
    cuenta.set(region, (cuenta.get(region) ?? 0) + 1);
    if ((i + 1) % 25 === 0) console.log(`${marca} · ${region}   [${leidas} escritas]`);
  } catch (e) {
    fallidas++;
    console.log(`${marca} · error: ${(e as Error).message}`);
  }
}

console.log('\n' + '-'.repeat(60));
console.log(`Departamento escrito:  ${leidas}`);
console.log(`Sin dato en el registro: ${sinDato}`);
console.log(`Fallidas:              ${fallidas}`);
if (cuenta.size) {
  console.log('\nReparto:');
  [...cuenta.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .forEach(([r, n]) => console.log(`  ${String(n).padStart(5)}  ${r}`));
}
const faltan = (base.prepare(`SELECT COUNT(*) n FROM oportunidades WHERE region IS NULL OR region = ''`).get() as { n: number }).n;
console.log(`\nQuedan sin departamento: ${faltan}`);
