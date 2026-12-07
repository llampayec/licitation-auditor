'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { claseBoton } from '@/components/ui/estilos';
import { EVENTO_ESPERANDO, EVENTO_LECTURA } from '@/components/AvisoLecturas';
import type { LecturaRecibida } from '@/core/cartera/lecturas';

/**
 * Las dos cosas que se hacen con el cronograma en la ficha del proceso (Willy, 2026-12-07):
 * actualizarlo desde el SEACE con la extensión, o editarlo a mano. «Confirmar las fechas» salió:
 * cualquiera de las dos ya deja las fechas decididas por una persona.
 *
 * Al pulsar «Actualizar fechas en el SEACE» la ficha queda esperando la lectura, y cuando la
 * extensión la manda dice que llegó y qué cambió. Las fechas de arriba destellan por su cuenta
 * (`components/AvisoLecturas.tsx`). Lo registrado a mano no tiene ficha en el SEACE: sólo se edita.
 *
 * La espera es sólo de esta pestaña y se olvida a los 10 minutos: si la persona se fue a otra cosa,
 * que la ficha no siga diciendo que espera.
 */

const ESPERA_MS = 10 * 60_000;

type Estado = { tipo: 'quieto' } | { tipo: 'esperando'; hasta: number } | { tipo: 'recibida'; en: string; cambiadas: number; nuevas: number };

const resultado = (cambiadas: number, nuevas: number) => {
  if (cambiadas === 0 && nuevas === 0) return 'las fechas siguen iguales y quedan confirmadas.';
  const partes = [];
  if (cambiadas > 0) partes.push(cambiadas === 1 ? '1 fecha cambió' : `${cambiadas} fechas cambiaron`);
  if (nuevas > 0) partes.push(nuevas === 1 ? '1 fecha nueva' : `${nuevas} fechas nuevas`);
  return `${partes.join(' y ')}.`;
};

const horaLima = (iso: string) => new Date(iso).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function AccionesCronograma({
  procesoId,
  href,
  tono,
  formulario,
  editarAbierto,
}: {
  procesoId: string;
  /** El buscador del SEACE con la nomenclatura; null si el proceso no tiene ficha de donde leer. */
  href: string | null;
  tono: 'primario' | 'secundario';
  /** El formulario para editar las fechas a mano (viene del servidor, con su acción). */
  formulario: ReactNode;
  editarAbierto: boolean;
}) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'quieto' });
  const [editando, setEditando] = useState(editarAbierto);

  // Cualquier lectura de este proceso cuenta, también si la ficha se abrió sin pasar por el botón.
  useEffect(() => {
    const alLeer = (e: Event) => {
      const propia = (e as CustomEvent<LecturaRecibida[]>).detail.filter((l) => l.procesoId === procesoId).at(-1);
      // Las mismas cuentas que da la extensión: una fecha que la plataforma no tenía es nueva, no cambio.
      if (propia) {
        const nuevas = propia.cambios.filter((c) => c.antes === null).length;
        setEstado({ tipo: 'recibida', en: propia.en, cambiadas: propia.cambios.length - nuevas, nuevas });
      }
    };
    window.addEventListener(EVENTO_LECTURA, alLeer);
    return () => window.removeEventListener(EVENTO_LECTURA, alLeer);
  }, [procesoId]);

  useEffect(() => {
    if (estado.tipo !== 'esperando') return;
    const t = setTimeout(() => setEstado({ tipo: 'quieto' }), Math.max(0, estado.hasta - Date.now()));
    return () => clearTimeout(t);
  }, [estado]);

  const esperar = () => {
    setEstado({ tipo: 'esperando', hasta: Date.now() + ESPERA_MS });
    window.dispatchEvent(new CustomEvent(EVENTO_ESPERANDO, { detail: ESPERA_MS }));
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {href && (
          <a href={href} target="_blank" rel="noopener noreferrer" onClick={esperar} className={claseBoton(estado.tipo === 'recibida' ? 'secundario' : tono, 'compacto', 'shrink-0')}>
            Actualizar fechas en el SEACE ↗
          </a>
        )}
        <button type="button" aria-expanded={editando} onClick={() => setEditando((e) => !e)} className={claseBoton(editando ? 'primario' : 'secundario', 'compacto', 'shrink-0')}>
          Editar fechas
        </button>
      </div>
      {estado.tipo === 'esperando' && (
        <p role="status" className="flex items-start gap-2 text-xs text-[var(--marino)]">
          <span aria-hidden className="relative mt-1 flex h-2 w-2 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--ambar)] opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--ambar)]" />
          </span>
          <span>
            Esperando la ficha. Al abrirla en el SEACE, la extensión manda las fechas y esta sección se actualiza sola.
          </span>
        </p>
      )}
      {estado.tipo === 'recibida' && (
        <p role="status" className="aviso-lectura flex items-center gap-2 text-xs font-medium text-[var(--verde)]">
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path className="trazo-visto" d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
          Ficha recibida a las {horaLima(estado.en)}: {resultado(estado.cambiadas, estado.nuevas)}
        </p>
      )}
      {editando && <div className="entra rounded-xl border border-[var(--borde)] bg-[var(--fondo)]/60 p-3">{formulario}</div>}
    </div>
  );
}
