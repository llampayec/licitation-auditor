import Link from 'next/link';
import { SECCIONES, type ClaveSeccion } from './Secciones';

/**
 * La cabecera de cada sección del repositorio: dónde se está, su buscador y sus acciones, y las
 * pestañas para pasar a las otras dos sin volver a la portada.
 */
export function CabeceraRepositorio({
  actual,
  cuentas,
  buscar,
  children,
}: {
  actual: ClaveSeccion;
  cuentas: Record<ClaveSeccion, number>;
  /** El buscador busca sólo dentro de la sección; `conservar` son los filtros que no se pierden al buscar. */
  buscar: { q: string; texto: string; conservar?: Record<string, string> };
  children?: React.ReactNode;
}) {
  const seccion = SECCIONES.find((s) => s.clave === actual)!;
  return (
    <header className="space-y-4 border-b border-[var(--borde)]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/repositorio" className="text-xs font-medium uppercase tracking-wider text-[var(--suave)] hover:text-[var(--acento)]">
            Repositorio
          </Link>
          <h1 className="text-[28px] font-semibold leading-tight text-[var(--marino)]">{seccion.titulo}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form action={seccion.href} className="flex items-center gap-2 rounded-lg border border-[var(--borde)] bg-white px-3 focus-within:border-[var(--acento)]">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--suave)" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            {Object.entries(buscar.conservar ?? {})
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <input key={k} type="hidden" name={k} value={v} />
              ))}
            <input
              name="q"
              defaultValue={buscar.q}
              placeholder={buscar.texto}
              aria-label={`Buscar en ${seccion.titulo.toLowerCase()}`}
              className="h-10 w-64 bg-transparent text-sm focus:outline-none"
            />
            {buscar.q && (
              <Link href={seccion.href} className="text-xs text-[var(--suave)] hover:text-[var(--acento)]">
                Limpiar
              </Link>
            )}
          </form>
          {children}
        </div>
      </div>
      <nav aria-label="Secciones del repositorio" className="-mb-px flex flex-wrap gap-1">
        {SECCIONES.map((s) => {
          const activa = s.clave === actual;
          return (
            <Link
              key={s.clave}
              href={s.href}
              aria-current={activa ? 'page' : undefined}
              className={`border-b-2 px-3 py-2.5 text-sm ${activa ? 'border-[var(--marino)] font-semibold text-[var(--marino)]' : 'border-transparent text-[var(--suave)] hover:text-[var(--marino)]'}`}
            >
              {s.titulo} <span className="font-normal tabular-nums text-[var(--suave)]">{cuentas[s.clave]}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}

export const botonCabecera = 'flex h-10 items-center rounded-lg border border-[var(--borde)] bg-white px-4 text-sm text-[var(--marino)] hover:bg-[var(--fondo)]';
export const botonCabeceraPrincipal = 'flex h-10 items-center rounded-lg bg-[var(--marino)] px-4 text-sm font-semibold text-white hover:bg-[var(--marino-2)]';
