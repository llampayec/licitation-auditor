import Link from 'next/link';
import { db } from '@/lib/db';
import { avance, contrastes } from '@/core/repositorio/contrasteCertificados';
import { Volver } from '@/components/repositorio/ui';
import { Avance, ListaContraste } from '@/components/repositorio/Contraste';

export const dynamic = 'force-dynamic';

/**
 * Los certificados de una propuesta frente al registro oficial.
 *
 * Una propuesta es el expediente que se presentó: su personal clave y los certificados que iban en
 * él. Esta vista los reúne para ver la propuesta entera de un vistazo; lo que se confirme aquí es lo
 * mismo que se ve en el perfil de cada persona, porque el estado vive en el certificado.
 */
export default async function CertificadosDePropuesta({ searchParams }: { searchParams: Promise<{ fuente?: string }> }) {
  const { fuente } = await searchParams;
  const base = db();
  const ofertas = base
    .prepare('SELECT id, nombre, descripcion FROM rep_fuentes ORDER BY creado_en DESC')
    .all() as { id: string; nombre: string; descripcion: string | null }[];

  const elegida = ofertas.find((o) => o.id === fuente);

  if (!elegida) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <Volver href="/repositorio">Repositorio</Volver>
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold text-[var(--marino)]">Propuestas</h1>
          <p className="max-w-2xl text-sm text-[var(--suave)]">
            Cada propuesta con sus certificados frente al registro oficial. Elija una para revisarla.
          </p>
        </header>
        <ul className="panel divide-y divide-[var(--borde)]">
          {ofertas.map((o) => {
            const { confirmados, total } = avance(contrastes(base, { fuente: o.id }));
            if (total === 0) return null;
            return (
              <li key={o.id}>
                <Link href={`/repositorio/contraste/certificados?fuente=${o.id}`} className="flex flex-wrap items-baseline justify-between gap-3 px-5 py-4 hover:bg-[var(--fondo)]">
                  <span className="min-w-0">
                    <span className="block font-medium text-[var(--marino)]">{o.nombre}</span>
                    {o.descripcion && <span className="block text-xs text-[var(--suave)]">{o.descripcion}</span>}
                  </span>
                  <span className="text-sm tabular-nums text-[var(--suave)]">
                    <span className="font-semibold text-[var(--marino)]">{confirmados}</span> de {total} confirmados
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  const lista = contrastes(base, { fuente: elegida.id });
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Volver href="/repositorio/contraste/certificados">Propuestas</Volver>
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold text-[var(--marino)]">{elegida.nombre}</h1>
        {elegida.descripcion && <p className="max-w-3xl text-sm text-[var(--suave)]">{elegida.descripcion}</p>}
        <Avance lista={lista} />
      </header>
      <ListaContraste lista={lista} />
    </div>
  );
}
