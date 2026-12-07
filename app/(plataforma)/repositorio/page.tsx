import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { cuentasRepositorio, listarDocumentos, listarEmpresas, listarProfesionales } from '@/core/repositorio/repo';
import { EnlacePdf } from '@/components/repositorio/ui';
import { IconoSeccion, SECCIONES } from '@/components/repositorio/Secciones';

export const dynamic = 'force-dynamic';

/**
 * La portada del repositorio: las tres secciones como tarjetas, y un buscador que sí busca en
 * todo a la vez, para cuando no se sabe si lo que se busca es una persona, una empresa o un papel.
 */
export default async function Repositorio({ searchParams }: { searchParams: Promise<{ q?: string; s?: string; c?: string; o?: string }> }) {
  const sp = await searchParams;
  // Las direcciones guardadas de antes, con los filtros del personal, siguen llevando a él.
  if (sp.s || sp.c || sp.o) {
    const p = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== ''));
    redirect(`/repositorio/personal?${p}`);
  }
  const q = (sp.q ?? '').trim().slice(0, 100);
  const cuentas = cuentasRepositorio(db());

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--marino)]">Repositorio</h1>
          <p className="text-sm text-[var(--suave)]">Lo que se reutiliza de una propuesta a otra.</p>
        </div>
        <form action="/repositorio" className="flex items-center gap-2">
          <input
            name="q"
            defaultValue={q}
            placeholder="Buscar en todo el repositorio…"
            aria-label="Buscar en todo el repositorio"
            className="h-10 w-80 rounded-lg border border-[var(--borde)] bg-white px-3 text-sm focus:border-[var(--acento)] focus:outline-none"
          />
          {q && (
            <Link href="/repositorio" className="text-xs text-[var(--suave)] hover:text-[var(--acento)]">
              Limpiar
            </Link>
          )}
        </form>
      </header>

      <ul className="grid gap-4 md:grid-cols-3">
        {SECCIONES.map((s) => (
          <li key={s.clave}>
            <Link href={s.href} className="panel group flex h-full flex-col gap-5 p-6 transition-shadow hover:shadow-[0_0_0_1px_var(--acento),var(--sombra)]">
              <div className="flex items-start justify-between">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--marino)] text-white">
                  <IconoSeccion clave={s.clave} tamano={24} />
                </span>
                <span className="text-[32px] font-bold leading-none tabular-nums text-[var(--marino)]">{cuentas[s.clave]}</span>
              </div>
              <div>
                <span className="block text-lg font-semibold text-[var(--marino)] group-hover:underline">{s.titulo}</span>
                <span className="text-sm text-[var(--suave)]">{s.detalle}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {q && <Resultados q={q} />}
    </div>
  );
}

function Resultados({ q }: { q: string }) {
  const base = db();
  const profesionales = listarProfesionales(base, q);
  const empresas = listarEmpresas(base, q);
  const documentos = listarDocumentos(base, { q });
  const nada = profesionales.length + empresas.length + documentos.length === 0;

  return (
    <section className="space-y-5">
      <h2 className="text-lg font-semibold text-[var(--marino)]">Lo que coincide con «{q}»</h2>
      {nada && <p className="panel px-5 py-6 text-sm text-[var(--suave)]">Nada en el repositorio coincide.</p>}
      {profesionales.length > 0 && (
        <Grupo titulo="Personal" n={profesionales.length}>
          {profesionales.map((p) => (
            <li key={p.id} className="px-5 py-2.5 text-sm">
              <Link href={`/repositorio/profesionales/${p.id}`} className="font-medium text-[var(--marino)] hover:underline">
                {p.nombres}
              </Link>
              <span className="text-xs text-[var(--suave)]"> · {[p.profesion, p.especialidad].filter(Boolean).join(' · ') || 'Profesión por registrar'}</span>
            </li>
          ))}
        </Grupo>
      )}
      {empresas.length > 0 && (
        <Grupo titulo="Empresas" n={empresas.length}>
          {empresas.map((e) => (
            <li key={e.id} className="px-5 py-2.5 text-sm">
              <Link href={`/repositorio/empresas/${e.id}`} className="font-medium text-[var(--marino)] hover:underline">
                {e.nombre}
              </Link>
              {e.ruc && <span className="text-xs text-[var(--suave)]"> · RUC {e.ruc}</span>}
            </li>
          ))}
        </Grupo>
      )}
      {documentos.length > 0 && (
        <Grupo titulo="Documentos" n={documentos.length}>
          {documentos.map((d) => (
            <li key={d.id} className="flex flex-wrap items-baseline gap-x-4 px-5 py-2.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="text-[var(--marino)]">{d.titulo}</span>
                <span className="text-xs text-[var(--suave)]">
                  {' · '}
                  {d.tipo}
                  {d.empresa ? ` · ${d.empresa}` : d.profesional ? ` · ${d.profesional}` : ''}
                </span>
              </span>
              <span className="text-xs">
                <EnlacePdf fuente={d.fuente_id} desde={d.pagina_desde} hasta={d.pagina_hasta} />
              </span>
            </li>
          ))}
        </Grupo>
      )}
    </section>
  );
}

function Grupo({ titulo, n, children }: { titulo: string; n: number; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-[var(--marino)]">
        {titulo} <span className="font-normal text-[var(--suave)]">{n}</span>
      </h3>
      <ul className="panel divide-y divide-[var(--borde)]">{children}</ul>
    </div>
  );
}
