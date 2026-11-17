// Uso: npm run cartera:importar -- ruta/al/CARTERA_PROCESOS.xlsx [--json docs/cartera_excel.json]
// Importa el Excel de cartera a la base. Con --json, además guarda lo leído para la carga automática.
import { readFileSync, writeFileSync } from 'node:fs';
import { abrirBase } from '../lib/db';
import { importarFilas, leerExcelCartera } from '../core/cartera/importar_excel';

const [archivo, ...resto] = process.argv.slice(2);
if (!archivo) {
  console.error('Uso: npm run cartera:importar -- ruta/al/CARTERA_PROCESOS.xlsx');
  process.exit(1);
}
const filas = await leerExcelCartera(readFileSync(archivo));
const iJson = resto.indexOf('--json');
if (iJson >= 0) {
  writeFileSync(resto[iJson + 1] ?? 'docs/cartera_excel.json', JSON.stringify(filas, null, 1));
  console.log(`Guardadas ${filas.length} filas para la carga automática.`);
}
if (!resto.includes('--solo-json')) {
  const db = abrirBase(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');
  const r = importarFilas(db, filas, 'sistema');
  console.log(`Excel: ${r.leidas} filas · ${r.creadas} convocatorias nuevas · ${r.actualizadas} completadas · ${r.conCronograma} con cronograma · ${r.socios} socios asignados.`);
}
