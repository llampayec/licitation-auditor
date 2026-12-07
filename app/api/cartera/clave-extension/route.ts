import { NextResponse } from 'next/server';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { crearClaveExtension, revocarClavesExtension } from '@/core/cartera/db/claves';

/** Crea (o renueva) la clave personal de la extensión del usuario conectado. Se muestra una sola vez. */
export async function POST() {
  const sesion = await requerirSesion();
  if (!sesion) return NextResponse.json({ error: 'Falta iniciar sesión en la plataforma.' }, { status: 401 });
  const clave = crearClaveExtension(db(), sesion.user.id);
  return NextResponse.json({ clave, aviso: 'La clave se muestra una sola vez: conviene copiarla en la extensión ahora.' });
}

/** Revoca las claves del usuario conectado (por ejemplo, si cambió de computadora). */
export async function DELETE() {
  const sesion = await requerirSesion();
  if (!sesion) return NextResponse.json({ error: 'Falta iniciar sesión en la plataforma.' }, { status: 401 });
  return NextResponse.json({ revocadas: revocarClavesExtension(db(), sesion.user.id) });
}
