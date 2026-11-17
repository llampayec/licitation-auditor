import Link from 'next/link';
import { db } from '@/lib/db';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { refrescarPlazos } from '@/core/cartera/engine/recalculo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { listarCartera, valoresFiltro, type Filtros } from '@/core/cartera/db/consultas';
import { DECISIONES } from '@/core/cartera/db/schema';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { FichaLateral } from '@/components/cartera/FichaLateral';
import { HITO_CORTO, NOMBRE_DECISION, NOMBRE_ETAPA, Semaforo, fechaCorta, soles } from '@/components/cartera/ui';

const COLOR_DIAS: Record<string, string> = {
  ROJO: 'text-[var(--rojo)]',
  AMBAR: 'text-[var(--ambar)]',
  VERDE: 'text-[var(--verde)]',
};

export const dynamic = 'force-dynamic';

const SEMAFOROS: [string, string][] = [['ROJO', 'Urgente'], ['AMBAR', 'Esta semana'], ['VERDE', 'En plazo'], ['SUSPENDIDO', 'Suspendido'], ['GRIS', 'Cerrado']];

export default async function Cartera({ searchParams }: { searchParams: Promise<Filtros & { id?: string }> }) {
  const sp = await searchParams;
  const base = db();
  // Semáforos al día antes de listar: los guardados pueden ser de días atrás.
  refrescarPlazos(base, hoyLima(), leerConfiguracion(base));
  const filtros: Filtros = { vista: sp.vista, linea: sp.linea, semaforo: sp.semaforo, etapa: sp.etapa, decision: sp.decision, revision: sp.revision, q: sp.q, orden: sp.orden === 'valor' ? 'valor' : undefined };
  const filas = listarCartera(base, filtros, hoyLima());
  const { lineas, etapas } = valoresFiltro(base);
  const qs = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v) as [string, string][]).toString();
  const hrefFicha = (id: string) => `/cartera/procesos?${qs ? qs + '&' : ''}id=${id}`;
  const vista = sp.vista === 'evaluacion' || sp.vista === 'todos' ? sp.vista : 'abiertos';
  const hayFiltros = Object.entries(filtros).some(([k, v]) => k !== 'vista' && k !== 'orden' && v);
  const orden = sp.orden === 'valor' ? 'valor' : 'fecha';
  /** Enlace a esta misma lista con otro orden, conservando vista y filtros. */
  const hrefOrden = (o: string) => {
    const q = new URLSearchParams(Object.entries({ ...filtros, orden: o === 'valor' ? 'valor' : undefined }).filter(([, v]) => v) as [string, string][]).toString();
    return q ? `/cartera/procesos?${q}` : '/cartera/procesos';
  };
  const VISTAS: [string, string][] = [['abiertos', 'Abiertos a postulación'], ['evaluacion', 'En evaluación'], ['todos', 'Todos']];
  const sel = 'rounded-lg border border-[var(--borde)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--acento)]';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--marino)]">{VISTAS.find(([v]) => v === vista)![1]}</h1>
          <p className="text-sm text-[var(--suave)]">{filas.length} procesos{hayFiltros ? ' con los filtros elegidos' : ''}</p>
        </div>
        <div className="flex gap-2 text-sm">
          <nav className="flex items-center rounded-xl border border-[var(--borde)] bg-white p-1" aria-label="Ordenar la lista">
            <span className="px-3 text-xs text-[var(--suave)]">Ordenar</span>
            {([['fecha', 'Por fecha'], ['valor', 'Mayor valor']] as const).map(([o, t]) => (
              <Link key={o} href={hrefOrden(o)} className={`rounded-lg px-3 py-1 ${orden === o ? 'bg-[var(--marino)] text-white' : 'text-[var(--suave)] hover:bg-[var(--acento-suave)]'}`}>{t}</Link>
            ))}
          </nav>
          <nav className="flex rounded-xl border border-[var(--borde)] bg-white p-1">
            {VISTAS.map(([v, t]) => (
              <Link key={v} href={`/cartera/procesos?${new URLSearchParams(Object.entries({ vista: v === 'abiertos' ? undefined : v, orden: orden === 'valor' ? 'valor' : undefined }).filter(([, x]) => x) as [string, string][]).toString()}`}
                className={`rounded-lg px-3 py-1 ${vista === v ? 'bg-[var(--marino)] text-white' : 'text-[var(--suave)] hover:bg-[var(--acento-suave)]'}`}>{t}</Link>
            ))}
          </nav>
          <Link href="/cartera/nueva" className="rounded-lg border border-[var(--borde)] bg-white px-4 py-2 hover:bg-[var(--acento-suave)]">
            Registrar licitación
          </Link>
          <Link href="/cartera/procesos?revision=si" className="rounded-lg bg-[var(--marino)] px-4 py-2 text-white shadow-sm hover:bg-[var(--marino-2)]">Por revisar en el SEACE</Link>
        </div>
      </div>

      <form className="panel flex flex-wrap items-center gap-2 p-3" method="get">
        {vista !== 'abiertos' && <input type="hidden" name="vista" value={vista} />}
        {orden === 'valor' && <input type="hidden" name="orden" value="valor" />}
        <input name="q" defaultValue={sp.q ?? ''} placeholder="Buscar nomenclatura, entidad u objeto" className={`${sel} min-w-64 flex-1`} />
        <select name="linea" defaultValue={sp.linea ?? ''} className={sel}>
          <option value="">Todas las líneas</option>
          {lineas.map((l) => <option key={l}>{l}</option>)}
        </select>
        <select name="semaforo" defaultValue={sp.semaforo ?? ''} className={sel}>
          <option value="">Todo semáforo</option>
          {SEMAFOROS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <select name="etapa" defaultValue={sp.etapa ?? ''} className={sel}>
          <option value="">Toda etapa</option>
          {etapas.map((e) => <option key={e} value={e}>{NOMBRE_ETAPA[e] ?? e}</option>)}
        </select>
        <select name="decision" defaultValue={sp.decision ?? ''} className={sel}>
          <option value="">Toda decisión</option>
          {DECISIONES.map((d) => <option key={d} value={d}>{NOMBRE_DECISION[d]}</option>)}
        </select>
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" name="revision" value="si" defaultChecked={sp.revision === 'si'} /> Solo por revisar
        </label>
        <button className="rounded-lg bg-[var(--marino)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--marino-2)]">Filtrar</button>
        {hayFiltros && <Link href={vista === 'abiertos' ? '/cartera/procesos' : `/cartera/procesos?vista=${vista}`} className="text-sm text-[var(--suave)] underline">Limpiar</Link>}
      </form>

      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b border-[var(--borde)] bg-[#F7F9FC] text-xs uppercase tracking-wide text-[var(--suave)]">
            <tr>
              <th className="px-3 py-2 font-medium">Faltan</th>
              <th className="px-3 py-2 text-right font-medium">Valor referencial</th>
              <th className="px-3 py-2 font-medium">Proceso</th>
              <th className="px-3 py-2 font-medium">Entidad</th>
              <th className="px-3 py-2 font-medium">Etapa</th>
              <th className="px-3 py-2 font-medium">Cliente o socio</th>
              <th className="px-3 py-2 font-medium">Decisión</th>
              <th className="px-3 py-2 font-medium">Semáforo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--borde)]">
            {filas.map((p) => (
              <tr key={p.id} className={`group relative cursor-pointer hover:bg-[var(--acento-suave)]/50 ${sp.id === p.id ? 'bg-[var(--acento-suave)]' : ''}`}>
                <td className="whitespace-nowrap px-3 py-2.5">
                  {p.proximo_plazo ? (
                    <>
                      <span className={`tabular text-2xl font-bold leading-none ${COLOR_DIAS[p.semaforo ?? ''] ?? 'text-[var(--marino)]'}`}>
                        {p.dias_habiles === null ? '—' : p.dias_habiles <= 0 ? 'Hoy' : p.dias_habiles}
                      </span>
                      {p.dias_habiles !== null && p.dias_habiles > 0 && (
                        <span className="ml-1 text-xs font-medium text-[var(--suave)]">{p.dias_habiles === 1 ? 'día' : 'días'}</span>
                      )}
                      <p className="mt-1 text-xs text-[var(--suave)]">
                        {fechaCorta(p.proximo_plazo)} · {HITO_CORTO[p.proximo_hito ?? '']}
                        {p.cambio_cronograma_en ? ' · ▲ cambió' : ''}
                      </p>
                    </>
                  ) : (
                    <span className="text-[var(--suave)]">—</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right">
                  <span className="tabular text-lg font-bold text-[var(--marino)]">{p.valor_referencial ? soles(p.valor_referencial, p.moneda) : <span className="text-sm font-normal text-[var(--suave)]">Sin valor publicado</span>}</span>
                </td>
                <td className="min-w-72 max-w-sm px-3 py-2">
                  <Link
                    href={hrefFicha(p.id)}
                    scroll={false}
                    title={p.objeto ?? undefined}
                    className="line-clamp-3 font-semibold leading-snug text-[var(--marino)] after:absolute after:inset-0 after:content-[''] group-hover:text-[var(--acento)]"
                  >
                    {tituloConvocatoria(p.objeto) ?? p.nomenclatura}
                  </Link>
                  <p className="mt-0.5 text-xs text-[var(--suave)]">
                    <span className="tabular">{p.nomenclatura}</span>
                    {p.linea ? ` · ${p.linea}` : ''}
                    {p.revision_pendiente ? ' · revisar en el SEACE' : ''}
                  </p>
                </td>
                <td className="max-w-56 px-3 py-2"><span className="line-clamp-2">{p.entidad}</span></td>
                <td className="px-3 py-2">{NOMBRE_ETAPA[p.etapa ?? ''] ?? p.etapa ?? '—'}</td>
                <td className="max-w-40 px-3 py-2"><span className="line-clamp-2">{p.cliente ?? '—'}</span></td>
                <td className="px-3 py-2">{NOMBRE_DECISION[p.decision]}</td>
                <td className="px-3 py-2"><Semaforo valor={p.semaforo} sinPlazo={!p.proximo_plazo} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {sp.id && <FichaLateral id={sp.id} cerrarHref={`/cartera/procesos${qs ? '?' + qs : ''}`} />}
    </div>
  );
}
