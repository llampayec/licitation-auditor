import NextAuth, { type DefaultSession } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '@/lib/db';

declare module 'next-auth' {
  interface Session {
    user: { id: string; rol: 'ADMIN' | 'USUARIO' } & DefaultSession['user'];
  }
}

const credenciales = z.object({ email: z.email(), password: z.string().min(1) });

interface FilaUsuario {
  id: string;
  email: string;
  nombre: string;
  hash: string;
  rol: 'ADMIN' | 'USUARIO';
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: 'jwt', maxAge: 60 * 60 * 12 },
  pages: { signIn: '/login' },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(datos) {
        const ok = credenciales.safeParse(datos);
        if (!ok.success) return null;
        const u = db()
          .prepare('SELECT id, email, nombre, hash, rol FROM users WHERE email = ? AND activo = 1')
          .get(ok.data.email) as FilaUsuario | undefined;
        if (!u || !(await bcrypt.compare(ok.data.password, u.hash))) return null;
        return { id: u.id, email: u.email, name: u.nombre, rol: u.rol };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.rol = (user as { rol?: string }).rol ?? 'USUARIO';
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.sub ?? '';
      session.user.rol = (token.rol as 'ADMIN' | 'USUARIO') ?? 'USUARIO';
      return session;
    },
  },
});

/** Sesión obligatoria en páginas y rutas del servidor. */
export async function requerirSesion() {
  const s = await auth();
  if (!s?.user?.id) return null;
  // La sesión viaja en una cookie firmada: si la base de datos cambió (por ejemplo, de la demo a la real),
  // el usuario de la cookie ya no existe y cualquier escritura fallaría por clave foránea. Se pide ingresar de nuevo.
  const existe = db().prepare('SELECT 1 FROM users WHERE id = ?').get(s.user.id);
  if (!existe) return null;
  return s;
}
