#!/usr/bin/env node
/**
 * Prueba de una sola pregunta: ¿las bases integradas se descargan sin código de verificación,
 * y traen adentro el cronograma con la fecha de presentación?
 *
 * Si la respuesta es sí, existe una segunda vía automática para la fecha firme, que hoy cubriría
 * 60 de los 87 procesos de la cartera. Si es no, la única vía sigue siendo la ficha.
 *
 * Uso:  node scripts/bases-cronograma-prueba.mjs [ocid]
 */
const ocid = process.argv[2] ?? 'ocds-dgv273-seacev3-1213610';
const BASE = 'https://contratacionesabiertas.oece.gob.pe/api/v1';
const salida = new URL('../data/prueba-bases/', import.meta.url);

const { mkdir, writeFile } = await import('node:fs/promises');
await mkdir(salida, { recursive: true });

console.log(`Consultando ${ocid}…`);
const res = await fetch(`${BASE}/record/${ocid}`);
if (!res.ok) { console.error(`La API respondió ${res.status}`); process.exit(1); }
const json = await res.json();

const rec = json.records?.[0] ?? json;
const cr = rec.compiledRelease ?? rec;
const docs = [
  ...(cr.tender?.documents ?? []),
  ...(cr.awards ?? []).flatMap((a) => a.documents ?? []),
  ...(cr.contracts ?? []).flatMap((x) => x.documents ?? []),
];

console.log(`\nDocumentos publicados: ${docs.length}`);
for (const d of docs) {
  console.log(`  [${d.documentType ?? '—'}] ${(d.title ?? '').slice(0, 58)}`);
  console.log(`      ${d.datePublished ?? ''}  ${d.url ?? '(sin url)'}`);
}

const esBases = (d) =>
  /bases.*integrad/i.test(`${d.title ?? ''} ${d.documentType ?? ''}`) ||
  d.documentType === 'biddingDocuments';
const bases = docs.filter(esBases);

if (bases.length === 0) { console.log('\nNo hay un documento de bases integradas en este proceso.'); process.exit(0); }

for (const [i, d] of bases.entries()) {
  console.log(`\nDescargando: ${(d.title ?? 'bases').slice(0, 60)}`);
  try {
    const r = await fetch(d.url);
    const buf = Buffer.from(await r.arrayBuffer());
    const tipo = r.headers.get('content-type') ?? '';
    const ext = tipo.includes('pdf') ? 'pdf' : tipo.includes('zip') ? 'zip' : 'bin';
    const destino = new URL(`bases-${i + 1}.${ext}`, salida);
    await writeFile(destino, buf);
    console.log(`  http ${r.status} · ${tipo} · ${(buf.length / 1024).toFixed(0)} KB`);
    console.log(`  guardado en data/prueba-bases/bases-${i + 1}.${ext}`);
    const cabecera = buf.subarray(0, 5).toString('latin1');
    console.log(`  ${cabecera.startsWith('%PDF') ? 'Es un PDF de verdad.' : `Empieza con ${JSON.stringify(cabecera)} — puede ser una página de error.`}`);
  } catch (e) {
    console.log(`  Falló la descarga: ${e.message}`);
  }
}
