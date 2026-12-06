/**
 * Obras convocadas por Licitación Pública Abreviada que el detector no mira (con red).
 *
 * Los criterios activos dejan entrar los abreviados sólo con palabras de consultoría, porque en
 * los 87 procesos del historial de GBO no había ninguna obra abreviada. Pero desde la Ley 32069
 * la mayoría de las obras se convoca así —incluidos hospitales de cientos de millones— y el
 * prompt pide «ejecución de obras» en ciertos sectores. Este sondeo mide el tamaño del hueco
 * para que GBO decida si lo quiere ver.
 *
 *   npx tsx scripts/obras-abreviadas.ts            # octubre y noviembre de 2026
 *   npx tsx scripts/obras-abreviadas.ts 2026-12    # otros meses
 */
import { cargarEntorno } from '@/lib/entorno';

cargarEntorno();
const { db } = await import('@/lib/db');
const { ClienteOcds } = await import('@/core/cartera/ocds/client');
const { aConvocatoria, criterioQueAcepta } = await import('@/core/postulaciones/engine/busqueda');
const { criteriosActivos } = await import('@/core/postulaciones/db/repo');

const meses = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ['2026-10', '2026-11'];

// Los sectores del alcance del prompt (línea ALCANCE), en el orden en que se prueban.
const SECTORES: [string, string[]][] = [
  ['Salud', ['HOSPITAL', 'SALUD']],
  ['Educación', ['EDUCA', 'COLEGIO', 'I.E.', 'INSTITUTO', 'UNIVERSI']],
  ['Transportes', ['CARRETER', 'VIAL', 'PUENTE', 'CAMINO VECINAL', 'TRANSITABILIDAD']],
  ['Saneamiento', ['AGUA POTABLE', 'SANEAMIENTO', 'ALCANTARILL', 'DESAGUE']],
  ['Riego', ['RIEGO', 'CANAL', 'REPRESA']],
  ['Energía', ['ENERG', 'ELECTRIFIC', 'PLANTA']],
];
const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const sectorDe = (objeto: string) => {
  const o = normalizar(objeto);
  return SECTORES.find(([, ps]) => ps.some((p) => o.includes(p)))?.[0] ?? 'Fuera del alcance';
};
const tramoDe = (v: number | null) =>
  v === null || v <= 0 ? 'sin monto' : v > 900_000 ? 'más de 900 mil' : v >= 200_000 ? '200 a 900 mil' : 'menos de 200 mil';

const criterios = criteriosActivos(db());
const cliente = new ClienteOcds();
const porTipo = new Map<string, number>();
const tabla = new Map<string, number>();
let aceptadas = 0;
const mayores: { valor: number; codigo: string; objeto: string }[] = [];

for (const mes of meses) {
  const [year, month] = mes.split('-').map(Number) as [number, number];
  let page = 1;
  let paginas = 1;
  do {
    const res = await cliente.explorar({ year, month, category: 'works', page, paginateBy: 50 });
    paginas = res.pagination?.num_pages ?? 1;
    for (const item of res.results ?? []) {
      const c = aConvocatoria(item);
      if (!c) continue;
      porTipo.set(c.tipo ?? '(sin tipo)', (porTipo.get(c.tipo ?? '(sin tipo)') ?? 0) + 1);
      if (c.tipo !== 'Licitación Pública Abreviada') continue;
      if (criterioQueAcepta(c, criterios)) aceptadas++;
      const clave = `${tramoDe(c.valor)} | ${sectorDe(c.objeto ?? '')}`;
      tabla.set(clave, (tabla.get(clave) ?? 0) + 1);
      if (c.valor) mayores.push({ valor: c.valor, codigo: c.nomenclatura ?? c.ocid, objeto: (c.objeto ?? '').slice(0, 90) });
    }
    page++;
  } while (page <= paginas);
}

console.log(`Obras convocadas en ${meses.join(', ')}, por tipo de procedimiento (filas del OCDS):`);
for (const [t, n] of [...porTipo].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(5)}  ${t}`);
const total = [...tabla.values()].reduce((a, b) => a + b, 0);
console.log(`\nLicitación Pública Abreviada: ${total} filas; las aceptan los criterios activos: ${aceptadas}.`);
console.log('\nPor tramo y sector del prompt:');
for (const [k, n] of [...tabla].sort()) console.log(`  ${String(n).padStart(5)}  ${k}`);
console.log('\nLas diez de mayor monto:');
for (const m of mayores.sort((a, b) => b.valor - a.valor).slice(0, 10)) {
  console.log(`  ${m.valor.toLocaleString('es-PE').padStart(16)}  ${m.codigo}  ${m.objeto}`);
}
