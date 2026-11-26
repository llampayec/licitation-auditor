import Link from 'next/link';
import { NOMBRE_SECTOR, SECTORES } from '@/core/cartera/clasificacion';
import { db } from '@/lib/db';
import { coberturaDeContraste, pendientesDeContraste, type ObraPendiente } from '@/core/repositorio/oficial';
import { enlacePortal } from '@/core/repositorio/portales';
import { dia } from '@/core/formato/fecha';
import { Volver } from '@/components/repositorio/ui';

export const dynamic = 'force-dynamic';

/**
 * La cola de obras por contrastar contra el registro oficial.
 *
 * Existe por el Acuerdo de Sala Plena 004-2026: lo que el Tribunal corrobora no es que los papeles
 * concuerden entre sí, sino que su contenido corresponda a la realidad. Casi todas las
 * comprobaciones del repositorio cruzan los certificados de GBO contra el registro de GBO, y una
 * obra puede estar impecablemente coherente ahí dentro y seguir siendo inexacta afuera.
 *
 * Contrastar es trabajo seguido: se hace de una sentada, obra tras obra. Por eso esto es una cola
 * que se vacía y no un dato más dentro del perfil de cada especialista —una lista con fondo visible
 * se termina; buscar en once perfiles qué falta, no.
 */
export default async function Contraste({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const sp = await searchParams;
  const sector = sp.s && sp.s in NOMBRE_SECTOR ? sp.s : '';

  const base = db();
  const pendientes = pendientesDeContraste(base, sector || undefined);
  const { total, contrastadas } = coberturaDeContraste(base, sector || undefined);
  const pct = total === 0 ? 0 : Math.round((contrastadas / total) * 100);

  const porProfesional = new Map<string, ObraPendiente[]>();
  for (const o of pendientes) porProfesional.set(o.profesional, [...(porProfesional.get(o.profesional) ?? []), o]);

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <Volver href="/repositorio">Repositorio</Volver>

      <header className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-2xl font-semibold text-[var(--marino)]">Contraste contra el registro oficial</h1>
          <Link href="/repositorio/contraste/certificados" className="rounded-lg bg-[var(--marino)] px-3 py-1.5 text-sm font-medium text-white hover:bg-[var(--marino-2)]">
            Certificados frente a Infobras
          </Link>
        </div>
        <p className="max-w-2xl text-sm text-[var(--suave)]">
          Que el certificado y el repositorio digan lo mismo no acredita nada: acredita que somos coherentes.
          Lo que se corrobora frente al Tribunal es que el contenido corresponda a la realidad, y eso solo lo
          dice una fuente ajena a GBO. Cada obra de abajo se abre en el portal, la extensión consulta el
          registro y una persona confirma cuál es la obra.
        </p>

        <div className="panel space-y-2 px-5 py-4">
          <p className="text-sm">
            <span className="text-2xl font-semibold tabular-nums text-[var(--marino)]">{contrastadas}</span>
            <span className="text-[var(--suave)]"> de {total} obras contrastadas</span>
            {sector && <span className="text-[var(--suave)]"> en {NOMBRE_SECTOR[sector]}</span>}
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--fondo)]" role="img" aria-label={`${pct}% contrastado`}>
            <div className="h-full rounded-full bg-[var(--verde)] transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          {pendientes.length > 0 && (
            <p className="text-xs text-[var(--suave)]">
              Quedan {pendientes.length} por consultar, de {porProfesional.size}{' '}
              {porProfesional.size === 1 ? 'especialista' : 'especialistas'}.
            </p>
          )}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1 text-sm">
        <span className="mr-1 text-xs text-[var(--suave)]">Tipo de obra</span>
        {[['', 'Todos'] as const, ...SECTORES].map(([id, texto]) => {
          const activo = id === sector;
          return (
            <Link
              key={id || 'todos'}
              href={id ? `/repositorio/contraste?s=${id}` : '/repositorio/contraste'}
              aria-current={activo ? 'true' : undefined}
              className={`rounded-full px-3 py-1 ${activo ? 'bg-[var(--marino)] font-medium text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`}
            >
              {texto}
            </Link>
          );
        })}
      </div>

      {pendientes.length === 0 && (
        <p className="panel px-5 py-8 text-center text-sm text-[var(--suave)]">
          {total === 0
            ? 'No hay obras declaradas por el personal clave en este filtro.'
            : 'Todas las obras de este filtro ya se contrastaron contra el registro oficial.'}
        </p>
      )}

      {[...porProfesional.entries()].map(([nombre, obras]) => (
        <section key={nombre} className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-base font-semibold text-[var(--marino)]">
              <Link href={`/repositorio/profesionales/${obras[0]!.profesional_id}`} className="hover:underline">
                {nombre}
              </Link>
            </h2>
            <span className="text-xs text-[var(--suave)]">
              {obras.length} {obras.length === 1 ? 'obra' : 'obras'}
            </span>
          </div>
          <ul className="panel divide-y divide-[var(--borde)]">
            {obras.map((o) => (
              <li key={o.id} className="flex flex-wrap items-start gap-x-6 gap-y-2 px-5 py-3.5">
                <div className="min-w-0 flex-1 basis-80">
                  <p className="text-sm text-[var(--marino)]">{o.objeto}</p>
                  <p className="mt-0.5 text-xs text-[var(--suave)]">
                    {[
                      o.contratante,
                      o.fecha_inicio || o.fecha_fin ? `${dia(o.fecha_inicio)} – ${dia(o.fecha_fin)}` : 'sin fechas declaradas',
                      o.cui ? `CUI ${o.cui}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="flex shrink-0 gap-3 text-xs">
                  <a
                    href={enlacePortal('INFOBRAS', o, o.cui)}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-[var(--marino)] px-3 py-1.5 font-medium text-white hover:bg-[var(--marino-2)]"
                  >
                    Consultar en Infobras
                  </a>
                  <a
                    href={enlacePortal('INVIERTE', o, o.cui)}
                    target="_blank"
                    rel="noreferrer"
                    className="self-center text-[var(--acento)] hover:underline"
                  >
                    Invierte.pe
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
