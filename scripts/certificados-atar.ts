/**
 * Propone a qué obra pertenece cada certificado que quedó suelto, leyéndolo con el modelo que ve
 * la página.
 *
 * El emparejamiento ciego de la plataforma se niega a elegir cuando dos certificados puntúan
 * igual, y con cuatro certificados de la misma constructora para cuatro obras distintas eso pasa
 * siempre: el título del documento no distingue nada. Lo que sí distingue es lo que dice el papel,
 * y para eso hay que leerlo.
 *
 * El script de medición no sirve aquí y no es un defecto suyo: mide la lectura contra la
 * experiencia ya registrada, de modo que su consulta exige el vínculo que a estos justamente les
 * falta. Son dos trabajos distintos —medir y identificar— y este es el segundo.
 *
 * Nunca adivina. Propone solo cuando una obra gana con margen; si dos quedan cerca, lo dice y lo
 * deja para una persona, porque atar mal un certificado es peor que no atarlo.
 *
 *   npx tsx scripts/certificados-atar.ts             propone, sin tocar nada
 *   npx tsx scripts/certificados-atar.ts --aplicar   además guarda los vínculos que ganaron claro
 *   npx tsx scripts/certificados-atar.ts --limite=5  prueba con unos pocos antes de gastar llamadas
 */
import path from 'node:path';
import { cargarEnv } from '../lib/env';
import { abrirBase } from '../lib/db';
import { raizRepositorio } from '../core/repositorio/repo';
import { configVision, leerDocumentoConIA, type CertificadoLeido } from '../core/repositorio/lecturaIA';
import { candidatosObra, desempatarPorPeriodo, unico, type ObraRepo } from '../core/repositorio/analisis';
import type { LecturaCertificado } from '../core/repositorio/lecturaCertificado';
import { ACREDITAN } from '../core/repositorio/verificacion';

cargarEnv();

const aplicar = process.argv.includes('--aplicar');
const limite = Number(process.argv.find((a) => a.startsWith('--limite='))?.split('=')[1] ?? 0);
const db = abrirBase(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');
const raiz = raizRepositorio();

interface Suelto {
  doc: string; titulo: string; ruta: string; fuente: string; pagina_desde: number; pagina_hasta: number | null;
  periodo_desde: string | null; periodo_hasta: string | null; periodo_origen: string | null;
  profesional: string; nombres: string;
}

const sueltos = db
  .prepare(
    `SELECT d.id doc, d.titulo, f.ruta, f.id fuente, d.pagina_desde, d.pagina_hasta,
            d.periodo_desde, d.periodo_hasta, d.periodo_origen,
            p.id profesional, p.nombres
       FROM rep_documentos d
       JOIN rep_fuentes f ON f.id = d.fuente_id
       JOIN rep_profesionales p ON p.id = d.profesional_id
      WHERE d.experiencia_id IS NULL AND d.pagina_desde IS NOT NULL
        AND (d.tipo LIKE '%ertificado%' OR d.tipo LIKE '%onstancia%')
      ORDER BY p.nombres, d.pagina_desde`,
  )
  .all() as Suelto[];

const aLeer = limite > 0 ? sueltos.slice(0, limite) : sueltos;

/** Las obras del profesional, y cuáles ya tienen un papel que las acredite. */
function obrasDe(profesionalId: string): { obras: ObraRepo[]; conPapel: Set<string> } {
  const obras = db
    .prepare('SELECT id, objeto, contratante, fecha_inicio, fecha_fin FROM rep_experiencias WHERE profesional_id = ?')
    .all(profesionalId) as ObraRepo[];
  const docs = db
    .prepare('SELECT tipo, experiencia_id FROM rep_documentos WHERE profesional_id = ? AND experiencia_id IS NOT NULL')
    .all(profesionalId) as { tipo: string; experiencia_id: string }[];
  return { obras, conPapel: new Set(docs.filter((d) => ACREDITAN.test(d.tipo)).map((d) => d.experiencia_id)) };
}

/**
 * Lo que leyó el modelo, con la forma que espera el emparejamiento.
 *
 * El emparejamiento se escribió contra el lector local, que guarda junto a cada dato el fragmento
 * del papel donde lo halló. El modelo no devuelve ese fragmento, y decir que lo devuelve sería
 * afirmar algo falso en la única columna que existe para poder ir a comprobar.
 */
function comoLectura(c: CertificadoLeido): LecturaCertificado {
  const d = (v: string | null) => (v ? { valor: v, donde: 'lectura del modelo, sin cita del papel' } : null);
  return {
    persona: d(c.persona), empleador: d(c.empleador), obra: d(c.obra),
    desde: d(c.desde), hasta: d(c.hasta), cui: d(c.cui), snip: d(c.snip),
    colegiatura: d(c.colegiatura), esCertificado: c.es_certificado,
  };
}

const atar = db.prepare(
  `UPDATE rep_documentos SET experiencia_id = ?,
     periodo_desde = COALESCE(periodo_desde, ?), periodo_hasta = COALESCE(periodo_hasta, ?),
     periodo_origen = CASE WHEN periodo_origen IS NULL THEN 'OCR' ELSE periodo_origen END
   WHERE id = ? AND experiencia_id IS NULL`,
);

const cfg = configVision();
if (cfg.proveedor === 'simulado') {
  console.error('El proveedor de IA es «simulado»: no se va a llamar a nadie.\nRevise AI_PROVIDER y GROQ_API_KEY en el archivo .env.');
  process.exit(1);
}

console.log(`Lector: ${cfg.proveedor} · ${cfg.modelo} · ${aLeer.length} certificados sueltos\n`);

let propuestos = 0, ambiguos = 0, fallidos = 0, reusadas = 0, aplicados = 0, cortado = -1;

for (const [i, x] of aLeer.entries()) {
  const archivo = path.join(raiz, x.ruta);
  console.log(`${x.nombres} · p.${x.pagina_desde} · ${x.titulo.slice(0, 54)}`);
  try {
    // El documento, no su primera página: un rango puede traer el certificado de otra persona
    // antes que el de quien lo presenta.
    const leidas = await leerDocumentoConIA(archivo, x.pagina_desde, x.pagina_hasta ?? x.pagina_desde, cfg, { db, fuenteId: x.fuente }, { esperaA: x.nombres });
    if (leidas.length === 0) { console.log('   no se pudo rasterizar ninguna página\n'); fallidos++; continue; }
    reusadas += leidas.filter((l) => l.deCache).length;
    // El bucle se detiene en cuanto encuentra el certificado de quien presenta el documento, así
    // que la última lectura es la suya; si ninguna lo era, es la última que se intentó.
    const r = leidas.at(-1)!;
    if (!r.datos.es_certificado) { console.log('   ninguna página del documento es un certificado\n'); fallidos++; continue; }
    if (leidas.length > 1) console.log(`   (su certificado está en la página ${x.pagina_desde + leidas.length - 1}, no en la primera del rango)`);

    const { obras, conPapel } = obrasDe(x.profesional);
    const cand = candidatosObra(comoLectura(r.datos), obras);
    console.log(`   lee: «${(r.datos.obra ?? '—').slice(0, 58)}»${r.datos.empleador ? ` · ${r.datos.empleador.slice(0, 34)}` : ''}`);

    // Dos tramos seguidos de la misma obra se llaman igual y empatan siempre. El periodo del papel
    // los separa, y cuando el papel cubre a los dos eso también hay que decirlo.
    let gana = unico(cand);
    let porFecha = false;
    if (!gana && cand.length > 1) {
      const tope = cand[0]!.parecido;
      const empatados = cand.filter((c) => tope - c.parecido < 0.08).map((c) => c.valor);
      const d = desempatarPorPeriodo(empatados, r.datos.desde, r.datos.hasta);
      if (d?.tipo === 'gana') {
        gana = d.valor;
        porFecha = true;
      } else if (d?.tipo === 'cubre_varias') {
        ambiguos++;
        console.log(`   el papel dice ${r.datos.desde} → ${r.datos.hasta} y eso cubre ${d.valores.length} obras suyas:`);
        for (const o of d.valores) console.log(`      ${o.fecha_inicio}→${o.fecha_fin}  ${o.objeto.slice(0, 52)}`);
        console.log('   una hoja que acredita dos tramos necesita un registro por obra: lo ata una persona\n');
        continue;
      }
    }

    if (!gana) {
      ambiguos++;
      if (cand.length === 0) console.log('   ninguna obra suya se le parece: hay que mirarlo\n');
      else {
        console.log('   empatan, no elige:');
        for (const c of cand.slice(0, 3)) console.log(`      ${c.parecido.toFixed(2)}  ${c.valor.objeto.slice(0, 56)}`);
        console.log();
      }
      continue;
    }

    if (conPapel.has(gana.id)) {
      ambiguos++;
      console.log(`   gana una obra que YA tiene certificado: ${gana.objeto.slice(0, 50)}`);
      console.log('   puede ser un duplicado, o estar mal atado el otro: lo decide una persona\n');
      continue;
    }

    propuestos++;
    console.log(`   → ${porFecha ? 'por fecha' : cand[0]!.parecido.toFixed(2)}  ${gana.objeto.slice(0, 56)}`);
    if (aplicar) {
      const info = atar.run(gana.id, r.datos.desde, r.datos.hasta, x.doc);
      if (info.changes > 0) { aplicados++; console.log('   atado'); }
    }
    console.log();
  } catch (e) {
    const motivo = e instanceof Error ? e.message : String(e);
    console.log(`   ${motivo}\n`);
    // Seguir tras el límite diario solo acumula fallos de páginas que ni se intentaron.
    if (/límite diario/i.test(motivo)) {
      cortado = i;
      console.log(`Se leyeron ${i} de ${aLeer.length}. Lo leído quedó guardado: al repetir solo se pagan las que faltan.`);
      break;
    }
    fallidos++;
  }
}

const vistos = cortado >= 0 ? cortado : aLeer.length;
console.log(`\nDe ${vistos}: ${propuestos} con obra clara · ${ambiguos} para mirar a mano · ${fallidos} sin lectura · ${reusadas} de caché`);
if (aplicar) console.log(`Atados: ${aplicados}`);
else if (propuestos > 0) console.log('(solo propuesta; con --aplicar guarda los vínculos que ganaron claro)');
