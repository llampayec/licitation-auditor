import type { DB } from '@/lib/db';
import { notificaciones, type Notificacion } from './inicio';

/**
 * El aviso emergente: un resumen de las notificaciones nuevas y un enlace a la lista del Centro.
 *
 * Cuenta lo mismo que el panel «Notificaciones» del Centro de control, con las mismas reglas, y
 * aparece sólo si alguna llegó después de la última vez que esta persona lo cerró. Willy pidió
 * (2026-12-06) que se cierre como cualquier ventana —la X, Escape o un clic afuera— y que no
 * insista: cerrarlo de cualquier forma es darlo por visto. La lista sigue en el Centro.
 *
 * El acuse se guarda por persona en `configuracion`, que ya guarda estado de este tipo.
 */

export interface ResumenAviso {
  fechas: number;
  elevaciones: number;
  bases: number;
  buenaPro: number;
  /** Lo que detiene o anula un proceso: suspensión, nulidad, cancelación, desierto, retrotraer. */
  otras: number;
  total: number;
  /** La notificación más reciente: identifica la tanda para apartarla en la pestaña. */
  firma: string;
}

const clave = (usuario: string) => `aviso_cambios_cerrado:${usuario}`;

export function avisoCerradoEn(db: DB, usuario: string): string | null {
  return (db.prepare('SELECT valor FROM configuracion WHERE clave = ?').get(clave(usuario)) as { valor: string } | undefined)?.valor ?? null;
}

export function cerrarAviso(db: DB, usuario: string, cuando: string): void {
  db.prepare('INSERT INTO configuracion (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor').run(clave(usuario), cuando);
}

export function resumirNotificaciones(filas: readonly Notificacion[]): Omit<ResumenAviso, 'firma'> {
  const cuenta = (...tipos: Notificacion['tipo'][]) => filas.filter((f) => tipos.includes(f.tipo)).length;
  const fechas = cuenta('FECHAS');
  const elevaciones = cuenta('ELEVACION', 'PRONUNCIAMIENTO');
  const bases = cuenta('INTEGRACION');
  const buenaPro = cuenta('BUENA_PRO', 'CONSENTIMIENTO');
  return { fechas, elevaciones, bases, buenaPro, otras: filas.length - fechas - elevaciones - bases - buenaPro, total: filas.length };
}

export function resumenAviso(db: DB, usuario: string, hoy: string): ResumenAviso | null {
  const cerrado = avisoCerradoEn(db, usuario);
  const nuevas = notificaciones(db, usuario, hoy).filas.filter((f) => !cerrado || f.cuando > cerrado);
  if (nuevas.length === 0) return null;
  return { ...resumirNotificaciones(nuevas), firma: nuevas.reduce((m, f) => (f.cuando > m ? f.cuando : m), '') };
}
