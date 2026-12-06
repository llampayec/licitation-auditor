#!/usr/bin/env tsx
/**
 * Respaldo de la base fuera de la Mac: lo deja en el repositorio privado de respaldos y lo sube.
 *
 * Hasta el 5/12/2026 el código y los respaldos vivían sólo en esta Mac; una falla de disco se
 * llevaba las dos cosas. El repositorio de respaldos está aparte del de código a propósito: la base
 * trae datos de GBO y contraseñas cifradas, y crece un archivo por día. Mezclarlo con el código
 * haría que cualquiera que reciba el código reciba también los datos.
 *
 * Usa la misma `respaldar()` de `npm run respaldo`, que verifica la copia antes de comprimirla. En
 * la carpeta quedan los últimos 30 días; los anteriores siguen en el historial del repositorio.
 *
 * Uso:  npm run respaldo:github
 *       RESPALDO_REPO_DIR elige la carpeta; por omisión, ../LICITATION-AUDITOR-respaldos.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { cargarEntorno } from '@/lib/entorno';
import { db } from '@/lib/db';
import { respaldar } from '@/core/mantenimiento/respaldo';

cargarEntorno();

const carpeta = path.resolve(process.env.RESPALDO_REPO_DIR ?? '../LICITATION-AUDITOR-respaldos');
const git = (...args: string[]) => execFileSync('git', args, { cwd: carpeta, encoding: 'utf8' }).trim();

if (!existsSync(path.join(carpeta, '.git'))) {
  console.error(`No hay repositorio de respaldos en ${carpeta}. Ver docs/respaldos.md.`);
  process.exit(1);
}
if (!git('remote')) {
  console.error(`El repositorio de ${carpeta} no tiene remoto: el respaldo no saldría de esta Mac.`);
  process.exit(1);
}

const r = await respaldar(db(), { carpeta });
console.log(`Respaldo verificado: ${path.basename(r.archivo)} · ${(r.bytes / 1048576).toFixed(1)} MB · ${r.procesos} convocatorias`);

git('add', '-A');
if (!git('status', '--porcelain')) {
  console.log('Sin cambios respecto del último respaldo subido.');
  process.exit(0);
}
git('commit', '-q', '-m', `Respaldo ${path.basename(r.archivo)}`);
git('push', '-q');
console.log(`Subido a ${git('remote', 'get-url', 'origin')}`);
process.exit(0);
