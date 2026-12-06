#!/usr/bin/env tsx
/**
 * ¿Cuántas de las que el radar da por vivas ya cerraron, y cuánto se puede confiar en la señal?
 *
 * El registro OCDS no publica la fecha de presentación. Lo que sí publica son hechos posteriores
 * —buena pro, contrato, informe de evaluación o de desierto— y `senalDeCierre()` los lee. Este
 * sondeo no cambia nada; contesta dos preguntas:
 *
 *  1. Validación, contra la cartera de GBO, donde la fecha de presentación se conoce (Excel de
 *     Mónica o ficha del SEACE):
 *       · con presentación futura, ¿alguna trae señal? Debería ser cero: sería una falsa alarma
 *         que escondería una convocatoria viva.
 *       · con presentación pasada, ¿cuántas la traen, y cuántos días después de presentar aparece?
 *         Eso dice cuántas cerradas se le escapan a la señal sola.
 *  2. Radar: muestra al azar del radar principal, repartida por antigüedad en tramos de 15 días.
 *
 * La primera versión tomaba las primeras filas de cada tramo en el orden de la base: las «de más
 * de 60 días» salieron todas entre 61 y 66, cuando el barrido llega a más de 100. Por eso ahora es
 * al azar, con semilla fija para que dos corridas lean la misma muestra.
 *
 * Uso:  npx tsx scripts/cierre-sondeo.ts [por_tramo]      (por omisión 10)
 */
import { cargarEntorno } from '@/lib/entorno';
import { db } from '@/lib/db';
import { ClienteOcds, type OcdsCompiledRelease } from '@/core/cartera/ocds/client';
import { NOMBRE_SENAL, fechaDeSenal, senalDeCierre, type SenalDeCierre } from '@/core/postulaciones/engine/cierre';

cargarEntorno();

const HOY = new Date().toISOString().slice(0, 10);
const porTramo = Number(process.argv[2]) || 10;
const base = db();
const cliente = new ClienteOcds({ pausaMs: 350 });

const dias = (desde: string, hasta: string) => Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000);
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

/** Barajado con semilla fija: la misma muestra en cada corrida. */
function barajar<T>(xs: T[], semilla = 20261205): T[] {
  const a = [...xs];
  let s = semilla;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

async function leer(ocid: string): Promise<{ senal: SenalDeCierre | null; fecha: string | null } | null> {
  try {
    const cr = (await cliente.obtenerRecord(ocid)).records?.[0]?.compiledRelease as OcdsCompiledRelease | undefined;
    return cr ? { senal: senalDeCierre(cr), fecha: fechaDeSenal(cr) } : null;
  } catch {
    return null;
  }
}

// ── 1 · Validación contra la cartera ────────────────────────────────────────────────────────────

const cartera = base
  .prepare(
    `SELECT p.ocid, p.nomenclatura, h.fecha AS presentacion, h.fuente
       FROM procesos p JOIN hitos h ON h.proceso_id = p.id AND h.tipo = 'PRESENTACION'
      WHERE p.ocid LIKE 'ocds-%' AND h.fecha IS NOT NULL`,
  )
  .all() as { ocid: string; nomenclatura: string | null; presentacion: string; fuente: string }[];

console.log(`1 · VALIDACIÓN — ${cartera.length} procesos de la cartera con presentación conocida\n`);

const resultado = { futura: { n: 0, con: 0, err: 0 }, reciente: { n: 0, con: 0, err: 0 }, pasada: { n: 0, con: 0, err: 0 } };
const falsasAlarmas: string[] = [];
const demoras: number[] = [];
const pasadasSinSenal: { n: string | null; hace: number }[] = [];

for (const p of cartera) {
  const hace = dias(p.presentacion.slice(0, 10), HOY);
  const g = hace < 0 ? 'futura' : hace <= 15 ? 'reciente' : 'pasada';
  const r = resultado[g];
  r.n++;
  const l = await leer(p.ocid);
  if (!l) {
    r.err++;
    continue;
  }
  if (l.senal) {
    r.con++;
    if (g === 'futura') falsasAlarmas.push(`${p.nomenclatura} (presenta ${p.presentacion.slice(0, 10)}, señal: ${NOMBRE_SENAL[l.senal]})`);
    if (l.fecha) demoras.push(dias(p.presentacion.slice(0, 10), l.fecha));
  } else if (g === 'pasada') {
    pasadasSinSenal.push({ n: p.nomenclatura, hace });
  }
}

console.log('  presentación            procesos   con señal de cierre');
const fila = (t: string, r: { n: number; con: number; err: number }) =>
  console.log(`  ${t.padEnd(22)}  ${String(r.n).padStart(8)}   ${String(r.con).padStart(6)} (${pct(r.con, r.n - r.err).padStart(4)})${r.err ? `   · ${r.err} sin leer` : ''}`);
fila('todavía futura', resultado.futura);
fila('hace 0 a 15 días', resultado.reciente);
fila('hace más de 15 días', resultado.pasada);

console.log(`\n  Falsas alarmas (señal con presentación futura): ${falsasAlarmas.length}`);
falsasAlarmas.forEach((f) => console.log(`    ${f}`));

if (demoras.length) {
  const d = [...demoras].sort((a, b) => a - b);
  const q = (p: number) => d[Math.min(d.length - 1, Math.floor(p * d.length))];
  console.log(`\n  Días entre presentación y primera señal (n=${d.length}): mediana ${q(0.5)}, p25 ${q(0.25)}, p75 ${q(0.75)}, p90 ${q(0.9)}, mín ${d[0]}, máx ${d[d.length - 1]}`);
  const negativas = d.filter((x) => x < 0).length;
  if (negativas) console.log(`  ${negativas} con la señal ANTES de la presentación registrada: fecha de la cartera vieja o reprogramada.`);
}

console.log(`\n  Presentadas hace más de 15 días y SIN señal: ${pasadasSinSenal.length}`);
pasadasSinSenal
  .sort((a, b) => b.hace - a.hace)
  .slice(0, 10)
  .forEach((a) => console.log(`    hace ${String(a.hace).padStart(3)} días  ${a.n}`));

// ── 2 · Muestra del radar principal ─────────────────────────────────────────────────────────────

const radar = base
  .prepare(
    `SELECT ocid, nomenclatura, publicada_en FROM oportunidades
      WHERE tramo = 'PRINCIPAL' AND proceso_id IS NULL AND estado = 'NUEVA'
        AND ocid LIKE 'ocds-%' AND publicada_en IS NOT NULL`,
  )
  .all() as { ocid: string; nomenclatura: string | null; publicada_en: string }[];

const tramoDe = (d: number) => `${Math.floor(d / 15) * 15}-${Math.floor(d / 15) * 15 + 14}`;
const porEdad = new Map<string, typeof radar>();
for (const o of barajar(radar)) {
  const t = tramoDe(dias(o.publicada_en.slice(0, 10), HOY));
  porEdad.set(t, [...(porEdad.get(t) ?? []), o]);
}
const tramos = [...porEdad.keys()].sort((a, b) => parseInt(a) - parseInt(b));

console.log(`\n2 · RADAR PRINCIPAL — ${radar.length} sin decidir. Hasta ${porTramo} al azar por tramo de antigüedad\n`);
console.log('  días desde        en el    leídas   con señal     estimado cerradas');
console.log('  convocatoria      radar                           en el tramo');

const motivos = new Map<string, number>();
let estimadoCerradas = 0;
for (const t of tramos) {
  const todas = porEdad.get(t)!;
  const muestra = todas.slice(0, porTramo);
  let con = 0;
  let leidas = 0;
  for (const o of muestra) {
    const l = await leer(o.ocid);
    if (!l) continue;
    leidas++;
    if (l.senal) {
      con++;
      motivos.set(NOMBRE_SENAL[l.senal], (motivos.get(NOMBRE_SENAL[l.senal]) ?? 0) + 1);
    }
  }
  const est = leidas ? Math.round((con / leidas) * todas.length) : 0;
  estimadoCerradas += est;
  console.log(`  ${t.padEnd(16)}  ${String(todas.length).padStart(5)}   ${String(leidas).padStart(6)}   ${String(con).padStart(5)} (${pct(con, leidas).padStart(4)})   ${String(est).padStart(6)}`);
}
console.log(`\n  Estimado con señal de cierre: ~${estimadoCerradas} de ${radar.length}. Es un piso: sin señal no quiere decir abierta.`);
console.log('  Por qué:');
[...motivos.entries()].sort((a, b) => b[1] - a[1]).forEach(([m, n]) => console.log(`    ${String(n).padStart(4)}  ${m}`));
