import type { DB } from '@/lib/db';
import type { CertificadoLeido } from './lecturaIA';

/**
 * Las lecturas de página ya hechas, para no volver a pagarlas.
 *
 * Una página escaneada no cambia nunca. Leerla cuesta una llamada al modelo, y sin esto cada
 * corrida de la medición volvía a pagar las mismas 56. Guardada, la lectura es permanente y el
 * gasto ocurre una vez en la vida de ese papel.
 *
 * La llave lleva la versión de la instrucción: cuando el prompt mejora, las lecturas viejas no se
 * borran —siguen siendo lo que se leyó entonces— pero dejan de contar como la vigente, y la página
 * se vuelve a leer con la nueva.
 */

export interface LecturaGuardada {
  id: string;
  fuente_id: string;
  pagina: number;
  instruccion: string;
  modelo: string;
  datos: CertificadoLeido;
  leido_en: string;
}

function siguienteId(db: DB): string {
  const f = db.prepare("SELECT MAX(CAST(SUBSTR(id, 5) AS INTEGER)) AS n FROM rep_lecturas").get() as { n: number | null };
  return `LEC-${String((f.n ?? 0) + 1).padStart(4, '0')}`;
}

export function lecturaDe(db: DB, fuenteId: string, pagina: number, instruccion: string): LecturaGuardada | null {
  const r = db
    .prepare('SELECT * FROM rep_lecturas WHERE fuente_id = ? AND pagina = ? AND instruccion = ?')
    .get(fuenteId, pagina, instruccion) as (Omit<LecturaGuardada, 'datos'> & { datos: string }) | undefined;
  if (!r) return null;
  try {
    return { ...r, datos: JSON.parse(r.datos) as CertificadoLeido };
  } catch {
    return null; // una lectura ilegible en la base vale lo mismo que no tenerla
  }
}

export function guardarLectura(
  db: DB,
  fuenteId: string,
  pagina: number,
  instruccion: string,
  modelo: string,
  datos: CertificadoLeido,
): void {
  db.prepare(
    `INSERT INTO rep_lecturas (id, fuente_id, pagina, instruccion, modelo, datos, dudosos, leido_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (fuente_id, pagina, instruccion)
     DO UPDATE SET modelo = excluded.modelo, datos = excluded.datos, dudosos = excluded.dudosos, leido_en = excluded.leido_en`,
  ).run(
    siguienteId(db),
    fuenteId,
    pagina,
    instruccion,
    modelo,
    JSON.stringify(datos),
    datos.dudosos.length ? datos.dudosos.join(',') : null,
    new Date().toISOString(),
  );
}

/** Cuántas páginas hay leídas y con qué modelo, para saber qué hay guardado sin volver a mirar. */
export function resumenLecturas(db: DB): { total: number; conDudas: number; modelos: string[] } {
  const total = db.prepare('SELECT COUNT(*) n FROM rep_lecturas').get() as { n: number };
  const dudas = db.prepare('SELECT COUNT(*) n FROM rep_lecturas WHERE dudosos IS NOT NULL').get() as { n: number };
  const modelos = db.prepare('SELECT DISTINCT modelo FROM rep_lecturas').all() as { modelo: string }[];
  return { total: total.n, conDudas: dudas.n, modelos: modelos.map((m) => m.modelo) };
}
