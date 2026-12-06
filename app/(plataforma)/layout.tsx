import { BarraSuperior } from '@/components/BarraSuperior';
import { RecargaSiCambia } from '@/components/RecargaSiCambia';
import { redirect } from 'next/navigation';
import { requerirSesion, signOut } from '@/auth';

// Lo que toca hoy, todas las convocatorias, el control de calidad y el repositorio que alimenta las propuestas.
const enlaces = [
  { href: '/', texto: 'Centro de control' },
  { href: '/convocatorias', texto: 'Convocatorias', prefijos: ['/postulaciones', '/oportunidades', '/cartera', '/plantel'] },
  { href: '/control-calidad', texto: 'Control de calidad' },
  { href: '/repositorio', texto: 'Repositorio' },
];

export default async function Plataforma({ children }: { children: React.ReactNode }) {
  const sesion = await requerirSesion();
  if (!sesion) redirect('/login');

  const config = sesion.user.rol === 'ADMIN' ? '/admin/configuracion' : undefined;

  async function salir() {
    'use server';
    await signOut({ redirectTo: '/login' });
  }

  return (
    <div className="min-h-screen">
      <BarraSuperior enlaces={enlaces} config={config} nombre={sesion.user.name ?? ''} salir={salir} />
      <RecargaSiCambia />
      <main className="mx-auto max-w-7xl px-4 py-8">{children}</main>
    </div>
  );
}
