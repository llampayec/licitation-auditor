import { z } from 'zod';
import type { DB } from '@/lib/db';
import { configIA, pedir } from '@/core/qc/ia/cliente';
import { cargos } from './cargos';
import { agregarFila } from './repo';

/**
 * Lee el apartado de personal clave de unas bases y lo convierte en filas del plantel.
 *
 * Es un texto corto —una o dos páginas— que se pega al momento de decidir si se postula, mucho antes
 * de que exista un expediente que revisar. Por eso no pasa por Control de calidad: ese módulo lee las
 * bases enteras y va después de armar la propuesta, que es tarde para esta pregunta.
 */

const Puesto = z.object({
  cargo: z.string().min(2).max(120),
  perfil: z.string().max(400).nullish(),
  anios_min: z.number().min(0).max(60).nullish(),
});
const Respuesta = z.object({ puestos: z.array(Puesto).max(30) });

export interface LecturaPersonal {
  agregados: number;
  puestos: { cargo: string; perfil: string | null; anios_min: number | null }[];
  proveedor: string;
}

export async function leerRequisitosDePersonal(db: DB, plantelId: string, texto: string): Promise<LecturaPersonal> {
  const cfg = configIA();
  const conocidos = cargos(db).map((c) => c.nombre);
  const r = await pedir(cfg, 'personal_extractor', { texto: texto.slice(0, 20_000), cargos_conocidos: conocidos }, Respuesta);
  const puestos = r.datos.puestos.map((p) => ({ cargo: p.cargo.trim(), perfil: p.perfil?.trim() || null, anios_min: p.anios_min ?? null }));
  db.transaction(() => {
    db.prepare('UPDATE planteles SET requisitos = ? WHERE id = ?').run(texto.slice(0, 20_000), plantelId);
    for (const p of puestos) agregarFila(db, plantelId, { ...p, origen: 'requisitos' });
  })();
  return { agregados: puestos.length, puestos, proveedor: cfg.proveedor };
}
