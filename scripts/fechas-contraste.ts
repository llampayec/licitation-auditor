#!/usr/bin/env tsx
/**
 * ¿Qué fechas del cronograma se pueden sacar de los datos abiertos sin abrir la ficha?
 *
 * La única fuente oficial del cronograma es la ficha del SEACE, que lee la extensión operada por
 * una persona (tabla capturas_ficha). Esto toma la última captura de cada proceso y la compara,
 * etapa por etapa, con lo que publica el registro OCDS del mismo proceso:
 *
 *   convocatoria        ficha «Convocatoria»            ↔  tender.tenderPeriod.startDate
 *   fin de consultas    ficha «Formulación de consultas» ↔  tender.enquiryPeriod.endDate
 *   absolución          ficha «Absolución…»              ↔  datePublished del pliego de absolución
 *   integración         ficha «Integración de las Bases» ↔  datePublished de las bases integradas
 *   presentación        ficha «Presentación…»            ↔  tenderPeriod.endDate (para mostrar que NO sirve)
 *
 * También compara la presentación de la ficha con la que tiene la cartera (Excel de Mónica).
 * No cambia nada. Sale a la red: una consulta /record por proceso.
 *
 * Uso:  npx tsx scripts/fechas-contraste.ts
 */
import { cargarEntorno } from '@/lib/entorno';
import { db } from '@/lib/db';
import { ClienteOcds, type OcdsCompiledRelease } from '@/core/cartera/ocds/client';

cargarEntorno();
const base = db();
const cliente = new ClienteOcds({ pausaMs: 350 });

type Etapa = { etapa: string; inicio: string; fin: string };
/** dd/mm/aaaa [hh:mm] → aaaa-mm-dd */
const iso = (s: string | undefined | null) => {
  const m = (s ?? '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
const dia = (s: string | undefined | null) => (s ? s.slice(0, 10) : null);
const buscar = (cr: Etapa[], ...palabras: string[]) =>
  cr.find((e) => palabras.every((p) => e.etapa.toLowerCase().includes(p)));
const docFecha = (c: OcdsCompiledRelease, ...palabras: string[]) => {
  const fechas = (c.tender?.documents ?? [])
    .filter((d) => palabras.every((p) => (d.title ?? '').toLowerCase().includes(p)))
    .map((d) => dia(d.datePublished))
    .filter((f): f is string => !!f)
    .sort();
  return fechas[0] ?? null;
};

const capturas = base
  .prepare(
    `SELECT c.proceso_id, c.nomenclatura, c.cronograma, c.capturado_en, p.ocid,
            (SELECT fecha FROM hitos h WHERE h.proceso_id = c.proceso_id AND h.tipo = 'PRESENTACION') AS pres_cartera,
            (SELECT fuente FROM hitos h WHERE h.proceso_id = c.proceso_id AND h.tipo = 'PRESENTACION') AS pres_fuente
       FROM capturas_ficha c JOIN procesos p ON p.id = c.proceso_id
      WHERE c.capturado_en = (SELECT MAX(capturado_en) FROM capturas_ficha x WHERE x.proceso_id = c.proceso_id)`,
  )
  .all() as { proceso_id: string; nomenclatura: string; cronograma: string; capturado_en: string; ocid: string | null; pres_cartera: string | null; pres_fuente: string | null }[];

const campos = ['convocatoria', 'fin consultas', 'absolución', 'integración', 'presentación'] as const;
const marcador = new Map(campos.map((c) => [c, { igual: 0, distinto: 0, sinDato: 0 }]));
const filas: string[] = [];

for (const cap of capturas) {
  const cr = JSON.parse(cap.cronograma) as Etapa[];
  const r = cap.ocid ? await cliente.obtenerRecord(cap.ocid).catch(() => null) : null;
  const c = r?.records?.[0]?.compiledRelease as OcdsCompiledRelease | undefined;
  const t = c?.tender as (OcdsCompiledRelease['tender'] & { enquiryPeriod?: { endDate?: string }; tenderPeriod?: { startDate?: string; endDate?: string } }) | undefined;

  const pares: Record<(typeof campos)[number], [string | null, string | null]> = {
    convocatoria: [iso(buscar(cr, 'convocatoria')?.inicio), dia(t?.tenderPeriod?.startDate)],
    'fin consultas': [iso(buscar(cr, 'consultas', 'formulaci')?.fin), dia(t?.enquiryPeriod?.endDate)],
    absolución: [iso(buscar(cr, 'absoluci')?.inicio), c ? docFecha(c, 'absoluci') : null],
    integración: [iso(buscar(cr, 'integraci')?.inicio), c ? docFecha(c, 'integrad') : null],
    presentación: [iso(buscar(cr, 'presentaci')?.inicio), dia(t?.tenderPeriod?.endDate)],
  };

  filas.push(`\n${cap.nomenclatura}  (ficha leída ${cap.capturado_en.slice(0, 10)}${c ? '' : ' · SIN REGISTRO OCDS'})`);
  for (const k of campos) {
    const [ficha, ocds] = pares[k];
    const m = marcador.get(k)!;
    let veredicto: string;
    if (!ficha || !ocds) {
      m.sinDato++;
      veredicto = 'sin dato';
    } else if (ficha === ocds) {
      m.igual++;
      veredicto = 'igual';
    } else {
      m.distinto++;
      const d = Math.round((Date.parse(ocds) - Date.parse(ficha)) / 86_400_000);
      veredicto = `DISTINTO (${d > 0 ? '+' : ''}${d} días)`;
    }
    filas.push(`  ${k.padEnd(14)} ficha ${String(ficha ?? '—').padEnd(10)}  ocds ${String(ocds ?? '—').padEnd(10)}  ${veredicto}`);
  }
  const fp = iso(buscar(cr, 'presentaci')?.inicio);
  if (cap.pres_cartera) {
    const igual = fp === cap.pres_cartera.slice(0, 10);
    filas.push(`  cartera        presentación ${cap.pres_cartera.slice(0, 10)} (${cap.pres_fuente})  ${igual ? 'igual a la ficha' : `DISTINTA de la ficha (${fp})`}`);
  }
}

console.log(`Procesos con ficha leída: ${capturas.length}`);
console.log(filas.join('\n'));
console.log('\nResumen, etapa por etapa (ficha contra datos abiertos):');
for (const [k, m] of marcador) console.log(`  ${k.padEnd(14)} igual ${m.igual} · distinto ${m.distinto} · sin dato ${m.sinDato}`);
