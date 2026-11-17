#!/usr/bin/env node
// Etapa 0 — Verificación de la fuente OCDS del OECE.
// Uso: node scripts/cartera-verificar.mjs   (Node 18 o superior, sin dependencias)
// Lee docs/cartera_nomenclaturas.json, resuelve cada nomenclatura en la API OCDS,
// graba los registros reales en tests/cartera/fixtures/ocds/ y escribe
// docs/cartera_verificacion_datos.json con la cobertura por proceso.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const BASE = process.env.CARTERA_OCDS_BASE_URL ?? 'https://contratacionesabiertas.oece.gob.pe/api/v1';
const PAUSA_MS = 300;
const TIMEOUT_MS = 20000;

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function pedir(url, intentos = 3) {
  for (let i = 0; i < intentos; i++) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          accept: 'application/json',
          'user-agent': `GBO-Cartera/1.0 (+${process.env.CARTERA_CONTACTO ?? 'contacto@gboingenieros.com'})`,
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (i === intentos - 1) throw e;
      await dormir(1000 * 2 ** i);
    }
  }
}

// Partes comparables de una nomenclatura: tipo de procedimiento, número, año y sufijo de la entidad.
// "CP N° 04-2026-CS-GR CUSCO-1" y "CP CON-SM-4-2026-CS- GR CUSCO-1" dan la misma clave.
export function claveNomenclatura(texto) {
  const t = texto.toUpperCase().replace(/N[°º]/g, ' ').replace(/\s+/g, ' ').trim();
  const tipo = (t.match(/^([A-Z]+)/) || [])[1] ?? '';
  const m = t.match(/(\d+)\s*-\s*((?:19|20)\d{2})\s*-\s*(.+)$/);
  if (!m) return t.replace(/\s/g, '');
  return `${tipo}|${parseInt(m[1], 10)}|${m[2]}|${m[3].replace(/\s/g, '')}`;
}

async function resolver(nom) {
  const nomLimpia = nom.trim();
  const k = claveNomenclatura(nomLimpia);

  const evaluar = (resultados) => {
    const exacto = resultados.find((r) => r.compiledRelease?.tender?.title?.trim().toUpperCase() === nomLimpia.toUpperCase());
    if (exacto) return { ocid: exacto.compiledRelease.ocid, metodo: 'EXACTO', titulo: exacto.compiledRelease.tender.title };
    const aprox = resultados.find((r) => claveNomenclatura(r.compiledRelease?.tender?.title ?? '') === k);
    if (aprox) return { ocid: aprox.compiledRelease.ocid, metodo: 'NORMALIZADO', titulo: aprox.compiledRelease.tender.title };
    return null;
  };

  const busqueda = await pedir(`${BASE}/search?search=${encodeURIComponent(nomLimpia)}`);
  const resultados = busqueda.results ?? [];
  const hallado = evaluar(resultados);
  if (hallado) return hallado;

  const m = nomLimpia.match(/(\d+)\s*-\s*((?:19|20)\d{2})\s*-\s*(.+)$/);
  if (m) {
    const busqAlt = `${parseInt(m[1], 10)}-${m[2]}-${m[3]}`.replace(/N[°º]/g, ' ').replace(/\s+/g, ' ');
    if (busqAlt !== nomLimpia) {
      const busq2 = await pedir(`${BASE}/search?search=${encodeURIComponent(busqAlt)}`);
      const hallado2 = evaluar(busq2.results ?? []);
      if (hallado2) return hallado2;
    }
  }

  return { ocid: null, metodo: 'NO_ENCONTRADO', candidatos: resultados.slice(0, 3).map((r) => r.compiledRelease?.tender?.title) };
}

const dia = (s) => (s ?? '').slice(0, 10) || null;

async function main() {
  const lista = JSON.parse(await readFile('docs/cartera_nomenclaturas.json', 'utf8'));
  await mkdir('tests/cartera/fixtures/ocds', { recursive: true });
  const filas = [];
  for (const { nomenclatura, origen } of lista) {
    const fila = { nomenclatura, origen };
    try {
      Object.assign(fila, await resolver(nomenclatura));
      if (fila.ocid) {
        const paquete = await pedir(`${BASE}/record/${fila.ocid}`);
        const reg = paquete.records[0];
        const c = reg.compiledRelease;
        const t = c.tender ?? {};
        const docs = [...(t.documents ?? []), ...(c.awards ?? []).flatMap((a) => a.documents ?? [])];
        Object.assign(fila, {
          entregas: reg.releases.length,
          ultima_entrega: reg.releases[0]?.date,
          convocatoria: dia(t.datePublished),
          consultas_inicio: dia(t.enquiryPeriod?.startDate),
          consultas_fin: dia(t.enquiryPeriod?.endDate),
          estado_items: [...new Set((t.items ?? []).map((i) => i.statusDetails))],
          bases_integradas: dia(docs.find((d) => /Bases Integradas/i.test(d.title ?? ''))?.datePublished),
          pliego_absolucion: dia(docs.find((d) => d.documentType === 'clarifications')?.datePublished),
          evaluacion: dia(docs.find((d) => d.documentType === 'evaluationReports')?.datePublished),
          buena_pro: dia(docs.find((d) => d.documentType === 'awardNotice')?.datePublished),
          adjudicaciones: (c.awards ?? []).length,
          contratos: (c.contracts ?? []).length,
          entidad: t.procuringEntity?.name,
          valor: t.value,
        });
        const archivo = nomenclatura.replace(/[^A-Za-z0-9-]+/g, '_');
        await writeFile(`tests/cartera/fixtures/ocds/${archivo}.json`, JSON.stringify(paquete, null, 1));
      }
    } catch (e) {
      fila.error = String(e.message ?? e);
    }
    filas.push(fila);
    process.stdout.write(`${fila.ocid ? '✔' : '✘'} ${nomenclatura}\n`);
    await dormir(PAUSA_MS);
  }
  await writeFile('docs/cartera_verificacion_datos.json', JSON.stringify(filas, null, 1));
  const n = filas.length, ok = filas.filter((f) => f.ocid).length;
  console.log(`\nEncontrados: ${ok} de ${n}. Detalle en docs/cartera_verificacion_datos.json`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
