'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { dia } from '@/core/formato/fecha';
import type { LecturaRecibida } from '@/core/cartera/lecturas';

/**
 * La plataforma avisa, a la vista, que recibió la ficha que la extensión acaba de leer (Willy,
 * 2026-12-07). Las reglas de qué cuenta están en `core/cartera/lecturas.ts`.
 *
 * Tres señales, de la más visible a la más fina:
 *   1. un aviso abajo a la derecha con el proceso y lo que cambió, que se va solo;
 *   2. la página se pone al día sin recargarla;
 *   3. lo que cambió destella un momento: la fila del proceso en cualquier lista
 *      (`data-proceso`) y, en su ficha, cada fecha que se movió (`data-hito`).
 *
 * Pregunta cada pocos segundos sólo mientras la pestaña está a la vista. Mientras la persona está
 * en el SEACE no pregunta, y al volver pregunta en el acto: el aviso aparece justo cuando se mira.
 */

/** Los avisos que se emiten para el resto de la página: la ficha escucha el primero para dejar de esperar. */
export const EVENTO_LECTURA = 'gbo:lectura';
export const EVENTO_ESPERANDO = 'gbo:esperando-lectura';

const CADA_MS = 5_000;
/** Con alguien esperando una lectura concreta, más seguido. */
const CADA_MS_ESPERANDO = 2_000;
const DURA_MS = 14_000;

const NOMBRE: Record<string, string> = {
  CONVOCATORIA: 'Convocatoria',
  REGISTRO: 'Registro de participantes',
  CONSULTAS: 'Consultas',
  ABSOLUCION: 'Absolución',
  INTEGRACION: 'Integración',
  PRESENTACION: 'Presentación',
  EVALUACION: 'Evaluación',
  BUENA_PRO: 'Buena pro',
};
const nombre = (t: string) => NOMBRE[t] ?? t.charAt(0) + t.slice(1).toLowerCase().replace(/_/g, ' ');

/** '2026-12-07 23:59' → 'lun 7 dic 23:59'. */
const fecha = (v: string | null) => {
  if (!v) return '—';
  const hora = v.slice(11, 16);
  return /^\d{4}-\d{2}-\d{2}/.test(v) ? `${dia(v)}${hora ? ` ${hora}` : ''}` : v;
};
const horaLima = (iso: string) => new Date(iso).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function AvisoLecturas({ desde }: { desde: string }) {
  const router = useRouter();
  const ruta = usePathname();
  const cursor = useRef(desde);
  const vistos = useRef(new Set<number>());
  const esperando = useRef(0);
  const enCurso = useRef(false);
  const [avisos, setAvisos] = useState<LecturaRecibida[]>([]);
  const [porDestellar, setPorDestellar] = useState<LecturaRecibida[]>([]);
  const [actualizando, actualizar] = useTransition();

  const preguntar = useCallback(async () => {
    if (enCurso.current || document.visibilityState !== 'visible') return;
    enCurso.current = true;
    try {
      const r = await fetch(`/api/cartera/lecturas?desde=${encodeURIComponent(cursor.current)}`, { cache: 'no-store' });
      if (!r.ok) return;
      const { ahora, lecturas } = (await r.json()) as { ahora: string; lecturas: LecturaRecibida[] };
      cursor.current = ahora;
      const nuevas = lecturas.filter((l) => !vistos.current.has(l.id));
      if (nuevas.length === 0) return;
      nuevas.forEach((l) => vistos.current.add(l.id));
      window.dispatchEvent(new CustomEvent(EVENTO_LECTURA, { detail: nuevas }));
      setAvisos((a) => [...a, ...nuevas].slice(-3));
      // Se suman: si llega otra tanda mientras la página se pone al día, la primera también destella.
      setPorDestellar((d) => [...d, ...nuevas]);
      actualizar(() => router.refresh());
    } catch {
      // Sin red o con el servidor reiniciándose: la próxima vuelta lo intenta de nuevo.
    } finally {
      enCurso.current = false;
    }
  }, [router]);

  useEffect(() => {
    let reloj: ReturnType<typeof setTimeout>;
    // Si la página se va mientras una pregunta viaja, la vuelta siguiente no se agenda: sin esto el
    // sondeo seguiría solo, sin nadie que lo detenga.
    let vivo = true;
    const vuelta = () => {
      reloj = setTimeout(async () => {
        await preguntar();
        if (vivo) vuelta();
      }, esperando.current > Date.now() ? CADA_MS_ESPERANDO : CADA_MS);
    };
    vuelta();
    const alVolver = () => void preguntar();
    const alEsperar = (e: Event) => {
      esperando.current = Date.now() + ((e as CustomEvent<number>).detail ?? 10 * 60_000);
    };
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('focus', alVolver);
    window.addEventListener(EVENTO_ESPERANDO, alEsperar);
    return () => {
      vivo = false;
      clearTimeout(reloj);
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('focus', alVolver);
      window.removeEventListener(EVENTO_ESPERANDO, alEsperar);
    };
  }, [preguntar]);

  // El destello va después de que la página trajo los datos nuevos: antes, marcaría la fecha vieja.
  //
  // El temporizador que quita las clases no depende del efecto: vaciar la lista vuelve a correrlo, y
  // si su limpieza borrara el temporizador las clases quedarían puestas y la fecha no destellaría
  // en la lectura siguiente.
  useEffect(() => {
    if (actualizando || porDestellar.length === 0) return;
    const marcar = (el: Element, clase: string) => {
      el.classList.remove(clase);
      void (el as HTMLElement).offsetWidth; // reinicia la animación si ya estaba
      el.classList.add(clase);
      setTimeout(() => el.classList.remove(clase), 4_000);
    };
    for (const l of porDestellar) {
      const id = CSS.escape(l.procesoId);
      document.querySelectorAll(`[data-proceso="${id}"]`).forEach((el) => marcar(el, 'destello'));
      for (const c of l.cambios) {
        document.querySelectorAll(`[data-proceso="${id}"] [data-hito="${CSS.escape(c.tipo)}"]`).forEach((el) => marcar(el, 'destello-fecha'));
      }
    }
    setPorDestellar([]);
  }, [actualizando, porDestellar]);

  const cerrar = (id: number) => setAvisos((a) => a.filter((x) => x.id !== id));

  return (
    <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[380px] max-w-[calc(100vw-2rem)] flex-col gap-3">
      {avisos.map((l) => (
        <Aviso key={l.id} l={l} enLaFicha={ruta === `/convocatorias/${l.procesoId}`} alCerrar={() => cerrar(l.id)} />
      ))}
    </div>
  );
}

function Aviso({ l, enLaFicha, alCerrar }: { l: LecturaRecibida; enLaFicha: boolean; alCerrar: () => void }) {
  const [pausa, setPausa] = useState(false);
  const cerrarRef = useRef(alCerrar);
  cerrarRef.current = alCerrar;
  // El aviso se va solo, salvo con el puntero o el foco del teclado encima: quien lo está leyendo o
  // va a pulsar «Ver proceso» no lo pierde a la mitad.
  // Al salir el puntero sigue desde donde quedó, igual que la barra de abajo.
  const resta = useRef(DURA_MS);
  useEffect(() => {
    if (pausa) return;
    const inicio = Date.now();
    const t = setTimeout(() => cerrarRef.current(), resta.current);
    return () => {
      clearTimeout(t);
      resta.current = Math.max(0, resta.current - (Date.now() - inicio));
    };
  }, [pausa]);

  const n = l.cambios.length;
  return (
    <div
      onMouseEnter={() => setPausa(true)}
      onMouseLeave={() => setPausa(false)}
      onFocus={() => setPausa(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setPausa(false);
      }}
      className="aviso-lectura pointer-events-auto relative overflow-hidden rounded-2xl border border-[var(--borde)] bg-white shadow-[0_12px_32px_rgba(0,31,61,0.16)]"
    >
      <div className="flex gap-3 p-4 pr-10">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--verde-suave)] text-[var(--verde)]">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path className="trazo-visto" d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-[var(--marino)]">
            Ficha del SEACE recibida <span className="font-normal text-[var(--suave)]">· {horaLima(l.en)}</span>
          </p>
          <p className="mt-0.5 line-clamp-1 text-xs text-[var(--texto)]" title={l.titulo}>
            {l.titulo}
          </p>
          <p className="text-[11px] text-[var(--suave)]">{l.nomenclatura}</p>
          {n > 0 ? (
            <ul className="mt-2 space-y-1">
              {l.cambios.map((c) => (
                <li key={c.tipo} className="flex flex-wrap items-baseline gap-x-1.5 text-xs">
                  <span className="font-medium text-[var(--marino)]">{nombre(c.tipo)}</span>
                  {c.antes ? (
                    <>
                      <span className="text-[var(--suave)] line-through">{fecha(c.antes)}</span>
                      <span aria-hidden className="text-[var(--suave)]">→</span>
                      <span className="sr-only">pasa a</span>
                    </>
                  ) : (
                    <span className="text-[var(--suave)]">nueva:</span>
                  )}
                  <span className="font-semibold text-[var(--verde)]">{fecha(c.despues)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-[var(--texto)]">Las fechas coinciden con las que había: quedan confirmadas.</p>
          )}
          {!enLaFicha && (
            <Link href={`/convocatorias/${l.procesoId}`} onClick={alCerrar} className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-[var(--acento)] hover:underline">
              Ver proceso →
            </Link>
          )}
        </div>
      </div>
      <button type="button" onClick={alCerrar} aria-label="Cerrar el aviso" className="absolute top-2.5 right-2.5 grid h-7 w-7 place-items-center rounded-lg text-[var(--suave)] hover:bg-[var(--fondo)] hover:text-[var(--marino)]">
        ✕
      </button>
      {/* Cuánto le queda: se detiene con el puntero encima. */}
      <span aria-hidden className="tiempo-aviso absolute bottom-0 left-0 h-[3px] bg-[var(--verde)]" style={{ animationDuration: `${DURA_MS}ms`, animationPlayState: pausa ? 'paused' : 'running' }} />
    </div>
  );
}
