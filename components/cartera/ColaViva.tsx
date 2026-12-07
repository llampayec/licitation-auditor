'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { EVENTO_ESPERANDO, EVENTO_LECTURA } from '@/components/AvisoLecturas';
import { Copiar } from '@/components/repositorio/Copiar';
import { enlaceSeace } from '@/components/cartera/ui';
import { claseBoton } from '@/components/ui/estilos';
import type { LecturaRecibida } from '@/core/cartera/lecturas';

/**
 * La cola de procesos sin actualizar, que se vacía mientras se trabaja (Willy, 2026-12-07).
 *
 * Cada fila lleva directo al SEACE con «Revisar en el SEACE», que reemplaza a «Ver proceso»: en esta
 * pantalla lo único que se hace con un proceso es leer su ficha, y pasar antes por el proceso era un
 * clic de más. El título sigue llevando al proceso.
 *
 * Al pulsar, la fila queda esperando la ficha. Cuando la extensión la manda, `AvisoLecturas` avisa
 * (EVENTO_LECTURA) y pone la página al día; el proceso ya no está en la cola, pero su fila se queda
 * un momento en verde, diciendo que se recibió, y después se pliega. Desaparecer de golpe hacía
 * dudar de si la lectura había llegado o si la fila se había ido a otra parte.
 */

export interface FilaCola {
  id: string;
  nomenclatura: string | null;
  titulo: string;
  objeto: string | null;
  entidad: string | null;
  etiqueta: string;
  /** Clases del color de la urgencia. */
  tono: string;
  presenta: string;
  valor: string;
  leida: string;
  nuncaLeida: boolean;
  integracion: string | null;
}

/** Cuánto se espera la ficha después de pulsar: lo mismo que en la ficha del proceso. */
const ESPERA_MS = 10 * 60_000;
/** Cuánto se queda la fila en verde antes de plegarse, más lo que dura el pliegue (globals.css, .sale-de-la-cola). */
const SALIDA_MS = 2_200;

type Retenida = { fila: FilaCola; grupo: string; indice: number };

export function ColaViva({ grupos }: { grupos: { titulo: string; filas: FilaCola[] }[] }) {
  const [esperando, setEsperando] = useState<Map<string, number>>(new Map());
  const [recibidas, setRecibidas] = useState<Map<string, LecturaRecibida>>(new Map());
  const [retenidas, setRetenidas] = useState<Map<string, Retenida>>(new Map());
  const recibidasRef = useRef(recibidas);
  const previas = useRef(grupos);

  useEffect(() => {
    recibidasRef.current = recibidas;
  }, [recibidas]);

  useEffect(() => {
    const alLeer = (e: Event) => {
      const lecturas = (e as CustomEvent<LecturaRecibida[]>).detail;
      setRecibidas((r) => {
        const n = new Map(r);
        for (const l of lecturas) n.set(l.procesoId, l);
        recibidasRef.current = n;
        return n;
      });
    };
    window.addEventListener(EVENTO_LECTURA, alLeer);
    return () => window.removeEventListener(EVENTO_LECTURA, alLeer);
  }, []);

  // Lo que salió de la cola porque llegó su ficha se queda un momento en su lugar. Lo que sale por
  // otra razón —un filtro, otra persona que lo cerró— se va sin más.
  useEffect(() => {
    const ahora = new Set(grupos.flatMap((g) => g.filas.map((f) => f.id)));
    const salen = new Map<string, Retenida>();
    for (const g of previas.current)
      g.filas.forEach((fila, indice) => {
        if (!ahora.has(fila.id) && recibidasRef.current.has(fila.id)) salen.set(fila.id, { fila, grupo: g.titulo, indice });
      });
    previas.current = grupos;
    if (salen.size === 0) return;
    setRetenidas((r) => new Map([...r, ...salen]));
    const t = setTimeout(
      () =>
        setRetenidas((r) => {
          const n = new Map(r);
          salen.forEach((_, id) => n.delete(id));
          return n;
        }),
      SALIDA_MS,
    );
    return () => clearTimeout(t);
  }, [grupos]);

  // La espera vence sola: quien abrió el SEACE y no leyó la ficha no queda marcado para siempre.
  useEffect(() => {
    if (esperando.size === 0) return;
    const proxima = Math.min(...esperando.values());
    const t = setTimeout(() => setEsperando((m) => new Map([...m].filter(([, hasta]) => hasta > Date.now()))), Math.max(0, proxima - Date.now()));
    return () => clearTimeout(t);
  }, [esperando]);

  const esperar = (id: string) => {
    setEsperando((m) => new Map(m).set(id, Date.now() + ESPERA_MS));
    window.dispatchEvent(new CustomEvent(EVENTO_ESPERANDO, { detail: ESPERA_MS }));
  };

  return (
    <>
      {grupos.map((g) => {
        const filas: (FilaCola & { saliendo?: boolean })[] = [...g.filas];
        [...retenidas.values()]
          .filter((r) => r.grupo === g.titulo)
          .sort((a, b) => a.indice - b.indice)
          .forEach((r) => filas.splice(Math.min(r.indice, filas.length), 0, { ...r.fila, saliendo: true }));
        if (filas.length === 0) return null;
        return (
          <section key={g.titulo} className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--suave)]">
              {g.titulo} <span className="font-normal">· {g.filas.length}</span>
            </h2>
            <ul className="flex flex-col gap-2">
              {filas.map((f) => (
                <Fila key={f.id} f={f} saliendo={!!f.saliendo} recibida={recibidas.get(f.id)} esperando={esperando.has(f.id)} alPulsar={() => esperar(f.id)} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function Fila({ f, saliendo, recibida, esperando, alPulsar }: { f: FilaCola; saliendo: boolean; recibida?: LecturaRecibida; esperando: boolean; alPulsar: () => void }) {
  const leida = saliendo || !!recibida;
  return (
    <li
      data-proceso={f.id}
      className={`panel flex flex-wrap items-center gap-x-6 gap-y-3 overflow-hidden p-4 transition-colors ${leida ? 'bg-[var(--verde-suave)]! outline-2 outline-[var(--verde)]/60' : ''} ${saliendo ? 'sale-de-la-cola' : ''}`}
    >
      <span className={`w-28 shrink-0 rounded-md px-2.5 py-1 text-center text-xs font-medium ${f.tono}`}>{f.etiqueta}</span>
      <div className="min-w-64 flex-1">
        <p className="line-clamp-1 text-sm font-semibold text-[var(--marino)]" title={f.objeto ?? undefined}>
          <Link href={`/convocatorias/${f.id}`} className="hover:underline">
            {f.titulo}
          </Link>
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--suave)]">
          <span className="tabular font-medium text-[var(--marino)]">{f.nomenclatura}</span>
          {f.nomenclatura && <Copiar texto={f.nomenclatura} etiqueta="Copiar" />}
          {f.entidad && <span>· {f.entidad}</span>}
        </p>
      </div>
      <div className="w-44 shrink-0 text-xs">
        <p className="text-[var(--suave)]">Presentación</p>
        <p className="font-medium text-[var(--marino)]">{f.presenta}</p>
      </div>
      <div className="w-32 shrink-0 text-xs">
        <p className="text-[var(--suave)]">Valor referencial</p>
        <p className="tabular font-medium text-[var(--marino)]">{f.valor}</p>
      </div>
      {/* Si se leyó la ficha va siempre en esta columna, aparte de la etiqueta, que sólo dice cuándo
          presenta: mezclarlas hacía creer que lo «Próximo» ya se había leído (Willy, 7/12). */}
      <div className="w-40 shrink-0 text-xs text-[var(--suave)]" role={leida || esperando ? 'status' : undefined}>
        {leida ? (
          <p className="aviso-lectura flex items-center gap-1.5 font-semibold text-[var(--verde)]">
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path className="trazo-visto" d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
            Ficha recibida: sale de la cola
          </p>
        ) : esperando ? (
          <p className="flex items-start gap-2 text-[var(--marino)]">
            <span aria-hidden className="relative mt-1 flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--ambar)] opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--ambar)]" />
            </span>
            Esperando la ficha: buscarla y abrirla en el SEACE
          </p>
        ) : (
          <>
            <p className={f.nuncaLeida ? 'font-medium text-[var(--marino)]' : ''}>{f.leida}</p>
            {f.integracion && <p>Bases integradas el {f.integracion}</p>}
          </>
        )}
      </div>
      <a
        href={enlaceSeace(f.nomenclatura)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={alPulsar}
        aria-disabled={leida || undefined}
        tabIndex={leida ? -1 : undefined}
        className={claseBoton(esperando || leida ? 'secundario' : 'primario', 'compacto', `shrink-0 ${leida ? 'pointer-events-none opacity-50' : ''}`)}
      >
        Revisar en el SEACE ↗
      </a>
    </li>
  );
}
