import Link from 'next/link';
import { BotonSeace, fechaCorta, soles } from '@/components/cartera/ui';
import { Copiar } from '@/components/repositorio/Copiar';
import { db } from '@/lib/db';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { colaDeFichas, NOMBRE_URGENCIA, type FichaPorLeer, type Urgencia } from '@/core/postulaciones/engine/colaFichas';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';

export const dynamic = 'force-dynamic';

/**
 * Procesos sin actualizar: las fichas del SEACE que hay que abrir hoy, en orden. Antes se llamaba
 * «Fichas por leer» y era una pestaña de Convocatorias; Willy le cambió el nombre y se entra desde
 * el Centro, donde su cuenta va debajo de lo próximo a vencer (2026-12-07).
 *
 * La fecha de presentación sólo está en la ficha y la ficha la abre una persona: esta pantalla
 * dice cuáles y en qué orden. «Revisar en el SEACE» abre el buscador con la nomenclatura; la persona
 * busca y abre la ficha, y la extensión la lee y la manda. Al volver, la fila ya no está.
 */

const COLOR: Record<Urgencia, string> = {
  URGENTE: 'bg-[var(--rojo-suave)] text-[var(--rojo)]',
  PROXIMO: 'bg-[var(--ambar-suave)] text-[var(--ambar)]',
  SIN_LEER: 'bg-[var(--acento-suave)] text-[var(--acento)]',
  PLANIFICAR: 'bg-stone-100 text-stone-600',
  SIN_FECHA: 'bg-stone-100 text-stone-600',
};

function Fila({ f }: { f: FichaPorLeer }) {
  const presenta = f.presentacion
    ? `${fechaCorta(f.presentacion)}${f.presentacion_hora ? ` ${f.presentacion_hora}` : ''}${f.dias !== null ? ` · ${f.dias === 0 ? 'hoy' : f.dias === 1 ? 'mañana' : `en ${f.dias} días`}` : ''}`
    : f.ficha_leida_en
      ? 'La ficha no la traía'
      : 'Por confirmar';
  return (
    <li className="panel flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
      <span className={`w-28 shrink-0 rounded-md px-2.5 py-1 text-center text-xs font-medium ${COLOR[f.urgencia]}`}>{NOMBRE_URGENCIA[f.urgencia]}</span>
      <div className="min-w-64 flex-1">
        <p className="line-clamp-1 text-sm font-semibold text-[var(--marino)]" title={f.objeto ?? undefined}>
          <Link href={`/convocatorias/${f.id}`} className="hover:underline">
            {tituloConvocatoria(f.objeto) ?? f.nomenclatura}
          </Link>
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--suave)]">
          <span className="tabular font-medium text-[var(--marino)]">{f.nomenclatura}</span>
          {f.nomenclatura && <Copiar texto={f.nomenclatura} etiqueta="Copiar" />}
          <span>· {f.entidad}</span>
        </p>
      </div>
      <div className="w-44 shrink-0 text-xs">
        <p className="text-[var(--suave)]">Presentación</p>
        <p className="font-medium text-[var(--marino)]">{presenta}</p>
      </div>
      <div className="w-32 shrink-0 text-xs">
        <p className="text-[var(--suave)]">Valor referencial</p>
        <p className="tabular font-medium text-[var(--marino)]">{f.valor_referencial ? soles(f.valor_referencial, f.moneda) : 'Sin monto'}</p>
      </div>
      <div className="w-36 shrink-0 text-xs text-[var(--suave)]">
        {f.ficha_leida_en ? `Ficha leída el ${fechaCorta(f.ficha_leida_en.slice(0, 10))}` : f.integracion ? `Bases integradas el ${fechaCorta(f.integracion)}` : 'Ficha nunca leída'}
      </div>
      <BotonSeace nomenclatura={f.nomenclatura} compacto />
    </li>
  );
}

function Grupos({ cola }: { cola: FichaPorLeer[] }) {
  return (
    <>
      {[
        ['Consultoría', cola.filter((f) => f.rol === 'CONSULTORIA')],
        ['Obra', cola.filter((f) => f.rol !== 'CONSULTORIA')],
      ].map(([titulo, filas]) =>
        (filas as FichaPorLeer[]).length === 0 ? null : (
          <section key={titulo as string} className="space-y-2">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--suave)]">
              {titulo as string} <span className="font-normal">· {(filas as FichaPorLeer[]).length}</span>
            </h3>
            <ul className="space-y-2">
              {(filas as FichaPorLeer[]).map((f) => (
                <Fila key={f.id} f={f} />
              ))}
            </ul>
          </section>
        ),
      )}
    </>
  );
}

export default async function ProcesosSinActualizar({ searchParams }: { searchParams: Promise<{ nunca?: string }> }) {
  const sp = await searchParams;
  const hoy = hoyLima();
  const { porActualizar, nuncaLeidas, alDia } = colaDeFichas(db(), hoy);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-xs text-[var(--acento)] hover:underline">
          ← Centro de control
        </Link>
        <h1 className="mt-1 text-2xl font-semibold text-[var(--marino)]">Procesos sin actualizar</h1>
        <p className="mt-1 max-w-3xl text-sm text-[var(--suave)]">
          Convocatorias del SEACE abiertas en la cartera, todavía sin presentar, cuya ficha ya se leyó y toca volver a leer: las entidades
          prorrogan. Se relee cada día si la presentación es en 3 días o menos, cada 3 días si es en 7 o menos, y cada 7 en los demás casos.
          Para cada una se pulsa «Revisar en el SEACE», se busca y se abre la ficha, y la extensión la lee y actualiza las fechas.{' '}
          {porActualizar.length} sin actualizar{alDia > 0 && `, ${alDia} al día (leídas hace poco)`}.
        </p>
      </div>

      {porActualizar.length === 0 ? (
        <p className="panel px-6 py-14 text-center text-sm text-[var(--suave)]">No hay procesos sin actualizar hoy.</p>
      ) : (
        <Grupos cola={porActualizar} />
      )}

      {/* Las nunca leídas no son procesos sin actualizar y no cuentan en el Centro (Willy, 7/12), pero
          su ficha sigue siendo la única fuente de la fecha: quedan acá, cerradas, en el mismo orden. */}
      {nuncaLeidas.length > 0 && (
        <details id="nunca-leidas" open={!!sp.nunca} className="scroll-mt-24 space-y-3">
          <summary className="cursor-pointer text-sm font-semibold text-[var(--marino)]">
            {nuncaLeidas.length} {nuncaLeidas.length === 1 ? 'convocatoria con la ficha nunca leída' : 'convocatorias con la ficha nunca leída'}
            <span className="ml-2 font-normal text-[var(--suave)]">
              {(() => {
                const conFecha = nuncaLeidas.filter((f) => f.presentacion).length;
                return conFecha > 0 ? `${conFecha} con fecha de presentación todavía sin confirmar en la ficha; las demás, sin fecha conocida` : 'sin fecha de presentación conocida';
              })()}
            </span>
          </summary>
          <div className="mt-3 space-y-6">
            <Grupos cola={nuncaLeidas} />
          </div>
        </details>
      )}
    </div>
  );
}
