// Uso: npm run usuarios:crear -- correo@gbo.pe "Nombre Apellido" ADMIN|USUARIO
// La contraseña se pide por teclado y no queda en el historial de la terminal.
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import bcrypt from 'bcryptjs';
import { abrirBase } from '../lib/db';

const [email, nombre, rol = 'USUARIO'] = process.argv.slice(2);
if (!email || !nombre || !['ADMIN', 'USUARIO'].includes(rol)) {
  console.error('Uso: npm run usuarios:crear -- correo@gbo.pe "Nombre Apellido" ADMIN|USUARIO');
  process.exit(1);
}
const rl = createInterface({ input: process.stdin, output: process.stdout });
const clave = await rl.question('Contraseña (mínimo 10 caracteres): ');
rl.close();
if (clave.length < 10) {
  console.error('La contraseña debe tener al menos 10 caracteres.');
  process.exit(1);
}
const db = abrirBase(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');
db.prepare('INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, ?, ?, ?, ?)').run(randomUUID(), email, nombre, bcrypt.hashSync(clave, 12), rol);
console.log(`Usuario creado: ${email} (${rol})`);
