/**
 * Lee los certificados que todavía nadie leyó, y nada más.
 *
 * Un certificado sin lectura no produce reparos y por eso parece sano. Este script encuentra los
 * que están en esa situación —los que nunca se leyeron y los que solo tienen lecturas hechas con
 * una instrucción anterior, que las reglas ya no ven— y los lee con la instrucción vigente.
 *
 * Solo guarda lecturas en `rep_lecturas`. No escribe periodos en los documentos ni fechas en las
 * experiencias: lo que diga el papel lo traslada una persona, con la página a la vista. El periodo
 * que un OCR anterior dejó en EXP-0020 tomó el término por inicio y la fecha de emisión por
 * término; un script que escribe solo repite ese error en silencio.
 *
 * Correrlo en la Mac, donde vive la plataforma:
 *
 *   npx tsx scripts/certificados-leer-pendientes.ts              lista los pendientes, sin llamar a nadie
 *   npx tsx scripts/certificados-leer-pendientes.ts --leer       los lee y guarda las lecturas
 *   npx tsx scripts/certificados-leer-pendientes.ts --leer --limite=2   prueba con unos pocos
 */
import path from 'node:path';
import { cargarEnv } from '../lib/env';
import { abrirBase } from '../lib/db';
import { raizRepositorio } from '../core/repositorio/repo';
import { configVision, leerDocumentoConIA, sello } from '../core/repositorio/lecturaIA';
import { ACREDITAN } from '../core/repositorio/verificacion';

cargarEnv();

const leer = process.argv.includes('--leer');
const limite = Number(process.argv.find((a) => a.startsWith('--limite='))?.split('=')[1] ?? 0);
const db = abrirBase(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');
const raiz = raizRepositorio();
const vigente = sello();

interface Doc {
  id: string; tipo: string; titulo: string; experiencia_id: string | null;
  fuente_id: string; ruta: string; pagina_desde: number; pagina_hasta: number | null; nombres: string | null;
}

const docs = (
  db
    .prepare(
      `SELECT d.id, d.tipo, d.titulo, d.experiencia_id, d.fuente_id, f.ruta, d.pagina_desde, d.pagina_hasta, p.nombres
         FROM rep_documentos d
         JOIN rep_fuentes f ON f.id = d.fuente_id
         LEFT JOIN rep_profesionales p ON p.id = d.profesional_id
        WHERE d.pagina_desde IS NOT NULL
        ORDER BY d.fuente_id, d.pagina_desde`,
    )
    .all() as Doc[]
).filter((d) => ACREDITAN.test(d.tipo));

const lecturasDe = db.prepare(
  `SELECT instruccion, datos FROM rep_lecturas WHERE fuente_id = ? AND pagina BETWEEN ? AND ?`,
);

/** Una lectura vigente que encontró un certificado: el documento ya está leído. */
const yaLeido = (d: Doc) =>
  (lecturasDe.all(d.fuente_id, d.pagina_desde, d.pagina_hasta ?? d.pagina_desde) as { instruccion: string; datos: string }[]).some(
    (l) => {
      if (l.instruccion !== vigente) return false;
      try {
        return Boolean(JSON.parse(l.datos).es_certificado);
      } catch {
        return false;
      }
    },
  );

const conVieja = (d: Doc) =>
  (lecturasDe.all(d.fuente_id, d.pagina_desde, d.pagina_hasta ?? d.pagina_desde) as { instruccion: string }[]).some(
    (l) => l.instruccion !== vigente,
  );

const pendientes = docs.filter((d) => !yaLeido(d)).map((d) => ({ d, motivo: conVieja(d) ? 'lectura vieja' : 'nunca leído' }));
const aLeer = limite > 0 ? pendientes.slice(0, limite) : pendientes;

const n = (m: string) => pendientes.filter((p) => p.motivo === m).length;
console.log(`Instrucción vigente: ${vigente}`);
console.log(`Certificados con páginas: ${docs.length} · pendientes: ${pendientes.length} (${n('nunca leído')} nunca leídos, ${n('lectura vieja')} con lectura vieja)\n`);

const pags = (d: Doc) => (d.pagina_hasta && d.pagina_hasta !== d.pagina_desde ? `p.${d.pagina_desde}-${d.pagina_hasta}` : `p.${d.pagina_desde}`);

if (!leer) {
  for (const { d, motivo } of pendientes) {
    console.log(`  ${d.id}  ${(d.experiencia_id ?? 'sin obra').padEnd(9)} ${d.fuente_id} ${pags(d).padEnd(10)} ${motivo.padEnd(14)} ${(d.nombres ?? '').slice(0, 30)}`);
  }
  console.log('\n(solo lista; con --leer los lee y guarda las lecturas, sin tocar periodos ni fechas)');
  process.exit(0);
}

const cfg = configVision();
if (cfg.proveedor === 'simulado') {
  console.error('El proveedor de IA es «simulado»: no se va a llamar a nadie. Revise el archivo .env.');
  process.exit(1);
}
console.log(`Lector: ${cfg.proveedor} · ${cfg.modelo} · ${aLeer.length} documentos\n`);

let entrada = 0, salida = 0, encontrados = 0, sinCertificado = 0;
for (const [i, { d, motivo }] of aLeer.entries()) {
  const archivo = path.join(raiz, d.ruta);
  try {
    const r = await leerDocumentoConIA(archivo, d.pagina_desde, d.pagina_hasta ?? d.pagina_desde, cfg, { db, fuenteId: d.fuente_id }, { esperaA: d.nombres });
    for (const x of r) { entrada += x.uso.entrada; salida += x.uso.salida; }
    const cert = r.find((x) => x.datos.es_certificado);
    if (cert) encontrados++; else sinCertificado++;
    const que = cert
      ? `${cert.datos.desde ?? '—'} a ${cert.datos.hasta ?? '—'} · ${(cert.datos.persona ?? '').slice(0, 30)}`
      : 'ninguna página leída parece un certificado';
    console.log(`  ${String(i + 1).padStart(2)}/${aLeer.length}  ${d.id} ${(d.experiencia_id ?? 'sin obra').padEnd(9)} ${pags(d).padEnd(10)} [${motivo}]  ${que}`);
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    console.log(`  ${String(i + 1).padStart(2)}/${aLeer.length}  ${d.id}  ERROR: ${m.slice(0, 160)}`);
    if (/límite diario/i.test(m)) {
      console.log(`\nSe cortó en ${i} de ${aLeer.length}. Lo leído quedó guardado: al repetir, solo se pagan los que faltan.`);
      break;
    }
  }
}

console.log(`\nCon certificado: ${encontrados} · sin certificado en las páginas leídas: ${sinCertificado}`);
console.log(`Consumo: ${entrada} tokens de entrada, ${salida} de salida`);
console.log('No se escribió ningún periodo ni fecha: el traslado lo confirma una persona en la plataforma.');
