import Link from 'next/link';

/**
 * Las dos caras de un profesional: sus datos y su verificación.
 *
 * Van como enlaces y no como estado del navegador para que cada una tenga su dirección: así se
 * puede mandar a alguien directo a la verificación, y al imprimir sale la que se está viendo.
 */
export function Pestanas({ base, actual, pestanas }: { base: string; actual: string; pestanas: { id: string; texto: string; aviso?: number }[] }) {
  return (
    <nav data-no-imprimir className="flex gap-1 border-b border-[var(--borde)]">
      {pestanas.map((p) => {
        const activa = p.id === actual;
        return (
          <Link
            key={p.id}
            href={p.id === pestanas[0]!.id ? base : `${base}?t=${p.id}`}
            aria-current={activa ? 'page' : undefined}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm ${
              activa
                ? 'border-[var(--marino)] font-semibold text-[var(--marino)]'
                : 'border-transparent text-[var(--suave)] hover:text-[var(--marino)]'
            }`}
          >
            {p.texto}
            {p.aviso ? <span className="ml-1.5 text-xs tabular-nums text-[var(--rojo)]">{p.aviso}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
