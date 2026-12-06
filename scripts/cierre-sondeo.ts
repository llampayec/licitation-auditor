#!/usr/bin/env tsx
/**
 * ¿Cuántas de las que el radar da por vivas ya cerraron?
 *
 * El registro OCDS no publica la fecha de presentación, así que estuvimos a punto de inferir el
 * cierre de la antigüedad. Hay señales duras y son un hecho, no una estimación. Pero dos de las
 * candidatas obvias no sirven, y conviene dejar escrito por qué:
 *
 *   tender.status            viene nulo en los 87 fixtures del OECE.
 *   tenderPeriod.endDate     viene igual al startDate en los 87.
 *   numberOfTenderers        TRAMPA. En el OECE son participantes registrados, no ofertas
 *                            presentadas, y aparecen antes del cierre: siete convocatorias con
 *                            presentación entre el 7 y el 17 de diciembre ya mostraban de 14 a 89.
 *                            Usarlo habría escondido justo lo que GBO pide no perderse.
 *
 * Las que sí sirven, validadas contra esas siete: cero falsos positivos.
 *
 *   awards                   ya hubo buena pro
 *   contracts                ya hay contrato
 *   documento awardNotice    otorgamiento de buena pro publicado
 *   documento evaluationReports   calificación y evaluación, o declaratoria de desierto
 *   documento «Presentación de Propuestas»   la presentación ya ocurrió
 *
 * Esto no cambia nada: toma una muestra del radar principal repartida por antigüedad y cuenta
 * cuántas traen señal de cierre, para saber si la señal explica el volumen y si la antigüedad
 * habría acertado.
 *
 * Uso:  npx tsx scripts/cierre-sondeo.ts [cuantas]      (por omisión 60)
 */
import { cargarEntorno } from '@/lib/entorno';
import { db } from '@/lib/db';
import { ClienteOcds } from '@/core/cartera/ocds/client';

cargarEntorno();

const HOY = new Date().toISOString().slice(0, 10);
const cuantas = Number(process.argv[2]) || 60;
const base = db();
const cliente = new ClienteOcds({ pausaMs: 350 });

const edadDe = (pub: string | null): number =>
  pub ? Math.round((Date.parse(HOY) - Date.parse(pub)) / 86_400_000) : -1;

const TRAMOS = ['0-15', '16-30', '31-45', '46-60', '>60'] as const;
const tramoDeEdad = (d: number) => (d <= 15 ? '0-15' : d <= 30 ? '16-30' : d <= 45 ? '31-45' : d <= 60 ? '46-60' : '>60');

/** Señal dura de que la fase de presentación terminó. */
function cerrada(c: {
  tender?: { documents?: { documentType?: string; title?: string }[] };
  awards?: unknown[];
  contracts?: unknown[];
}): string | null {
  if ((c.awards ?? []).length > 0) return 'buena pro';
  if ((c.contracts ?? []).length > 0) return 'contrato';
  for (const d of c.tender?.documents ?? []) {
    if (d.documentType === 'awardNotice') return 'otorgamiento publicado';
    if (d.documentType === 'evaluationReports') return 'evaluación o desierto';
    const t = (d.title ?? '').toLowerCase();
    if (t.includes('presentaci') && t.includes('propuesta')) return 'propuestas presentadas';
  }
  return null;
}

const universo = base
  .prepare(
    `SELECT ocid, nomenclatura, publicada_en FROM oportunidades
      WHERE tramo = 'PRINCIPAL' AND proceso_id IS NULL AND estado = 'NUEVA' AND ocid LIKE 'ocds-%'`,
  )
  .all() as { ocid: string; nomenclatura: string | null; publicada_en: string | null }[];

const porTramo = new Map<string, typeof universo>();
for (const o of universo) {
  const t = tramoDeEdad(edadDe(o.publicada_en));
  porTramo.set(t, [...(porTramo.get(t) ?? []), o]);
}
const cupo = Math.ceil(cuantas / TRAMOS.length);
const muestra = TRAMOS.flatMap((t) => (porTramo.get(t) ?? []).slice(0, cupo));

console.log(`Radar principal: ${universo.length}. Se leen ${muestra.length}, repartidas por antigüedad.\n`);

const cuenta = new Map(TRAMOS.map((t) => [t, { total: 0, cerradas: 0, abiertas: 0, error: 0 }]));
const motivos = new Map<string, number>();
const abiertasViejas: { n: string | null; edad: number }[] = [];

for (const o of muestra) {
  const edad = edadDe(o.publicada_en);
  const c = cuenta.get(tramoDeEdad(edad))!;
  c.total++;
  try {
    const r = await cliente.obtenerRecord(o.ocid);
    const cr = r.records?.[0]?.compiledRelease;
    if (!cr) {
      c.error++;
      continue;
    }
    const motivo = cerrada(cr as Parameters<typeof cerrada>[0]);
    if (motivo) {
      c.cerradas++;
      motivos.set(motivo, (motivos.get(motivo) ?? 0) + 1);
    } else {
      c.abiertas++;
      if (edad > 60) abiertasViejas.push({ n: o.nomenclatura, edad });
    }
  } catch {
    c.error++;
  }
}

console.log('  antigüedad    leídas   con señal de cierre   sin señal');
for (const t of TRAMOS) {
  const c = cuenta.get(t)!;
  if (c.total === 0) continue;
  const base = c.total - c.error || 1;
  console.log(
    `  ${t.padEnd(12)}  ${String(c.total).padStart(5)}   ${String(c.cerradas).padStart(10)} (${String(Math.round((c.cerradas / base) * 100)).padStart(3)}%)   ${String(c.abiertas).padStart(7)}${c.error ? `   · ${c.error} error` : ''}`,
  );
}
const tot = [...cuenta.values()].reduce((a, c) => ({ t: a.t + c.total, c: a.c + c.cerradas, a: a.a + c.abiertas }), { t: 0, c: 0, a: 0 });
console.log(`\n  total         ${String(tot.t).padStart(5)}   ${String(tot.c).padStart(10)}         ${String(tot.a).padStart(7)}`);

console.log('\npor qué se dan por cerradas:');
[...motivos.entries()].sort((a, b) => b[1] - a[1]).forEach(([m, n]) => console.log(`  ${String(n).padStart(4)}  ${m}`));

console.log(`\nDe más de 60 días y SIN señal de cierre: ${abiertasViejas.length}.`);
console.log('Son las que un corte por antigüedad habría escondido sin prueba de que cerraron.');
abiertasViejas.slice(0, 12).forEach((a) => console.log(`   ${String(a.edad).padStart(3)} días  ${a.n}`));
