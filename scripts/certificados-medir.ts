/**
 * Mide cuánto acierta el lector de certificados, por el camino que usa la plataforma.
 *
 * El patrón son las obras que GBO ya tenía fechadas: si lo que se lee del papel coincide con lo que
 * ellos registraron, el lector es fiable. Eso da un número en vez de una impresión.
 *
 * Correrlo en la máquina donde vive la plataforma: el reconocimiento depende de qué hay instalado
 * ahí —Tesseract nativo o el lector en JavaScript, y con qué idiomas—, de modo que medirlo en otro
 * lado da un número que no es el que se va a obtener.
 *
 *   npx tsx scripts/certificados-medir.ts            mide con el lector local
 *   npx tsx scripts/certificados-medir.ts --ia       mide con el modelo que ve la página
 *   npx tsx scripts/certificados-medir.ts --aplicar  además guarda los periodos leídos
 */
import path from 'node:path';
import { cargarEnv } from '../lib/env';
import { abrirBase } from '../lib/db';
import { raizRepositorio } from '../core/repositorio/repo';
import { modoLector, reconocerPagina } from '../core/qc/extraccion';
import { configVision, leerCertificadoConIA } from '../core/repositorio/lecturaIA';
import { configIA } from '../core/qc/ia/cliente';
import { leerCertificado } from '../core/repositorio/lecturaCertificado';

cargarEnv();

const aplicar = process.argv.includes('--aplicar');
const conIA = process.argv.includes('--ia');
/** Para probar la configuración con unos pocos antes de gastar las 56 llamadas. */
const limite = Number(process.argv.find((a) => a.startsWith('--limite='))?.split('=')[1] ?? 0);
const db = abrirBase(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');
// La misma raíz que usa la plataforma, para no inventar una ruta distinta a la real.
const raiz = raizRepositorio();

interface Fila {
  doc: string; ruta: string; fuente: string; pagina_desde: number; pagina_hasta: number | null;
  exp: string; fecha_inicio: string | null; fecha_fin: string | null; nombres: string; objeto: string;
}

const filas = db
  .prepare(
    `SELECT d.id doc, f.ruta, f.id fuente, d.pagina_desde, d.pagina_hasta, e.id exp, e.fecha_inicio, e.fecha_fin,
            p.nombres, e.objeto
     FROM rep_documentos d
     JOIN rep_experiencias e ON e.id = d.experiencia_id
     JOIN rep_fuentes f ON f.id = d.fuente_id
     JOIN rep_profesionales p ON p.id = d.profesional_id
     WHERE (d.tipo LIKE '%ertificado%' OR d.tipo LIKE '%onstancia%') AND d.pagina_desde IS NOT NULL
     ORDER BY d.pagina_desde`,
  )
  .all() as Fila[];
const aMedir = limite > 0 ? filas.slice(0, limite) : filas;

/**
 * Guarda el periodo leído, sin pisar lo que una persona confirmó.
 *
 * Una lectura automática no puede reemplazar a alguien que miró el papel: volver a correr la
 * medición no debe borrar ese trabajo. Solo escribe donde no hay nada o donde lo que hay salió de
 * otra lectura automática.
 */
const guardar = db.prepare(
  `UPDATE rep_documentos SET periodo_desde = ?, periodo_hasta = ?, periodo_origen = 'OCR'
   WHERE id = ? AND (periodo_origen IS NULL OR periodo_origen = 'OCR')`,
);

let ok = 0, mal = 0, patronIlegible = 0, recuperados = 0, ilegibles = 0;
const diferencias: string[] = [];

// Qué modelo ve imágenes lo decide el lector, no cada script que lo llama.
const cfg = conIA ? configVision() : configIA();
console.log(
  conIA
    ? `Lector: ${cfg.proveedor} · ${cfg.modelo} · ${limite > 0 ? limite : filas.length} certificados\n`
    : `Lector: ${await modoLector()} · ${limite > 0 ? limite : filas.length} certificados\n`,
);
if (conIA && cfg.proveedor === 'simulado') {
  console.error(
    'El proveedor de IA es «simulado»: no se va a llamar a nadie y todo saldrá ilegible.\n' +
      'Revise AI_PROVIDER y GROQ_API_KEY en el archivo .env.',
  );
  process.exit(1);
}
let gastoEntrada = 0;
let gastoSalida = 0;
let reusadas = 0;
let cortado = -1;

for (const [i, x] of aMedir.entries()) {
  const archivo = path.join(raiz, x.ruta);
  let leido: string[] | null = null;
  let motivo = '';
  if (conIA) {
    try {
      const r = await leerCertificadoConIA(archivo, x.pagina_desde, cfg, { db, fuenteId: x.fuente });
      if (!r) motivo = 'no se pudo rasterizar la página';
      else {
        gastoEntrada += r.uso.entrada;
        gastoSalida += r.uso.salida;
        if (r.deCache) reusadas++;
        if (r.datos.desde && r.datos.hasta) leido = [r.datos.desde, r.datos.hasta];
        else motivo = r.datos.es_certificado ? 'el modelo no halló un periodo' : 'el modelo dice que no es un certificado';
      }
    } catch (e) {
      // Callar el error era reportar «ilegible» cuando en realidad la llamada ni se hizo.
      motivo = e instanceof Error ? e.message : String(e);
      // Seguir después del límite diario no mide nada: cuenta como ilegibles páginas que ni se
      // intentaron y ensucia el resultado. Mejor cortar y decir hasta dónde se llegó.
      if (/límite diario/i.test(motivo)) {
        cortado = i;
        console.log(`\n  ${motivo}`);
        console.log(`  Se midieron ${i} de ${aMedir.length}. Las lecturas logradas quedaron guardadas: al repetir, solo se pagan las que faltan.`);
        break;
      }
    }
  } else {
    // Solo las páginas del certificado. Leer el expediente entero para quedarse con una era la
    // diferencia entre unos minutos y varias horas.
    let texto = '';
    for (let pg = x.pagina_desde; pg <= (x.pagina_hasta ?? x.pagina_desde); pg++) {
      try {
        const r = await reconocerPagina(archivo, pg);
        texto += `${r.texto}\n`;
      } catch {
        /* esa página queda ilegible */
      }
    }
    const r = leerCertificado(texto);
    if (r.desde?.valor && r.hasta?.valor) leido = [r.desde.valor, r.hasta.valor];
  }
  const tenia = x.fecha_inicio && x.fecha_fin;

  if (tenia) {
    if (!leido) patronIlegible++;
    else if (leido[0] === x.fecha_inicio && leido[1] === x.fecha_fin) ok++;
    else {
      mal++;
      diferencias.push(
        `  ${x.nombres.slice(0, 26).padEnd(26)} registrado ${x.fecha_inicio}→${x.fecha_fin}  papel ${leido[0]}→${leido[1]}  ${x.objeto.slice(0, 32)}`,
      );
    }
  } else if (leido) recuperados++;
  else ilegibles++;

  if (aplicar && leido) guardar.run(leido[0], leido[1], x.doc);
  const marca = !leido ? 'ilegible' : tenia ? (leido[0] === x.fecha_inicio && leido[1] === x.fecha_fin ? 'coincide' : 'DIFIERE') : 'recuperado';
  console.log(
    `  ${String(i + 1).padStart(2)}/${aMedir.length}  ${marca.padEnd(10)} ${x.nombres.slice(0, 28)}` +
      (marca === 'ilegible' && motivo ? `\n        ${motivo.slice(0, 180)}` : ''),
  );
}

const medidas = cortado >= 0 ? cortado : aMedir.length;
const base = ok + mal;
console.log(`\n\n=== PRECISIÓN, sobre las ${medidas} páginas que alcanzaron a leerse`);
console.log(`  coincide exacto     ${ok}`);
console.log(`  difiere             ${mal}`);
console.log(`  no se pudo leer     ${patronIlegible}`);
if (base) console.log(`  acierto             ${Math.round((ok / base) * 100)} % de lo que se atreve a informar`);
console.log('\n=== RECUPERACIÓN, obras que no tenían fechas');
console.log(`  periodo recuperado  ${recuperados}`);
console.log(`  siguen ilegibles    ${ilegibles}`);
if (diferencias.length) {
  console.log('\n=== DONDE EL PAPEL Y EL REGISTRO NO COINCIDEN');
  for (const d of diferencias) console.log(d);
}
if (conIA) {
  console.log(`\nConsumo: ${gastoEntrada} tokens de entrada, ${gastoSalida} de salida`);
  if (reusadas) console.log(`  ${reusadas} ${reusadas === 1 ? 'página reutilizada' : 'páginas reutilizadas'} de lecturas ya guardadas, sin costo`);
}
if (!aplicar) console.log('\n(solo medición; con --aplicar guarda los periodos leídos)');
