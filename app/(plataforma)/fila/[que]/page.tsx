import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { fila, type EnFila, type QueFila } from '@/core/centro/fila';
import { enlaceSeace, fechaCorta, faltanTexto, soles } from '@/components/cartera/ui';
import { BotonEnvio } from '@/components/BotonEnvio';
import { FormAccion } from '@/components/FormAccion';
import { decidir } from '@/app/(plataforma)/convocatorias/acciones';

/**
 * Una convocatoria a la vez, con la decisión que le toca y nada más.
 *
 * Es la respuesta a «hay demasiadas opciones y nada concreto que hacer»: en vez de una tabla de
 * trescientas filas con ocho pestañas, un montón ordenado por urgencia del que se ve solo el
 * primero. Resolverlo lo saca del montón y aparece el siguiente, así que no hay índice, ni botón
 * de siguiente, ni forma de perder el lugar.
 *
 * Saltar no resuelve nada: deja la convocatoria donde estaba y la corre al final mientras dure la
 * sesión de la fila. Vuelve mañana, que es lo correcto para algo que hoy no se puede decidir.
 */

const QUES: QueFila[] = ['decidir'];

const RESULTADOS: [string, string][] = [
  ['GANO', 'Ganó'],
  ['NO_GANO', 'No ganó'],
  ['DESCALIFICADO_ERROR_FORMAL', 'Descalificada por error formal'],
  ['DESIERTO', 'Desierto'],
  ['NULO', 'Nulo'],
];

const PRINCIPAL = 'rounded-full bg-[var(--marino)] px-6 py-2.5 text-sm font-medium text-white hover:opacity-90';
const SECUNDARIO = 'rounded-full border border-[var(--borde)] bg-white px-5 py-2.5 text-sm font-medium text-[var(--marino)] hover:bg-[var(--fondo)]';

export default async function FilaPagina({
  params,
  searchParams,
}: {
  params: Promise<{ que: string }>;
  searchParams: Promise<{ saltar?: string }>;
}) {
  const { que } = await params;
  if (!QUES.includes(que as QueFila)) notFound();
  const { saltar } = await searchParams;
  const saltadas = (saltar ?? '').split(',').filter(Boolean);

  const base = db();
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const f = fila(base, que as QueFila, hoy, cfg.feriadosSet);

  const vivas = f.pendientes.filter((x) => !saltadas.includes(x.proceso));
  const actual = vivas[0] ?? null;
  const hechas = f.total - f.pendientes.length;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <Link href="/" className="text-sm text-[var(--acento)] hover:underline">
          ← Centro de control
        </Link>
        <p className="ml-auto text-sm text-[var(--suave)] tabular-nums">
          {vivas.length === 0 ? 'ninguna pendiente' : `${vivas.length} ${vivas.length === 1 ? 'pendiente' : 'pendientes'}`}
          {saltadas.length > 0 && ` · ${saltadas.length} saltada${saltadas.length === 1 ? '' : 's'}`}
        </p>
      </div>

      <header>
        <h1 className="text-[27px] leading-snug font-bold text-[var(--marino)]">{f.verbo}</h1>
        <p className="mt-1.5 max-w-[60ch] text-sm text-[var(--suave)]">{f.explicacion}</p>
      </header>

      {!actual ? (
        <section className="panel px-6 py-10 text-center">
          <p className="text-lg font-semibold text-[var(--marino)]">
            {saltadas.length > 0 ? 'No queda ninguna sin saltar.' : f.total === 0 ? 'No hay ninguna en esta fila.' : 'Fila terminada.'}
          </p>
          <p className="mt-1.5 text-sm text-[var(--suave)]">
            {saltadas.length > 0
              ? 'Las que saltó siguen donde estaban y vuelven a aparecer mañana.'
              : hechas > 0
                ? `Resolvió ${hechas} en esta vuelta.`
                : 'Nada que hacer acá por ahora.'}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {saltadas.length > 0 && (
              <Link href={`/fila/${que}`} className={SECUNDARIO}>
                Volver a ver las saltadas
              </Link>
            )}
            <Link href="/" className={PRINCIPAL}>
              Volver al centro de control
            </Link>
          </div>
        </section>
      ) : (
        <>
          <Convocatoria c={actual} hoy={hoy} />

          <section className="panel space-y-4 p-6">
            <Decidir c={actual} />

            <div className="flex flex-wrap items-center gap-3 border-t border-[var(--borde)] pt-4">
              <Link href={`/convocatorias/${actual.proceso}`} className="text-sm text-[var(--acento)] hover:underline">
                Ver la convocatoria entera
              </Link>
              <Link
                href={`/fila/${que}?saltar=${[...saltadas, actual.proceso].join(',')}`}
                className="ml-auto text-sm text-[var(--suave)] hover:text-[var(--marino)] hover:underline"
              >
                Saltar esta →
              </Link>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/** Los datos para decidir, sin entrar a la ficha: qué es, de quién, cuánto y cuándo. */
function Convocatoria({ c, hoy }: { c: EnFila; hoy: string }) {
  const vencida = c.presentacion !== null && c.presentacion < hoy;
  return (
    <section className="panel p-6">
      <h2 className="max-w-[52ch] text-[21px] leading-snug font-semibold text-[var(--marino)]">{c.titulo}</h2>
      <p className="mt-1.5 text-sm text-[var(--suave)]">{[c.nomenclatura, c.entidad].filter(Boolean).join(' · ')}</p>
      <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3">
        <Dato t="Valor referencial" v={c.valor ? soles(c.valor, c.moneda ?? 'PEN') : 'Sin valor'} />
        <Dato
          t="Presentación"
          v={c.presentacion ? fechaCorta(c.presentacion) : '—'}
          nota={c.faltan !== null ? faltanTexto(c.faltan) : vencida ? (c.vencidaHace !== null ? `venció hace ${c.vencidaHace} días hábiles` : 'ya venció') : null}
          alerta={vencida}
        />
      </dl>
    </section>
  );
}

function Dato({ t, v, nota, alerta }: { t: string; v: string; nota?: string | null; alerta?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-[var(--suave)]">{t}</dt>
      <dd className={`mt-0.5 text-[17px] font-medium tabular-nums ${alerta ? 'text-[var(--rojo)]' : 'text-[var(--marino)]'}`}>{v}</dd>
      {nota && <dd className={`text-xs ${alerta ? 'text-[var(--rojo)]' : 'text-[var(--suave)]'}`}>{nota}</dd>}
    </div>
  );
}

function EnSeace({ c, texto = 'Abrir la ficha en el SEACE' }: { c: EnFila; texto?: string }) {
  if (!c.nomenclatura) return null;
  return (
    <a href={enlaceSeace(c.nomenclatura)} target="_blank" rel="noreferrer" className={SECUNDARIO}>
      {texto} ↗
    </a>
  );
}

function Decidir({ c }: { c: EnFila }) {
  return (
    <>
      <p className="text-[15px] text-[var(--marino)]">¿GBO se presenta a esta convocatoria?</p>
      <FormAccion accion={decidir} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={c.proceso} />
        <BotonEnvio name="decision" value="PARTICIPAR" enCurso="Guardando…" className={PRINCIPAL}>
          GO
        </BotonEnvio>
        <BotonEnvio name="decision" value="EVALUANDO" enCurso="Guardando…" className={SECUNDARIO}>
          REVISAR
        </BotonEnvio>
        <BotonEnvio name="decision" value="DESCARTADO" enCurso="Guardando…" className={SECUNDARIO}>
          NO GO
        </BotonEnvio>
        <EnSeace c={c} texto="Ver las bases" />
      </FormAccion>
    </>
  );
}




