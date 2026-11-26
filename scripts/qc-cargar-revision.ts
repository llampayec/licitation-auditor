/**
 * Carga en Control de calidad una revisión hecha a mano: requisitos de las bases, evidencia de la
 * oferta y la evaluación de cada requisito, en las mismas tablas que llena la corrida automática.
 *
 * La revisión de la CP 67-2025 (Puno) se hizo leyendo las bases y la oferta página por página el
 * 26/11/2026. El veredicto lo calcula la misma regla de la plataforma (guardarVeredicto).
 *
 *   npx tsx scripts/qc-cargar-revision.ts REV-0001 docs/qc/revision-puno.json
 *
 * Repetirlo reemplaza lo cargado antes por este script; no toca corridas automáticas.
 */
import { readFileSync } from 'node:fs';
import { cargarEnv } from '../lib/env';
import { abrirBase } from '../lib/db';
import { guardarVeredicto } from '../core/qc/etapas';

cargarEnv();
const [revision, archivo] = process.argv.slice(2);
if (!revision || !archivo) {
  console.error('Uso: npx tsx scripts/qc-cargar-revision.ts REV-0001 docs/qc/revision-puno.json');
  process.exit(1);
}

interface Item {
  categoria: string; eliminatorio: number; descripcion: string; criterio: string; evidencia_pedida: string;
  referencias: { documento: string; pagina: number; numeral: string | null }[];
  estado: 'CUMPLE' | 'NO CUMPLE' | 'NO DETERMINABLE'; razon: string;
  evidencia: { documento: string; pagina: number; extracto: string }[];
  faltante: string[]; contradicciones: string[]; numerico: string | null;
  /** En un factor de evaluación, su puntaje máximo. */
  peso?: number;
}

const items = JSON.parse(readFileSync(archivo, 'utf8')) as Item[];
const db = abrirBase(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');
const rev = db.prepare('SELECT creado_por FROM qc_revisiones WHERE id = ?').get(revision) as { creado_por: string } | undefined;
if (!rev) {
  console.error(`No existe la revisión ${revision}.`);
  process.exit(1);
}
// La revisión no la hizo una persona de GBO, y firmarla con quien creó la revisión diría que sí.
// Se firma con un usuario propio, inactivo y sin clave: existe para que el autor diga la verdad,
// no para entrar a la plataforma.
const AUTOR = 'revision-asistida';
db.prepare(
  `INSERT OR IGNORE INTO users (id, email, nombre, hash, rol, activo) VALUES (?, 'revision-asistida@plataforma.local', 'Revisión asistida', '!', 'USUARIO', 0)`,
).run(AUTOR);
const autor = AUTOR;
const CORRIDA = `${revision}-MANUAL`;
const ahora = new Date().toISOString();

db.transaction(() => {
  db.prepare('DELETE FROM qc_evaluaciones WHERE corrida_id = ?').run(CORRIDA);
  db.prepare('DELETE FROM qc_evidencias WHERE corrida_id = ?').run(CORRIDA);
  db.prepare('DELETE FROM qc_corridas WHERE id = ?').run(CORRIDA);
  db.prepare('DELETE FROM qc_requisitos WHERE revision_id = ?').run(revision);

  const req = db.prepare(
    `INSERT INTO qc_requisitos (revision_id, codigo, orden, categoria, eliminatorio, peso, descripcion, condicion, evidencia_pedida,
       documentos_esperados, criterio, numerico, vigencia, referencias, version_bases, estado_revision)
     VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, '[]', ?, ?, NULL, ?, 'Bases integradas V1', 'aprobado')`,
  );
  db.prepare(
    `INSERT INTO qc_corridas (id, revision_id, iniciada_en, terminada_en, estado, etapa, proveedor, modelo, usuario, uso, versiones)
     VALUES (?, ?, ?, ?, 'terminada', 'veredicto', 'manual', 'revisión página por página', ?, '{}', '{}')`,
  ).run(CORRIDA, revision, ahora, ahora, autor);
  const evi = db.prepare(
    `INSERT INTO qc_evidencias (corrida_id, codigo, documento, pagina, extracto, datos, fecha_doc, emisor, requisitos, confianza, origen_ocr, contradicciones)
     VALUES (?, ?, ?, ?, ?, '{}', NULL, NULL, ?, 1, 1, ?)`,
  );
  const eva = db.prepare(
    `INSERT INTO qc_evaluaciones (corrida_id, requisito, estado, razon, evidencia, faltante, contradicciones, chequeo_numerico, chequeo_vigencia,
       confianza, intentos, excepcion, instruccion, evaluada_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, 1, 1, NULL, 'revisión manual', ?)`,
  );

  let e = 0;
  items.forEach((it, i) => {
    const codigo = `REQ-${String(i + 1).padStart(3, '0')}`;
    req.run(revision, codigo, i + 1, it.categoria, it.eliminatorio, it.peso ?? 1, it.descripcion, it.evidencia_pedida, it.criterio, it.numerico, JSON.stringify(it.referencias));
    const citas = it.evidencia.map((x) => {
      const id = `EVI-${String(++e).padStart(4, '0')}`;
      evi.run(CORRIDA, id, x.documento, x.pagina, x.extracto, JSON.stringify([codigo]), JSON.stringify(it.contradicciones));
      return { evidence_id: id, document_id: x.documento, page: x.pagina, excerpt: x.extracto };
    });
    eva.run(CORRIDA, codigo, it.estado, it.razon, JSON.stringify(citas), JSON.stringify(it.faltante), JSON.stringify(it.contradicciones), ahora);
  });
  db.prepare('UPDATE qc_revisiones SET requisitos_aprobados_en = ?, requisitos_aprobados_por = ? WHERE id = ?').run(ahora, autor, revision);
})();

guardarVeredicto(db, CORRIDA);
const v = db.prepare('SELECT veredicto FROM qc_corridas WHERE id = ?').get(CORRIDA) as { veredicto: string };
console.log(`${items.length} requisitos cargados en ${revision}.`);
console.log(v.veredicto);
