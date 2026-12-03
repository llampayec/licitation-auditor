#!/usr/bin/env tsx
/**
 * Muestra de bases de Concursos Públicos Abreviados sin monto publicado.
 *
 * Contesta dos preguntas que no se pueden contestar con dos documentos:
 *   1. ¿Cuántos de los 214 abreviados superan el piso de S/ 200,000? Si casi ninguno, la
 *      lectura completa no vale la pena y la respuesta a GBO es que esos procesos son chicos.
 *   2. ¿El lector de montoBases.ts aguanta papeles que no lo diseñaron? Hoy está escrito sobre
 *      dos documentos y probado con esos mismos dos.
 *
 * Uso:  npx tsx scripts/bases-muestra.ts [cuantos]       (por omisión 15)
 *       npx tsx scripts/bases-muestra.ts 5 --semilla 7   (para repetir la misma muestra)
 */
import { mkdirSync, existsSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { db } from '@/lib/db';
import { montoEnPaginas, montoEnTexto, type MontoLeido } from '@/core/postulaciones/engine/montoBases';
import { textoPdfJs } from '@/core/qc/lector_js';
import { reconocerPagina } from '@/core/qc/extraccion';

const API = 'https://contratacionesabiertas.oece.gob.pe/api/v1';
const CARPETA = './data/muestra-bases';
const TOPE_OCR = 30; // La cuantía vive en el Capítulo I. Más allá de esto, el documento es otra cosa.

const cuantos = Number(process.argv[2]) || 15;
const semilla = Number(process.argv[process.argv.indexOf('--semilla') + 1]) || 20261203;

/** Azar reproducible: la misma semilla devuelve la misma muestra. */
function aleatorio(s: number) {
  let x = s;
  return () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}

type Fila = { ocid: string; nomenclatura: string | null; entidad: string | null; objeto: string | null };

const universo = db()
  .prepare(
    `SELECT ocid, nomenclatura, entidad, objeto FROM oportunidades
      WHERE tipo = 'Concurso Público Abreviado'
        AND (valor_referencial IS NULL OR valor_referencial = 0)
        AND ocid IS NOT NULL
      ORDER BY ocid`,
  )
  .all() as Fila[];

const r = aleatorio(semilla);
const muestra = [...universo].sort(() => r() - 0.5).slice(0, cuantos);

mkdirSync(CARPETA, { recursive: true });
console.log(`Universo: ${universo.length} abreviados sin monto publicado. Muestra: ${muestra.length}.\n`);

interface Resultado {
  nomenclatura: string;
  documento: string | null;
  mb: number | null;
  paginas: number | null;
  capa: 'TEXTO' | 'ESCANEO' | null;
  lectura: MontoLeido | null;
  nota?: string;
}

const salida: Resultado[] = [];

for (const [i, f] of muestra.entries()) {
  const nom = f.nomenclatura ?? f.ocid;
  const marca = `[${i + 1}/${muestra.length}] ${nom}`;
  const res: Resultado = { nomenclatura: nom, documento: null, mb: null, paginas: null, capa: null, lectura: null };
  salida.push(res);

  try {
    const rec = await fetch(`${API}/record/${f.ocid}`);
    if (!rec.ok) { res.nota = `API ${rec.status}`; console.log(`${marca} · ${res.nota}`); continue; }
    const j = (await rec.json()) as any;
    const cr = (j.records?.[0] ?? j).compiledRelease ?? j.records?.[0] ?? j;
    const docs: any[] = cr.tender?.documents ?? [];
    const base = docs.find((d) => d.documentType === 'biddingDocuments' && d.url) ?? docs.find((d) => d.url);
    if (!base) { res.nota = 'sin documentos publicados'; console.log(`${marca} · ${res.nota}`); continue; }
    res.documento = base.title ?? base.documentType ?? '?';

    const ruta = path.join(CARPETA, `${nom.replace(/[^\w.-]+/g, '_')}.pdf`);
    if (!existsSync(ruta)) {
      const bin = await fetch(base.url);
      if (!bin.ok) { res.nota = `descarga ${bin.status}`; console.log(`${marca} · ${res.nota}`); continue; }
      writeFileSync(ruta, Buffer.from(await bin.arrayBuffer()));
    }
    res.mb = Math.round((statSync(ruta).size / 1024 / 1024) * 10) / 10;

    const paginas = await textoPdfJs(ruta);
    res.paginas = paginas.length;
    const letras = paginas.join('').replace(/\s/g, '').length;
    res.capa = letras > paginas.length * 50 ? 'TEXTO' : 'ESCANEO';

    if (res.capa === 'TEXTO') {
      res.lectura = montoEnPaginas(paginas.map((t, n) => ({ numero: n + 1, texto: t, via: 'TEXTO' as const })));
    } else {
      let flojo: MontoLeido | null = null;
      for (let p = 1; p <= Math.min(res.paginas, TOPE_OCR); p++) {
        const { texto } = await reconocerPagina(ruta, p);
        const hallado = montoEnTexto(texto);
        if (!hallado) continue;
        if (hallado.firme) { res.lectura = { ...hallado, pagina: p, via: 'OCR' }; break; }
        flojo ??= { ...hallado, pagina: p, via: 'OCR' };
      }
      res.lectura ??= flojo;
      if (!res.lectura && res.paginas > TOPE_OCR) res.nota = `sin ancla en las primeras ${TOPE_OCR} páginas`;
    }

    const m = res.lectura;
    console.log(
      `${marca} · ${res.mb} MB · ${res.paginas} pág · ${res.capa} · ` +
        (m ? `S/ ${m.monto.toLocaleString('es-PE')} (pág ${m.pagina}, ${m.firme ? 'firme' : 'no firme'})` : `sin monto${res.nota ? ` — ${res.nota}` : ''}`),
    );
  } catch (e) {
    res.nota = (e as Error).message;
    console.log(`${marca} · error: ${res.nota}`);
  }
}

// --- Lo que vinimos a saber ---
const conMonto = salida.filter((s) => s.lectura);
const firmes = conMonto.filter((s) => s.lectura!.firme);
const arriba = conMonto.filter((s) => s.lectura!.monto > 200_000);
const principal = conMonto.filter((s) => s.lectura!.monto > 900_000);

console.log('\n' + '-'.repeat(70));
console.log(`Documento publicado:   ${salida.filter((s) => s.documento).length} de ${salida.length}`);
console.log(`Con capa de texto:     ${salida.filter((s) => s.capa === 'TEXTO').length}   ·   escaneos: ${salida.filter((s) => s.capa === 'ESCANEO').length}`);
console.log(`Monto leído:           ${conMonto.length} de ${salida.length}   (firmes: ${firmes.length})`);
console.log(`Por encima de 200 mil: ${arriba.length}   ·   por encima de 900 mil: ${principal.length}`);
if (conMonto.length) {
  const ms = conMonto.map((s) => s.lectura!.monto).sort((a, b) => a - b);
  const med = ms[Math.floor(ms.length / 2)]!;
  console.log(`Monto mediano:         S/ ${med.toLocaleString('es-PE')}   (mínimo ${ms[0]!.toLocaleString('es-PE')}, máximo ${ms[ms.length - 1]!.toLocaleString('es-PE')})`);
}
console.log('-'.repeat(70));
console.log('\nSi casi ninguno pasa los 200 mil, la lectura completa no vale la pena.');
console.log('Los que quedaron sin monto son los que hay que abrir a mano para ver por qué.\n');

writeFileSync(path.join(CARPETA, 'resultado.json'), JSON.stringify(salida, null, 2));
console.log(`Detalle en ${CARPETA}/resultado.json`);
