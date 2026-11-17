import { OBJETOS, type Objeto } from './tipos';
import { registrarArchivo, type ResultadoRegistro } from './etapas';
import { maxSubidaBytes } from './almacen';
import type { DB } from '@/lib/db';

/** Guarda los archivos de un formulario multipart en una revisión. */
export async function guardarArchivos(db: DB, revisionId: string, form: FormData, usuario: string): Promise<ResultadoRegistro[]> {
  const salida: ResultadoRegistro[] = [];
  const traducciones = new Map<string, string>();
  for (const [k, v] of form.entries()) if (k.startsWith('traduccion_de:') && typeof v === 'string' && v) traducciones.set(k.slice(14), v);
  for (const rol of ['bases', 'expediente'] as const) {
    for (const f of form.getAll(rol)) {
      if (!(f instanceof File) || f.size === 0) continue;
      if (f.size > maxSubidaBytes()) {
        salida.push({ ok: false, nombre: f.name, error: `Supera el tamaño máximo de ${Math.round(maxSubidaBytes() / 1048576)} MB.` });
        continue;
      }
      salida.push(registrarArchivo(db, revisionId, { nombre: f.name, rol, contenido: Buffer.from(await f.arrayBuffer()), traduccion_de: traducciones.get(f.name) ?? null }, usuario));
    }
  }
  return salida;
}

export const objetoValido = (x: unknown): Objeto => (OBJETOS as readonly string[]).includes(String(x)) ? (x as Objeto) : 'servicios';
