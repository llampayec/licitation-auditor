/**
 * Propone a qué obra acredita cada certificado, cruzando el empleador con el contratante.
 *
 * El certificado nombra a quien lo firmó —«Certificado de trabajo · Consorcio Vial Chachapoyas»— y
 * la experiencia nombra la obra —«Carretera Ingenio – Chachapoyas»—. Lo que une a los dos es el
 * campo `contratante` de la experiencia, que trae ese mismo empleador. Medido sobre los 69
 * certificados cargados, los 69 encuentran su contratante.
 *
 * Solo ata lo inequívoco. Si un profesional tiene dos obras con el mismo contratante, el
 * certificado podría ser de cualquiera de las dos: eso queda para que lo diga una persona.
 *
 *   npx tsx scripts/certificados-vincular.ts            ver la propuesta
 *   npx tsx scripts/certificados-vincular.ts --aplicar  escribirla
 */
import { abrirBase } from '../lib/db';

const ACREDITAN = /certificado de (trabajo|servicios)|constancia/i;

/** Lo que queda después del último «·» del título: el empleador que firmó. */
const empleadorDe = (titulo: string): string => (titulo.split('·').pop() ?? titulo).trim();

/** Comparación tolerante: sin tildes, sin puntuación y sin las formas societarias. */
const llave = (t: string): string =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(s\.?a\.?c?\.?|s\.?r\.?l\.?|e\.?i\.?r\.?l\.?|ltda?\.?)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const db = abrirBase(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');
const aplicar = process.argv.includes('--aplicar');

const docs = db
  .prepare('SELECT id, tipo, titulo, profesional_id, experiencia_id FROM rep_documentos WHERE profesional_id IS NOT NULL')
  .all() as { id: string; tipo: string; titulo: string; profesional_id: string; experiencia_id: string | null }[];

let atados = 0;
let ambiguos = 0;
let huerfanos = 0;

for (const d of docs) {
  if (!ACREDITAN.test(d.tipo) || d.experiencia_id) continue;

  const emp = llave(empleadorDe(d.titulo));
  const exp = db
    .prepare('SELECT id, contratante, objeto FROM rep_experiencias WHERE profesional_id = ?')
    .all(d.profesional_id) as { id: string; contratante: string | null; objeto: string | null }[];

  // Primero el nombre idéntico. «Consorcio Supervisor Vial» es prefijo de «Consorcio Supervisor
  // Vial Cubantia», así que buscar por contención encuentra dos donde hay una.
  const exactas = exp.filter((e) => llave(e.contratante ?? '') === emp);
  const candidatas =
    exactas.length === 1
      ? exactas
      : exp.filter((e) => {
          const c = llave(e.contratante ?? '');
          return c.length > 4 && emp.length > 4 && (c.includes(emp) || emp.includes(c));
        });

  if (candidatas.length === 1) {
    const e = candidatas[0]!;
    console.log(`  ✓  ${empleadorDe(d.titulo).padEnd(42)} → ${(e.objeto ?? '').slice(0, 52)}`);
    if (aplicar) db.prepare('UPDATE rep_documentos SET experiencia_id = ? WHERE id = ?').run(e.id, d.id);
    atados++;
  } else if (candidatas.length > 1) {
    console.log(`  ?  ${empleadorDe(d.titulo).padEnd(42)} ${candidatas.length} obras con ese contratante: lo decide una persona`);
    ambiguos++;
  } else {
    console.log(`  —  ${empleadorDe(d.titulo).padEnd(42)} ninguna experiencia con ese contratante`);
    huerfanos++;
  }
}

console.log(`\n${atados} atados · ${ambiguos} ambiguos · ${huerfanos} sin pareja · ${aplicar ? 'escrito' : 'nada escrito (use --aplicar)'}`);
