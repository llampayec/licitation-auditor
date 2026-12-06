#!/usr/bin/env tsx
/**
 * Consolida las reconvocatorias que ya están guardadas como oportunidades separadas.
 *
 * El detector guardaba una fila por convocatoria, así que un proceso llamado dos veces quedó como
 * dos oportunidades. GBO lo lleva al revés —su cartera no tiene ni un proceso con dos
 * convocatorias— y desde ahora el barrido también. Esto arregla lo anterior.
 *
 * Por cada grupo de entidad más raíz se conserva la llamada de número más alto, que es la vigente,
 * y se le pasa el monto si ella no lo trae y una anterior sí. Las demás filas se borran dejando la
 * consolidación en el historial.
 *
 * Uso:  npx tsx scripts/consolidar-reconvocatorias.ts --ensayo   (sólo informa, no toca nada)
 *       npx tsx scripts/consolidar-reconvocatorias.ts
 */
import { cargarEntorno } from '@/lib/entorno';
import { db } from '@/lib/db';
import { numeroDeConvocatoria, raizNomenclatura } from '@/core/cartera/engine/lifecycle';
import { registrarHistorial } from '@/core/cartera/db/repo';
import { reclasificar } from '@/core/postulaciones/engine/reclasificacion';
import type { Oportunidad } from '@/core/postulaciones/db/schema';

cargarEntorno();
const ensayo = process.argv.includes('--ensayo');
const base = db();

const filas = base
  .prepare('SELECT * FROM oportunidades WHERE nomenclatura IS NOT NULL')
  .all() as Oportunidad[];

const grupos = new Map<string, Oportunidad[]>();
for (const f of filas) {
  const k = `${f.entidad ?? ''}||${raizNomenclatura(String(f.nomenclatura))}`;
  grupos.set(k, [...(grupos.get(k) ?? []), f]);
}

const aConsolidar = [...grupos.values()].filter(
  (v) => v.length > 1 && new Set(v.map((x) => x.nomenclatura)).size > 1,
);

console.log(`${filas.length} oportunidades con nomenclatura · ${aConsolidar.length} procesos llamados más de una vez\n`);

let fusionadas = 0;
let montosHeredados = 0;

for (const grupo of aConsolidar) {
  const orden = [...grupo].sort(
    (a, b) => (numeroDeConvocatoria(String(a.nomenclatura)) ?? 0) - (numeroDeConvocatoria(String(b.nomenclatura)) ?? 0),
  );
  const vigente = orden[orden.length - 1]!;
  const previas = orden.slice(0, -1);
  // Si alguna llamada tiene proceso y la vigente no, gana la que ya está en la cartera.
  const conProceso = orden.find((x) => x.proceso_id);
  const sobrevive = conProceso ?? vigente;
  const retiradas = orden.filter((x) => x.id !== sobrevive.id);

  const montoConocido = orden.map((x) => x.valor_referencial).find((v) => v && v > 0) ?? null;
  const heredaMonto = !(sobrevive.valor_referencial && sobrevive.valor_referencial > 0) && !!montoConocido;
  const region = sobrevive.region ?? orden.map((x) => x.region).find(Boolean) ?? null;
  const monto = heredaMonto ? montoConocido : sobrevive.valor_referencial;

  console.log(
    `${sobrevive.id} ${String(sobrevive.nomenclatura).padEnd(32)} conserva  ·  retira ${retiradas.map((r) => `${r.id} ${r.nomenclatura}`).join(', ')}` +
      (heredaMonto ? `  · hereda S/ ${Math.round(montoConocido!).toLocaleString('es-PE')}` : ''),
  );

  if (ensayo) {
    fusionadas += retiradas.length;
    if (heredaMonto) montosHeredados++;
    continue;
  }

  base.transaction(() => {
    base
      .prepare('UPDATE oportunidades SET valor_referencial = ?, region = ? WHERE id = ?')
      .run(monto, region, sobrevive.id);
    reclasificar(base, new Date().toISOString().slice(0, 10), [sobrevive.id]);
    for (const r of retiradas) {
      registrarHistorial(base, {
        autor: 'sistema',
        proceso_id: sobrevive.proceso_id,
        campo: `oportunidad.${sobrevive.id}.convocatoria`,
        valor_anterior: r.nomenclatura,
        valor_nuevo: sobrevive.nomenclatura,
        tipo: 'RECONVOCATORIA',
      });
      base.prepare('DELETE FROM oportunidades WHERE id = ?').run(r.id);
      fusionadas++;
    }
    if (heredaMonto) montosHeredados++;
  })();
}

console.log('\n' + '-'.repeat(60));
console.log(`${ensayo ? 'Se retirarían' : 'Retiradas'}:        ${fusionadas} filas`);
console.log(`${ensayo ? 'Heredarían' : 'Heredaron'} monto:   ${montosHeredados} procesos`);
console.log(`Quedan:                ${(base.prepare('SELECT COUNT(*) n FROM oportunidades').get() as { n: number }).n} oportunidades`);
if (ensayo) console.log('\nEnsayo: no se tocó nada. Sin --ensayo lo aplica.');
