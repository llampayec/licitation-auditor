import type { Gravedad, Reparo } from '@/core/repositorio/verificacion';

/**
 * Los reparos de un profesional, lo que bloquea primero.
 *
 * Es la respuesta al cuello de botella que anunció GBO: en vez de revisar certificado por
 * certificado cada vez que se arma un plantel, la persona se arregla una vez y entra validada a
 * cualquier concurso.
 *
 * Cada reparo dice qué pasa y sobre qué, nunca qué hacer: un traslape puede estar perfectamente
 * justificado y eso solo lo sabe quien estuvo en la obra.
 */

const TONO: Record<Gravedad, { marca: string; texto: string; nombre: string }> = {
  BLOQUEA: { marca: 'bg-[var(--rojo)]', texto: 'text-[var(--rojo)]', nombre: 'Puede costar la propuesta' },
  RESTA: { marca: 'bg-[var(--ambar)]', texto: 'text-[var(--ambar)]', nombre: 'Resta años acreditables' },
  FALTA_DATO: { marca: 'bg-[var(--gris)]', texto: 'text-[var(--suave)]', nombre: 'Falta el dato para comprobarlo' },
};

const ORDEN: Gravedad[] = ['BLOQUEA', 'RESTA', 'FALTA_DATO'];

export function Reparos({ reparos }: { reparos: Reparo[] }) {
  if (reparos.length === 0) {
    return (
      <section className="panel border-l-[3px] border-l-[var(--verde)] p-5">
        <h2 className="text-sm font-semibold text-[var(--verde)]">Sin reparos</h2>
        <p className="mt-1 text-sm text-[var(--suave)]">
          Su experiencia cumple lo que la plataforma puede comprobar: colegiatura, respaldo documental, fechas y traslapes.
        </p>
      </section>
    );
  }

  return (
    <section className="panel overflow-hidden">
      <h2 className="border-b border-[var(--borde)] px-5 py-2.5 text-sm font-semibold text-[var(--marino)]">
        Reparos <span className="font-normal text-[var(--suave)]">{reparos.length}</span>
      </h2>
      {ORDEN.filter((g) => reparos.some((r) => r.gravedad === g)).map((g) => (
        <div key={g}>
          <p className={`border-b border-[var(--borde-suave)] bg-[var(--fondo)]/60 px-5 py-1.5 text-xs font-medium ${TONO[g].texto}`}>{TONO[g].nombre}</p>
          <ul className="divide-y divide-[var(--borde)]">
            {reparos
              .filter((r) => r.gravedad === g)
              .map((r, i) => (
                <li key={i} className="flex gap-3 px-5 py-2.5">
                  <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${TONO[g].marca}`} />
                  <div className="min-w-0">
                    <p className="text-sm text-[var(--marino)]">{r.que}</p>
                    {r.sobre && <p className="text-xs text-[var(--suave)]">{r.sobre}</p>}
                  </div>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** El aviso de reparos en una lista: un punto y un número, nunca un texto que estorbe la fila. */
export function Marca({ cuenta }: { cuenta: { bloquean: number; total: number } | undefined }) {
  if (!cuenta || cuenta.total === 0) return null;
  const bloquea = cuenta.bloquean > 0;
  return (
    <span
      title={bloquea ? `${cuenta.bloquean} de ${cuenta.total} reparos pueden costar la propuesta` : `${cuenta.total} reparos por revisar`}
      className={`ml-1.5 inline-flex items-center gap-1 align-middle text-xs tabular-nums ${bloquea ? 'text-[var(--rojo)]' : 'text-[var(--ambar)]'}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${bloquea ? 'bg-[var(--rojo)]' : 'bg-[var(--ambar)]'}`} />
      {cuenta.total}
    </span>
  );
}
