import { BarraSuperior } from '@/components/BarraSuperior';
import { RecargaSiCambia } from '@/components/RecargaSiCambia';
import { AvisoCambios } from '@/components/AvisoCambios';
import { AvisoLecturas } from '@/components/AvisoLecturas';
import { db } from '@/lib/db';
import { resumenAviso } from '@/core/centro/aviso';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { redirect } from 'next/navigation';
import { requerirSesion, signOut } from '@/auth';

// Lo que toca hoy, todas las convocatorias, el control de calidad y el repositorio que alimenta las propuestas.
const enlaces = [
  { href: '/', texto: 'Centro de control' },
  { href: '/convocatorias', texto: 'Convocatorias', prefijos: ['/cartera', '/plantel'] },
  { href: '/control-calidad', texto: 'Control de calidad' },
  { href: '/repositorio', texto: 'Repositorio' },
];

export default async function Plataforma({ children }: { children: React.ReactNode }) {
  const sesion = await requerirSesion();
  if (!sesion) redirect('/login');

  // Para todos: sin ser administrador, Configuración muestra sólo el registro del barrido.
  const config = '/admin/configuracion';

  // Las notificaciones nuevas, resumidas delante de cualquier pantalla; la lista está en el Centro.
  const aviso = resumenAviso(db(), sesion.user.id, hoyLima());

  async function salir() {
    'use server';
    await signOut({ redirectTo: '/login' });
  }

  return (
    <div className="min-h-screen">
      <BarraSuperior enlaces={enlaces} config={config} nombre={sesion.user.name ?? ''} salir={salir} />
      <RecargaSiCambia />
      <AvisoCambios resumen={aviso} />
      {/* Desde cuándo preguntar: la hora del servidor al abrir, para que el reloj de la computadora no cuente. */}
      <AvisoLecturas desde={new Date().toISOString()} />
      <main className="mx-auto max-w-7xl px-4 py-8">{children}</main>
    </div>
  );
}
