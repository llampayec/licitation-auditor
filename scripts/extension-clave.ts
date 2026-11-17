// Uso: npm run extension:clave -- correo@gbo.pe
// Crea la clave personal de la extensión para ese usuario (revoca las anteriores) y la muestra una vez.
import { abrirBase } from '../lib/db';
import { crearClaveExtension } from '../core/cartera/db/claves';

const email = process.argv[2];
if (!email) {
  console.error('Uso: npm run extension:clave -- correo@gbo.pe');
  process.exit(1);
}
const db = abrirBase(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');
const u = db.prepare('SELECT id, nombre FROM users WHERE email = ? AND activo = 1').get(email) as { id: string; nombre: string } | undefined;
if (!u) {
  console.error(`No existe un usuario activo con el correo ${email}.`);
  process.exit(1);
}
console.log(`Clave de la extensión para ${u.nombre} (cópiela ahora, no se vuelve a mostrar):\n\n${crearClaveExtension(db, u.id)}\n`);
