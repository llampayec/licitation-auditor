'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { enlaceSeace, fechaCorta } from '@/components/cartera/ui';

/**
 * La cola de fichas por revisar, viva, en el tablero.
 *
 * Revisar fichas es la rutina diaria: se abre una en el SEACE, la extensión lee el cronograma y lo
 * manda, y se vuelve. Lo que hace falta a la vuelta es que esa ya no esté y que haya otra arriba,
 * no un botón que lleve a otra pantalla a buscarla.
 *
 * Por eso la lista se refresca cuando la pestaña vuelve a tener el foco: ese es exactamente el
 * momento en que la persona regresa del SEACE y la captura ya llegó. No hay sondeo ni temporizador
 * —una consulta cada pocos segundos para algo que cambia cuando el usuario vuelve es gasto puro—.
 */

export interface EnCola {
  proceso: string;
  titulo: string;
  nomenclatura: string | null;
  fecha: string;
  valor: number | null;
}

export function ColaSeace({ filas, total, verTodas }: { filas: EnCola[]; total: number; verTodas: string }) {
  const router = useRouter();
  const [abiertas, setAbiertas] = useState<string[]>([]);

  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    window.addEventListener('focus', alVolver);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.removeEventListener('focus', alVolver);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [router]);

  if (filas.length === 0) return null;

  return (
    <ul className="divide-y divide-[var(--borde)]">
      {filas.map((f) => {
        const abierta = abiertas.includes(f.proceso);
        return (
          <li key={f.proceso} className={`flex items-center gap-2 px-3 py-1.5 ${abierta ? 'opacity-55' : ''}`}>
            <span className="w-11 shrink-0 text-[10.5px] tabular-nums text-[var(--gris)]">{fechaCorta(f.fecha)}</span>
            <Link href={`/convocatorias/${f.proceso}`} className="min-w-0 flex-1 truncate text-[11.5px] hover:underline">
              {f.titulo}
            </Link>
                          <a
                href={enlaceSeace(f.nomenclatura)}
                target="_blank"
                rel="noreferrer"
                onClick={() => setAbiertas((a) => [...a, f.proceso])}
                className="shrink-0 rounded px-2 py-[3px] text-[10px] font-bold tracking-wide text-[#2B2008] bg-[var(--ambar)] hover:opacity-85"
              >
                {abierta ? 'ABIERTA' : f.nomenclatura ? 'ABRIR ↗' : 'BUSCAR ↗'}
              </a>
          </li>
        );
      })}
      {total > filas.length && (
        <li className="px-3 py-1.5 text-[10.5px] text-[var(--gris)]">
          {total - filas.length} más ·{' '}
          <Link href={verTodas} className="text-[var(--acento)] hover:underline">
            ver todas
          </Link>
        </li>
      )}
    </ul>
  );
}
