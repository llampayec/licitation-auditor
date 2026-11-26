import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Carga el archivo `.env` en los scripts de línea de comandos.
 *
 * Next lo hace solo, pero un script lanzado con `tsx` no: sin esto, `AI_PROVIDER` y las claves
 * llegan vacías y el cliente de IA cae al proveedor simulado sin avisar, que es un silencio
 * peligroso —parece que leyó y no leyó nada.
 *
 * No pisa lo que ya venga del entorno, para que `VAR=x npm run …` siga mandando.
 */
export function cargarEnv(archivo = path.join(process.cwd(), '.env')): void {
  if (!existsSync(archivo)) return;
  for (const linea of readFileSync(archivo, 'utf8').split('\n')) {
    const t = linea.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i < 1) continue;
    const clave = t.slice(0, i).trim();
    if (process.env[clave] !== undefined) continue;
    let valor = t.slice(i + 1).trim();
    if ((valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"))) {
      valor = valor.slice(1, -1);
    }
    process.env[clave] = valor;
  }
}
