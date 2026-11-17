import { describe, it, expect, beforeEach } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearClaveExtension, usuarioDeClave, revocarClavesExtension } from '@/core/cartera/db/claves';

let db: DB;
beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash) VALUES ('u1', 'a@gbo.pe', 'Ana', 'x'), ('u2', 'b@gbo.pe', 'Beto', 'x')`).run();
});

describe('claves personales de la extensión', () => {
  it('una clave válida identifica a su usuario; cualquier otro texto no', () => {
    const clave = crearClaveExtension(db, 'u1');
    expect(usuarioDeClave(db, clave)).toBe('u1');
    expect(usuarioDeClave(db, 'cualquier-cosa')).toBeNull();
    expect(usuarioDeClave(db, `gbo_${'x'.repeat(43)}`)).toBeNull();
    expect(usuarioDeClave(db, null)).toBeNull();
  });
  it('solo se guarda el resumen, nunca la clave', () => {
    const clave = crearClaveExtension(db, 'u1');
    const fila = db.prepare('SELECT * FROM claves_extension').get() as Record<string, string>;
    expect(Object.values(fila)).not.toContain(clave);
  });
  it('crear una nueva revoca la anterior; revocar las invalida', () => {
    const vieja = crearClaveExtension(db, 'u1');
    const nueva = crearClaveExtension(db, 'u1');
    expect(usuarioDeClave(db, vieja)).toBeNull();
    expect(usuarioDeClave(db, nueva)).toBe('u1');
    revocarClavesExtension(db, 'u1');
    expect(usuarioDeClave(db, nueva)).toBeNull();
  });
  it('la clave de un usuario desactivado no sirve', () => {
    const clave = crearClaveExtension(db, 'u2');
    db.prepare(`UPDATE users SET activo = 0 WHERE id = 'u2'`).run();
    expect(usuarioDeClave(db, clave)).toBeNull();
  });
});
