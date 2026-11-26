import type { DB } from '@/lib/db';
import type { FuenteOficial } from './oficial';

/**
 * Lo que el registro oficial propone para una obra, antes de que alguien lo confirme.
 *
 * Buscar en Infobras cuesta decidir: el nombre del certificado casi nunca es el nombre oficial, y
 * el buscador devuelve como mucho cinco obras por término. Hacer esa búsqueda cuarenta veces
 * durante una revisión es lo que convierte el contraste en algo que no se hace nunca.
 *
 * Así que se busca por lote, antes, y lo encontrado queda aquí esperando. Quien verifica no busca:
 * mira una propuesta con su nombre oficial, su CUI y su plazo, y dice si es o no es. Lo que
 * confirma pasa a `rep_experiencias.oficial_*` con su nombre y su fecha; lo que no, se queda aquí
 * sin ensuciar nada.
 */
export interface Candidato {
  id: string;
  experiencia_id: string;
  fuente: FuenteOficial;
  codigo: string | null;
  cui: string | null;
  snip: string | null;
  nombre: string;
  entidad: string | null;
  estado: string | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  contratista: string | null;
  ubicacion: string | null;
  parecido: number;
  termino: string | null;
  buscado_en: string;
}

export type NuevoCandidato = Omit<Candidato, 'id' | 'buscado_en'>;

function siguienteId(db: DB): string {
  const r = db.prepare("SELECT id FROM rep_oficial_candidatos ORDER BY id DESC LIMIT 1").get() as { id: string } | undefined;
  const n = r ? Number(r.id.slice(4)) + 1 : 1;
  return `CAN-${String(n).padStart(4, '0')}`;
}

/** Guarda lo encontrado para una obra, reemplazando lo que hubiera de esa misma fuente. */
export function guardarCandidatos(db: DB, experienciaId: string, fuente: FuenteOficial, lista: NuevoCandidato[]): number {
  const ahora = new Date().toISOString();
  const borrar = db.prepare('DELETE FROM rep_oficial_candidatos WHERE experiencia_id = ? AND fuente = ?');
  const meter = db.prepare(
    `INSERT INTO rep_oficial_candidatos
       (id, experiencia_id, fuente, codigo, cui, snip, nombre, entidad, estado, fecha_inicio, fecha_fin,
        contratista, ubicacion, parecido, termino, buscado_en)
     VALUES (@id, @experiencia_id, @fuente, @codigo, @cui, @snip, @nombre, @entidad, @estado, @fecha_inicio,
             @fecha_fin, @contratista, @ubicacion, @parecido, @termino, @buscado_en)
     ON CONFLICT (experiencia_id, fuente, codigo) DO NOTHING`,
  );
  const todo = db.transaction((xs: NuevoCandidato[]) => {
    borrar.run(experienciaId, fuente);
    let n = 0;
    for (const x of xs) {
      meter.run({ ...x, id: siguienteId(db), buscado_en: ahora });
      n++;
    }
    return n;
  });
  return todo(lista);
}

/** Los candidatos de una obra, del más parecido al menos. */
export function candidatosDe(db: DB, experienciaId: string): Candidato[] {
  return db
    .prepare('SELECT * FROM rep_oficial_candidatos WHERE experiencia_id = ? ORDER BY parecido DESC, nombre')
    .all(experienciaId) as Candidato[];
}

/** Cuántas obras del profesional ya tienen una propuesta esperando confirmación. */
export function conPropuesta(db: DB, profesionalId: string): Set<string> {
  const filas = db
    .prepare(
      `SELECT DISTINCT c.experiencia_id FROM rep_oficial_candidatos c
         JOIN rep_experiencias e ON e.id = c.experiencia_id
        WHERE e.profesional_id = ? AND e.oficial_consultado_en IS NULL`,
    )
    .all(profesionalId) as { experiencia_id: string }[];
  return new Set(filas.map((f) => f.experiencia_id));
}
