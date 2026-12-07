import Link from 'next/link';
import { BotonVerProceso, fechaCorta, soles } from '@/components/cartera/ui';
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
 * dice cuáles y en qué orden. «Ver proceso» abre el proceso en la plataforma, y ahí «Actualizar
 * fechas en el SEACE» abre el buscador con la nomenclatura; la persona busca y abre la ficha, y la
 * extensión la lee y la manda. Al volver, la fila ya no está.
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
      <BotonVerProceso id={f.id} />
    </li>
  );
}

export default function ProcesosSinActualizar() {
  const hoy = hoyLima();
  const { hoy: cola, alDia } = colaDeFichas(db(), hoy);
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
          prorrogan. La fecha de presentación sólo está en la ficha del SEACE: para cada una se pulsa «Ver proceso» y, en el proceso,
          «Actualizar fechas en el SEACE»; se busca y se abre la ficha, y la extensión la lee y actualiza las fechas. {cola.length} sin actualizar
          {alDia > 0 && `, ${alDia} al día (leídas hace poco)`}.
        </p>
      </div>

      {cola.length === 0 && <p className="panel px-6 py-14 text-center text-sm text-[var(--suave)]">No hay procesos sin actualizar hoy.</p>}

      {[
        ['Consultoría', consultoria],
        ['Obra', obra],
      ].map(([titulo, filas]) =>
        (filas as FichaPorLeer[]).length === 0 ? null : (
          <section key={titulo as string} className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--suave)]">
              {titulo as string} <span className="font-normal">· {(filas as FichaPorLeer[]).length}</span>
            </h2>
            <ul className="space-y-2">
              {(filas as FichaPorLeer[]).map((f) => (
                <Fila key={f.id} f={f} />
              ))}
            </ul>
          </section>
        ),
      )}
    </div>
  );
}
