import { AuthError } from 'next-auth';
import { redirect } from 'next/navigation';
import { signIn } from '@/auth';

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;

  async function ingresar(form: FormData) {
    'use server';
    try {
      await signIn('credentials', {
        email: form.get('email'),
        password: form.get('password'),
        redirectTo: '/oportunidades',
      });
    } catch (e) {
      if (e instanceof AuthError) redirect('/login?error=1');
      throw e;
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--marino)] px-4">
      <div className="w-full max-w-sm space-y-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/maximize-logo.png" alt="Maximize Consultora" width={204} height={80} className="mx-auto h-16 w-auto" />
        <form action={ingresar} className="space-y-4 rounded-2xl bg-white p-7 shadow-2xl">
          <div>
            <h1 className="text-xl font-semibold">Centro de control</h1>
            <p className="text-sm text-[var(--suave)]">Seguimiento de la cartera de procesos</p>
          </div>
          {error && <p className="rounded-lg bg-[var(--rojo-suave)] px-3 py-2 text-sm text-[var(--rojo)]">Correo o contraseña incorrectos.</p>}
          <label className="block text-sm font-medium">
            Correo
            <input name="email" type="email" required autoComplete="username" className="mt-1 w-full rounded-lg border border-[var(--borde)] px-3 py-2.5 font-normal outline-none focus:border-[var(--acento)] focus:ring-2 focus:ring-[var(--acento)]/20" />
          </label>
          <label className="block text-sm font-medium">
            Contraseña
            <input name="password" type="password" required autoComplete="current-password" className="mt-1 w-full rounded-lg border border-[var(--borde)] px-3 py-2.5 font-normal outline-none focus:border-[var(--acento)] focus:ring-2 focus:ring-[var(--acento)]/20" />
          </label>
          <button className="w-full rounded-lg bg-[var(--marino)] px-3 py-2.5 font-medium text-white transition hover:bg-[var(--marino-2)]">Ingresar</button>
        </form>
      </div>
    </main>
  );
}
