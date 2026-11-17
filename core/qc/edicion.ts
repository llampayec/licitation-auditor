import type { DB } from '@/lib/db';
import { REGLAS } from './reglas';
import { bitacora, obtenerRevision, requisitoPorCodigo, requisitosDe } from './repo';
import { CATEGORIAS, type Categoria, type FilaRequisito } from './tipos';

/** Edición de requisitos por el auditor. Cada cambio queda en la bitácora con autor, antes y después. */

export interface CambiosRequisito {
  categoria?: Categoria;
  eliminatorio?: boolean;
  peso?: number;
  descripcion?: string;
  condicion?: string;
  criterio?: string;
}

const CAMPOS: Record<keyof CambiosRequisito, keyof FilaRequisito> = {
  categoria: 'categoria',
  eliminatorio: 'eliminatorio',
  peso: 'peso',
  descripcion: 'descripcion',
  condicion: 'condicion',
  criterio: 'criterio',
};

export function editarRequisito(db: DB, revisionId: string, codigo: string, cambios: CambiosRequisito, usuario: string, motivo?: string) {
  const r = requisitoPorCodigo(db, revisionId, codigo);
  if (!r) throw new Error('El requisito no existe.');
  if (cambios.categoria && !CATEGORIAS.includes(cambios.categoria)) throw new Error('Categoría no válida.');
  if (cambios.peso !== undefined && !(cambios.peso >= 0 && cambios.peso <= 100)) throw new Error('El peso debe estar entre 0 y 100.');
  db.transaction(() => {
    for (const [campo, valor] of Object.entries(cambios) as [keyof CambiosRequisito, unknown][]) {
      if (valor === undefined) continue;
      const col = CAMPOS[campo];
      const nuevo = typeof valor === 'boolean' ? (valor ? 1 : 0) : valor;
      const antes = r[col];
      if (String(antes) === String(nuevo)) continue;
      db.prepare(`UPDATE qc_requisitos SET ${col} = ? WHERE revision_id = ? AND codigo = ?`).run(nuevo, revisionId, codigo);
      bitacora(db, revisionId, null, 'requisito_editado', codigo, col, String(antes), String(nuevo), motivo ?? null, usuario);
    }
    if (r.estado_revision === 'aprobado' || r.estado_revision === 'borrador') {
      db.prepare(`UPDATE qc_requisitos SET estado_revision = 'editado' WHERE revision_id = ? AND codigo = ? AND estado_revision IN ('aprobado','borrador')`).run(revisionId, codigo);
    }
    // Cambiar un requisito exige una nueva aprobación antes de la siguiente corrida.
    db.prepare('UPDATE qc_revisiones SET requisitos_aprobados_en = NULL, requisitos_aprobados_por = NULL WHERE id = ?').run(revisionId);
  })();
}

export function eliminarRequisito(db: DB, revisionId: string, codigo: string, usuario: string, motivo?: string) {
  const r = requisitoPorCodigo(db, revisionId, codigo);
  if (!r) throw new Error('El requisito no existe.');
  db.transaction(() => {
    db.prepare(`UPDATE qc_requisitos SET estado_revision = 'eliminado' WHERE revision_id = ? AND codigo = ?`).run(revisionId, codigo);
    bitacora(db, revisionId, null, 'requisito_eliminado', codigo, null, r.descripcion, null, motivo ?? null, usuario);
    db.prepare('UPDATE qc_revisiones SET requisitos_aprobados_en = NULL, requisitos_aprobados_por = NULL WHERE id = ?').run(revisionId);
  })();
}

export function anadirRequisito(
  db: DB,
  revisionId: string,
  datos: { categoria: Categoria; descripcion: string; condicion?: string; eliminatorio?: boolean; peso?: number },
  usuario: string,
): string {
  if (!obtenerRevision(db, revisionId)) throw new Error('La revisión no existe.');
  if (!CATEGORIAS.includes(datos.categoria)) throw new Error('Categoría no válida.');
  if (datos.descripcion.trim().length < 3) throw new Error('Escriba la descripción del requisito.');
  const n = requisitosDe(db, revisionId, true).length + 1;
  const codigo = `REQ-${String(n).padStart(3, '0')}`;
  db.transaction(() => {
    db.prepare(
      `INSERT INTO qc_requisitos (revision_id, codigo, orden, categoria, eliminatorio, peso, descripcion, condicion, estado_revision)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'anadido_manual')`,
    ).run(
      revisionId,
      codigo,
      n,
      datos.categoria,
      (datos.eliminatorio ?? REGLAS.eliminatorio_por_defecto[datos.categoria] ?? false) ? 1 : 0,
      datos.peso ?? REGLAS.pesos_por_defecto[datos.categoria] ?? 1,
      datos.descripcion.trim(),
      datos.condicion?.trim() ?? '',
    );
    bitacora(db, revisionId, null, 'requisito_anadido', codigo, null, null, datos.descripcion.trim(), null, usuario);
    db.prepare('UPDATE qc_revisiones SET requisitos_aprobados_en = NULL, requisitos_aprobados_por = NULL WHERE id = ?').run(revisionId);
  })();
  return codigo;
}
