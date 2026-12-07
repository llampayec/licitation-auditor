import Link from 'next/link';
import { fechaCorta, soles } from '@/components/cartera/ui';
import { ColaViva, type FilaCola } from '@/components/cartera/ColaViva';
import { db } from '@/lib/db';
import { hoyLima, sumarDias } from '@/core/cartera/engine/deadlines';
import { colaDeFichas, NOMBRE_URGENCIA, type FichaPorLeer, type Urgencia } from '@/core/postulaciones/engine/colaFichas';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';

export const dynamic = 'force-dynamic';

/**
 * Procesos sin actualizar: las fichas del SEACE que hay que abrir hoy, en orden. Antes se llamaba
 * «Fichas por leer» y era una pestaña de Convocatorias; Willy le cambió el nombre y se entra desde
 * el Centro, donde su cuenta va debajo de lo próximo a vencer (2026-12-07).
 *
 * La fecha de presentación sólo está en la ficha y la ficha la abre una persona: esta pantalla
 * dice cuáles y en qué orden. «Revisar en el SEACE» abre el buscador con la nomenclatura; la
 * persona busca y abre la ficha, la extensión la lee y la manda, y la fila sale de la cola a la
 * vista (components/cartera/ColaViva.tsx).
 */

const COLOR: Record<Urgencia, string> = {
  URGENTE: 'bg-[var(--rojo-suave)] text-[var(--rojo)]',
  PROXIMO: 'bg-[var(--ambar-suave)] text-[var(--ambar)]',
  SIN_FECHA: 'bg-stone-100 text-stone-600',
};

/** Lo que la fila muestra, ya en texto: la lista que se vacía sola corre en el navegador. */
function aFila(f: FichaPorLeer): FilaCola {
  const presenta = f.presentacion
    ? `${fechaCorta(f.presentacion)}${f.presentacion_hora ? ` ${f.presentacion_hora}` : ''}${f.dias !== null ? ` · ${f.dias === 0 ? 'hoy' : f.dias === 1 ? 'mañana' : `en ${f.dias} días`}` : ''}`
    : f.ficha_leida_en
      ? 'La ficha no la traía'
      : 'Por confirmar';
  return {
    id: f.id,
    nomenclatura: f.nomenclatura,
    titulo: tituloConvocatoria(f.objeto) ?? f.nomenclatura ?? f.id,
    objeto: f.objeto,
    entidad: f.entidad,
    etiqueta: NOMBRE_URGENCIA[f.urgencia],
    tono: COLOR[f.urgencia],
    presenta,
    valor: f.valor_referencial ? soles(f.valor_referencial, f.moneda) : 'Sin monto',
    leida: f.ficha_leida_en ? `Ficha leída el ${fechaCorta(f.ficha_leida_en.slice(0, 10))}` : 'Ficha nunca leída',
    nuncaLeida: !f.ficha_leida_en,
    integracion: f.integracion ? fechaCorta(f.integracion) : null,
  };
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * El filtro es por la fecha de presentación, la que esta pantalla muestra (Willy, 7/12). La cola
 * sólo trae presentaciones de hoy en adelante, así que los atajos miran hacia adelante. Lo que no
 * tiene fecha no cae en ningún período: tiene su propio botón y, con un período puesto, se dice
 * cuántas quedaron fuera.
 */
const ATAJOS = [
  { id: '7', texto: 'Esta semana', dias: 7 },
  { id: '14', texto: '2 semanas', dias: 14 },
  { id: '30', texto: '30 días', dias: 30 },
] as const;

export default async function ProcesosSinActualizar({ searchParams }: { searchParams: Promise<{ desde?: string; hasta?: string; sinfecha?: string }> }) {
  const sp = await searchParams;
  const hoy = hoyLima();
  const { hoy: todas, alDia } = colaDeFichas(db(), hoy);
  const sinFecha = !!sp.sinfecha;
  let desde = sp.desde && FECHA.test(sp.desde) ? sp.desde : null;
  let hasta = sp.hasta && FECHA.test(sp.hasta) ? sp.hasta : null;
  if (desde && hasta && desde > hasta) [desde, hasta] = [hasta, desde];
  const conPeriodo = !sinFecha && !!(desde || hasta);
  const cola = sinFecha
    ? todas.filter((f) => !f.presentacion)
    : todas.filter((f) => {
        if (!conPeriodo) return true;
        const p = f.presentacion?.slice(0, 10);
        return !!p && (!desde || p >= desde) && (!hasta || p <= hasta);
      });
  const fueraSinFecha = conPeriodo ? todas.filter((f) => !f.presentacion).length : 0;
  const atajo = conPeriodo ? ATAJOS.find((a) => desde === hoy && hasta === sumarDias(hoy, a.dias)) : undefined;
  const boton = (activo: boolean) => `whitespace-nowrap rounded-md px-3 py-1.5 ${activo ? 'bg-[var(--marino)] font-semibold text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`;
  const consultoria = cola.filter((f) => f.rol === 'CONSULTORIA');
  const obra = cola.filter((f) => f.rol !== 'CONSULTORIA');

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-xs text-[var(--acento)] hover:underline">
          ← Centro de control
        </Link>
        <h1 className="mt-1 text-2xl font-semibold text-[var(--marino)]">Procesos sin actualizar</h1>
        <p className="mt-1 max-w-3xl text-sm text-[var(--suave)]">
          Convocatorias del SEACE abiertas en la cartera, todavía sin presentar, cuya ficha no se leyó o toca volver a leer: las entidades
          prorrogan. La fecha de presentación sólo está en la ficha del SEACE: para cada una se pulsa «Revisar en el SEACE», se busca y se
          abre la ficha, y la extensión la lee y actualiza las fechas; la fila sale de la cola sola. {todas.length} sin actualizar
          {alDia > 0 && `, ${alDia} al día (leídas hace poco)`}.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <nav aria-label="Presentación" className="flex rounded-lg border border-[var(--borde)] bg-white p-0.5">
          <Link href="/convocatorias/sin-actualizar" aria-current={!conPeriodo && !sinFecha ? 'true' : undefined} className={boton(!conPeriodo && !sinFecha)}>
            Todas
          </Link>
          {ATAJOS.map((a) => (
            <Link key={a.id} href={`/convocatorias/sin-actualizar?desde=${hoy}&hasta=${sumarDias(hoy, a.dias)}`} aria-current={atajo?.id === a.id ? 'true' : undefined} className={boton(atajo?.id === a.id)}>
              {a.texto}
            </Link>
          ))}
          <Link href="/convocatorias/sin-actualizar?sinfecha=1" aria-current={sinFecha ? 'true' : undefined} className={boton(sinFecha)}>
            Sin fecha
          </Link>
        </nav>
        <form action="/convocatorias/sin-actualizar" className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[var(--suave)]">Presentación entre</span>
          <input type="date" name="desde" defaultValue={desde ?? ''} min={hoy} aria-label="Desde" className="rounded-lg border border-[var(--borde)] bg-white px-2 py-1.5 text-[var(--texto)]" />
          <span className="text-xs text-[var(--suave)]">y</span>
          <input type="date" name="hasta" defaultValue={hasta ?? ''} min={hoy} aria-label="Hasta" className="rounded-lg border border-[var(--borde)] bg-white px-2 py-1.5 text-[var(--texto)]" />
          <button className="rounded-lg bg-[var(--marino)] px-4 py-1.5 font-medium text-white hover:bg-[var(--marino-2)]">Aplicar</button>
        </form>
        {(conPeriodo || sinFecha) && (
          <p className="text-xs text-[var(--suave)]">
            {cola.length} de {todas.length}
            {fueraSinFecha > 0 && `. ${fueraSinFecha} sin fecha de presentación quedan fuera de cualquier período`}
          </p>
        )}
      </div>

      {cola.length === 0 && (
        <p className="panel px-6 py-14 text-center text-sm text-[var(--suave)]">
          {conPeriodo || sinFecha ? 'Ningún proceso sin actualizar con ese filtro.' : 'No hay procesos sin actualizar hoy.'}
        </p>
      )}

      <ColaViva
        grupos={[
          { titulo: 'Consultoría', filas: consultoria.map(aFila) },
          { titulo: 'Obra', filas: obra.map(aFila) },
        ]}
      />
    </div>
  );
}
