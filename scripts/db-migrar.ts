import { abrirBase } from '../lib/db';

const ruta = process.env.DATABASE_PATH ?? './data/licitation-auditor.db';
const db = abrirBase(ruta);
const aplicadas = db.prepare('SELECT nombre FROM _migraciones ORDER BY nombre').all() as { nombre: string }[];
console.log(`Base: ${ruta}`);
console.log(`Migraciones aplicadas: ${aplicadas.map((m) => m.nombre).join(', ')}`);
