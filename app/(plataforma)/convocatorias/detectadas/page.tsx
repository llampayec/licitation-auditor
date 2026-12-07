import Link from 'next/link';
import { BotonVerProceso, fechaCorta, soles } from '@/components/cartera/ui';
import { Copiar } from '@/components/repositorio/Copiar';
import { db } from '@/lib/db';
import { hoyLima, sumarDias } from '@/core/cartera/engine/deadlines';
import { NOMBRE_ESTADO, TONO_ESTADO } from '@/core/cartera/estado';
import { detectadasEntre, type FilaDetectada } from '@/core/centro/inicio';
import { cuando, relativo } from '@/core/formato/fecha';

export const dynamic = 'force-dynamic';

/**
 * Lo que el radar trajo a la cartera en los últimos 7 días, desde «Ver lista» de la cifra del
 * Centro (Willy, 2026-12-07). Antes ese enlace abría la cartera filtrada; una pantalla propia, como
 * la de procesos sin actualizar, deja ver el día de cada una y entrar al proceso con un botón.
 *
 * Abre en los últimos 7 días, que son los mismos procesos que cuenta la cifra (`detectadas().semana`),
 * en cualquier estado: lo que entró el lunes pudo descartarse el martes, y callarlo haría que la
 * lista no sumara la cifra. Se filtra por el día de detección (Willy, 7/12): botones para lo de
 * siempre y dos fechas para cualquier otro período.
 *
 * Abre ordenada por monto, de mayor a menor, en una sola lista (Willy, 7/12): lo que más genera es
 * lo primero que se mira para decidir si se postula, y partirla por día escondía la convocatoria
 * grande de ayer debajo de las chicas de hoy. «Por fecha» vuelve a agruparla por el día de detección.
 */

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Los atajos: cuántos días atrás empieza cada uno, hasta hoy; «Ayer» es sólo ayer. */
const ATAJOS = [
  { id: 'hoy', texto: 'Hoy', desde: 0, hasta: 0 },
  { id: 'ayer', texto: 'Ayer', desde: -1, hasta: -1 },
  { id: '7', texto: '7 días', desde: -6, hasta: 0 },
  { id: '30', texto: '30 días', desde: -29, hasta: 0 },
] as const;

/** De mayor a menor monto; las que no tienen monto van al final, porque no se sabe dónde irían. */
const porMonto = (a: FilaDetectada, b: FilaDetectada) =>
  (a.monto == null ? 1 : 0) - (b.monto == null ? 1 : 0) || (b.monto ?? 0) - (a.monto ?? 0) || b.detectadaEl.localeCompare(a.detectadaEl);

function Fila({ f, hoy, conDia }: { f: FilaDetectada; hoy: string; conDia: boolean }) {
  const presenta = f.presentacion ? `${fechaCorta(f.presentacion)}${f.hora ? ` ${f.hora.slice(0, 5)}` : ''} · ${relativo(f.presentacion, hoy)}` : 'Por confirmar';
  return (
    <li data-proceso={f.clave} className="panel flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
      <span className={`w-28 shrink-0 rounded-md px-2.5 py-1 text-center text-xs font-semibold ${TONO_ESTADO[f.estado]}`}>{NOMBRE_ESTADO[f.estado]}</span>
      <div className="min-w-64 flex-1">
        <p className="line-clamp-1 text-sm font-semibold text-[var(--marino)]" title={f.titulo}>
          <Link href={f.href} className="hover:underline">
            {f.titulo}
          </Link>
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--suave)]">
          <span className="tabular font-medium text-[var(--marino)]">{f.nomenclatura ?? 'Sin nomenclatura'}</span>
          {f.nomenclatura && <Copiar texto={f.nomenclatura} etiqueta="Copiar" />}
          {f.entidad && <span>· {f.entidad}</span>}
        </p>
      </div>
      {conDia && (
        <div className="w-24 shrink-0 text-xs">
          <p className="text-[var(--suave)]">Detectada</p>
          <p className="font-medium text-[var(--marino)] first-letter:uppercase">{cuando(f.detectadaEl, hoy)}</p>
        </div>
      )}
      <div className="w-44 shrink-0 text-xs">
        <p className="text-[var(--suave)]">Presentación</p>
        <p className="font-medium text-[var(--marino)]">{presenta}</p>
      </div>
      <div className="w-32 shrink-0 text-xs">
        <p className="text-[var(--suave)]">Valor referencial</p>
        <p className="tabular font-medium text-[var(--marino)]">{f.monto == null ? 'Sin monto' : soles(f.monto, f.moneda)}</p>
      </div>
      <BotonVerProceso id={f.clave} />
    </li>
  );
}

export default async function Detectadas({ searchParams }: { searchParams: Promise<{ desde?: string; hasta?: string; o?: string }> }) {
  const sp = await searchParams;
  const hoy = hoyLima();
  // Sin fechas, o con fechas que no se entienden, los últimos 7 días: lo mismo que la cifra del Centro.
  let desde = sp.desde && FECHA.test(sp.desde) ? sp.desde : sp.hasta && FECHA.test(sp.hasta) ? sp.hasta : sumarDias(hoy, -6);
  let hasta = sp.hasta && FECHA.test(sp.hasta) ? sp.hasta : hoy;
  if (desde > hasta) [desde, hasta] = [hasta, desde];
  const porFecha = sp.o === 'fecha';
  const filas = detectadasEntre(db(), desde, hasta);
  if (!porFecha) filas.sort(porMonto);
  const dias = [...new Set(filas.map((f) => f.detectadaEl))];
  const atajo = ATAJOS.find((a) => sumarDias(hoy, a.desde) === desde && sumarDias(hoy, a.hasta) === hasta);
  // El orden y el período se conservan uno al cambiar el otro: cambiar el período no debe devolver al
  // orden por monto a quien eligió verlas por fecha.
  const enlace = (p: { desde?: string; hasta?: string }, fecha = porFecha) => {
    const q = new URLSearchParams({ ...p, ...(fecha ? { o: 'fecha' } : {}) }).toString();
    return `/convocatorias/detectadas${q ? `?${q}` : ''}`;
  };
  const periodo = desde === hasta ? `el ${fechaCorta(desde)}` : `del ${fechaCorta(desde)} al ${fechaCorta(hasta)}`;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-xs text-[var(--acento)] hover:underline">
          ← Centro de control
        </Link>
        <h1 className="mt-1 text-2xl font-semibold text-[var(--marino)]">Detectadas {atajo?.id === '7' ? 'en los últimos 7 días' : atajo?.id === '30' ? 'en los últimos 30 días' : atajo ? atajo.texto.toLowerCase() : periodo}</h1>
        <p className="mt-1 max-w-3xl text-sm text-[var(--suave)]">
          Convocatorias que el radar trajo a la cartera {periodo},{' '}
          {porFecha ? 'por el día en que se detectaron por primera vez y, dentro de cada día, de mayor a menor monto' : 'de mayor a menor monto; las que no tienen monto van al final'}
          . {filas.length} {filas.length === 1 ? 'convocatoria' : 'convocatorias'}, en cualquier estado.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <nav aria-label="Período" className="flex rounded-lg border border-[var(--borde)] bg-white p-0.5">
          {ATAJOS.map((a) => {
            const activo = atajo?.id === a.id;
            const href = enlace(a.id === '7' ? {} : { desde: sumarDias(hoy, a.desde), hasta: sumarDias(hoy, a.hasta) });
            return (
              <Link
                key={a.id}
                href={href}
                aria-current={activo ? 'true' : undefined}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 ${activo ? 'bg-[var(--marino)] font-semibold text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`}
              >
                {a.texto}
              </Link>
            );
          })}
        </nav>
        <div className="flex rounded-lg border border-[var(--borde)] bg-white p-0.5" role="group" aria-label="Ordenar">
          {([[false, 'Ordenar por monto'], [true, 'Ordenar por fecha']] as const).map(([fecha, texto]) => {
            const activo = porFecha === fecha;
            return (
              <Link
                key={texto}
                href={enlace(atajo?.id === '7' ? {} : { desde, hasta }, fecha)}
                aria-current={activo ? 'true' : undefined}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 ${activo ? 'bg-[var(--marino)] font-semibold text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`}
              >
                {texto}
              </Link>
            );
          })}
        </div>
        <form action="/convocatorias/detectadas" className="flex flex-wrap items-center gap-2">
          {porFecha && <input type="hidden" name="o" value="fecha" />}
          <span className="text-xs text-[var(--suave)]">Detectadas entre</span>
          <input type="date" name="desde" defaultValue={desde} max={hoy} aria-label="Desde" className="rounded-lg border border-[var(--borde)] bg-white px-2 py-1.5 text-[var(--texto)]" />
          <span className="text-xs text-[var(--suave)]">y</span>
          <input type="date" name="hasta" defaultValue={hasta} max={hoy} aria-label="Hasta" className="rounded-lg border border-[var(--borde)] bg-white px-2 py-1.5 text-[var(--texto)]" />
          <button className="rounded-lg bg-[var(--marino)] px-4 py-1.5 font-medium text-white hover:bg-[var(--marino-2)]">Aplicar</button>
        </form>
      </div>

      {filas.length === 0 && <p className="panel px-6 py-14 text-center text-sm text-[var(--suave)]">El radar no trajo convocatorias nuevas {periodo}.</p>}

      {!porFecha && filas.length > 0 && (
        <ul className="space-y-2">
          {filas.map((f) => (
            <Fila key={f.clave} f={f} hoy={hoy} conDia />
          ))}
        </ul>
      )}

      {porFecha && dias.map((d) => {
        const delDia = filas.filter((f) => f.detectadaEl === d);
        return (
          <section key={d} className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--suave)]">
              {cuando(d, hoy)} <span className="font-normal">· {delDia.length}</span>
            </h2>
            <ul className="space-y-2">
              {delDia.map((f) => (
                <Fila key={f.clave} f={f} hoy={hoy} conDia={false} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
