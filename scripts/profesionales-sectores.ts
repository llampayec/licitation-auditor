/**
 * Propone el tipo de obra de cada profesional a partir de su experiencia cargada.
 *
 * El dato ya está: cada experiencia dice qué obra fue («Carretera Ayacucho – Abancay», «I.E. Rosa
 * de Santa María»). Pedirle a alguien que etiquete a mano lo que el texto ya dice es trabajo
 * inventado. Esto lee ese texto y propone; la ficha de cada profesional queda editable, porque una
 * palabra clave acierta la mayoría de las veces y no todas.
 *
 * Se vuelve a correr cuando entra experiencia nueva: solo escribe sobre quien no tenga nada puesto,
 * salvo que se pase --rehacer.
 *
 *   npx tsx scripts/profesionales-sectores.ts            ver la propuesta, sin escribir
 *   npx tsx scripts/profesionales-sectores.ts --aplicar  escribirla
 */
import { abrirBase } from '../lib/db';
import { escribirSectores, leerSectores, NOMBRE_SECTOR } from '../core/cartera/clasificacion';

/**
 * Se clasifica obra por obra y gana la primera señal, no sobre todo el texto junto.
 *
 * «Mejoramiento de la Escuela PNP Puente Piedra» es un colegio: leído en bloque con las demás
 * obras, la palabra «Puente» lo convertía en carretera. El orden de la lista es el de
 * especificidad, y la primera que acierta cierra esa obra.
 */
const SENALES: [string, RegExp][] = [
  ['COLEGIOS', /\b(i\.?e\.?|instituci[oó]n educativa|colegio|escuela|educativ|universidad|facultad|unalm|unmsm|iest|pronied|bicentenario|emblem[aá]tic)/i],
  ['HOSPITALES', /\b(hospital|establecimiento de salud|ee\.?ss\.?|centro de salud|posta|essalud|minsa)\b/i],
  ['SANEAMIENTO', /\b(saneamiento|agua potable|alcantarillado|ptar|ptap|desag[üu]e|agua y)\b/i],
  ['CARRETERA', /\b(carretera|puente|vial|v[ií]a |pavimento|tramo|km\b|camino|transitabilidad|trocha)/i],
  // Suelos y geotecnia van con «Energía y otras infraestructuras», como en el prompt (7/12).
  ['ENERGIA', /\b(mec[aá]nica de suelos|estudio de suelos|diamantina|perforacion|calicata)/i],
];

const db = abrirBase(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');
const aplicar = process.argv.includes('--aplicar');
const rehacer = process.argv.includes('--rehacer');

const profesionales = db.prepare('SELECT id, nombres, especialidad, sectores FROM rep_profesionales ORDER BY nombres').all() as {
  id: string;
  nombres: string;
  especialidad: string | null;
  sectores: string | null;
}[];

let escritos = 0;
let sinSenal = 0;

for (const p of profesionales) {
  const ya = leerSectores(p.sectores);
  if (ya.length > 0 && !rehacer) continue;

  const obras = (db.prepare('SELECT objeto, notas FROM rep_experiencias WHERE profesional_id = ?').all(p.id) as { objeto: string | null; notas: string | null }[]).map(
    (e) => `${e.objeto ?? ''} ${e.notas ?? ''}`,
  );

  const hallados = obras.map((t) => SENALES.find(([, re]) => re.test(t))?.[0]).filter((x): x is string => !!x);
  const csv = escribirSectores(hallados);

  if (!csv) {
    sinSenal++;
    console.log(`  —  ${p.nombres.padEnd(34)} sin señal en sus ${obras.length} ${obras.length === 1 ? 'obra' : 'obras'}`);
    continue;
  }
  console.log(`  ✓  ${p.nombres.padEnd(34)} ${leerSectores(csv).map((s) => NOMBRE_SECTOR[s]).join(', ')}`);
  if (aplicar) {
    db.prepare('UPDATE rep_profesionales SET sectores = ? WHERE id = ?').run(csv, p.id);
    escritos++;
  }
}

console.log(`\n${profesionales.length} profesionales · ${sinSenal} sin señal · ${aplicar ? `${escritos} escritos` : 'nada escrito (use --aplicar)'}`);
