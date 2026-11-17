// Uso: npm run repositorio:cargar -- [carpeta con los PDF de las ofertas]
// Carga empresas, profesionales, documentos y experiencia extraídos de ofertas ya presentadas (docs/repositorio_semilla.json).
// Se puede correr varias veces: no duplica lo que ya existe.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { abrirBase } from '../lib/db';
import { cargarSemilla, type Semilla } from '../core/repositorio/semilla';

const carpeta = path.resolve(process.argv[2] ?? './data/repositorio/originales');
const semilla = JSON.parse(readFileSync(path.resolve('docs/repositorio_semilla.json'), 'utf8')) as Semilla;
const db = abrirBase(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');
const r = cargarSemilla(db, semilla, carpeta, null);
console.log(
  `Repositorio: ${r.fuentes} ofertas, ${r.empresas} empresas, ${r.profesionales} profesionales, ${r.documentos} documentos, ${r.experiencias} experiencias, ${r.candidatos} candidatos, ${r.procesos} convocatorias.`,
);
for (const a of r.avisos) console.warn(`Aviso: ${a}`);
