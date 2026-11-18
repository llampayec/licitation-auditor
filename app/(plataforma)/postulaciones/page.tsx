import Link from 'next/link';
import { PestanasConvocatorias } from '@/components/centro/PestanasConvocatorias';
import { db } from '@/lib/db';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { usuariosActivos } from '@/core/cartera/db/consultas';
import { clientesPostores, listarPostulaciones, responsableDe, type FiltrosPostulaciones } from '@/core/postulaciones/db/consultas';
import { catalogoPasos, responsablesActivos } from '@/core/postulaciones/db/repo';
import { tonoPaso } from '@/core/postulaciones/engine/tiempos';
import { FichaPostulacion } from '@/components/postulaciones/FichaPostulacion';
import { fechaCorta } from '@/components/cartera/ui';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { Avatar } from '@/components/postulaciones/Avatar';
import { centroDeControl } from '@/core/centro/plan';

export const dynamic = 'force-dynamic';

const NOMBRE_RESULTADO: Record<string, string> = {
  GANO: 'Ganó el cliente',
  NO_GANO: 'No ganó',
  DESCALIFICADO_ERROR_FORMAL: 'Descalificada por error formal',
  DESIERTO: 'Desierto',
  NULO: 'Nulo',
};

/** Paso en curso: el color dice cuánto margen queda para presentar. */
const ANILLO_EN_CURSO: Record<string, string> = {
  VERDE: 'bg-[var(--verde)] ring-[var(--verde-suave)]',
  AMBAR: 'bg-[var(--ambar)] ring-[var(--ambar-suave)]',
  ROJO: 'bg-[var(--rojo)] ring-[var(--rojo-suave)]',
  NEUTRO: 'bg-[var(--marino)] ring-[var(--acento-suave)]',
};

/** Los pasos 1 y 2 están hechos cuando se empieza a preparar la propuesta. */
const PRIMER_PASO = 3;
/** La grilla llega hasta el seguimiento a la buena pro; lo que sigue se ve en la ficha. */
const ULTIMO_PASO_GRILLA = 7;

export default async function Postulaciones({ searchParams }: { searchParams: Promise<FiltrosPostulaciones & { id?: string }> }) {
  const sp = await searchParams;
  const base = db();
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const corte =
    (base.prepare(`SELECT valor FROM configuracion WHERE clave = 'postulacion_fecha_corte'`).get() as { valor: string } | undefined)
      ?.valor ?? '2026-11-10';
  const filtros: FiltrosPostulaciones = {
    vista: sp.vista,
    responsable: sp.responsable,
    cliente: sp.cliente,
    paso: sp.paso,
    periodo: sp.periodo,
  };
  const filas = listarPostulaciones(base, filtros, hoy, cfg.feriadosSet, corte);
  // Estado de cada paso según el plan contrarreloj: el mismo criterio que el Centro de control.
  const planes = new Map(centroDeControl(base, hoy, cfg).planes.map((pl) => [pl.postulacion, pl]));
  const historial = sp.vista === 'historial';
  const nEnCurso = listarPostulaciones(base, { vista: 'marcha' }, hoy, cfg.feriadosSet, corte).length;
  const nHistorial = listarPostulaciones(base, { vista: 'historial' }, hoy, cfg.feriadosSet, corte).length;
  const catalogo = catalogoPasos(base);
  const usuarios = usuariosActivos(base);
  const responsables = responsablesActivos(base);
  const clientes = clientesPostores(base);
  const qs = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v) as [string, string][]).toString();
  const qsSinVista = new URLSearchParams(Object.entries({ ...filtros, vista: undefined }).filter(([, v]) => v) as [string, string][]).toString();
  const hrefFicha = (id: string) => `/postulaciones?${qs ? qs + '&' : ''}id=${id}`;
  const sel = 'rounded-full border border-[var(--borde)] bg-white px-4 py-2 text-sm shadow-sm outline-none focus:border-[var(--acento)]';

  const nombres = new Map(usuarios.map((u) => [u.id, u.nombre]));
  const nombreCat = new Map(catalogo.map((c) => [c.numero, c]));
  const pasosVista = catalogo.filter((c) => c.numero >= PRIMER_PASO && c.numero <= ULTIMO_PASO_GRILLA);

  return (
    <div className="space-y-6">
      <PestanasConvocatorias />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--marino)]">Preparación de propuestas</h1>
        </div>
        <nav className="flex gap-1 rounded-xl bg-white p-1 text-sm shadow-sm ring-1 ring-[var(--borde)]">
          {(
            [
              [false, 'En curso', nEnCurso],
              [true, 'Historial', nHistorial],
            ] as const
          ).map(([hist, texto, n]) => (
            <Link
              key={texto}
              href={`/postulaciones${hist ? '?vista=historial' : ''}`}
              className={`rounded-lg px-4 py-1.5 font-medium transition ${historial === hist ? 'bg-[var(--marino)] text-white' : 'text-[var(--suave)] hover:bg-[var(--acento-suave)]'}`}
            >
              {texto} <span className={historial === hist ? 'text-white/70' : 'text-[var(--gris)]'}>{n}</span>
            </Link>
          ))}
        </nav>
        <a
          href="/api/postulaciones/exportar"
          className="rounded-lg bg-[var(--marino)] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[var(--marino-2)]"
        >
          Exportar a Excel
        </a>
      </div>

      <form className="flex flex-wrap items-center gap-2" method="get">
        {historial && <input type="hidden" name="vista" value="historial" />}
        <select name="paso" defaultValue={sp.paso ?? ''} className={sel}>
          <option value="">Cualquier paso en curso</option>
          {catalogo.map((c) => (
            <option key={c.numero} value={c.numero}>
              {c.numero}. {c.nombre}
            </option>
          ))}
        </select>
        <select name="responsable" defaultValue={sp.responsable ?? ''} className={sel}>
          <option value="">Cualquier responsable</option>
          {responsables.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        {clientes.length > 0 && (
          <select name="cliente" defaultValue={sp.cliente ?? ''} className={sel}>
            <option value="">Todos los clientes postores</option>
            {clientes.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        )}
        <button className="rounded-lg bg-[var(--marino)] px-5 py-2 text-sm font-medium text-white transition hover:bg-[var(--marino-2)]">Filtrar</button>
        {qsSinVista && (
          <Link href={historial ? '/postulaciones?vista=historial' : '/postulaciones'} className="text-sm text-[var(--suave)] underline">
            Limpiar
          </Link>
        )}
      </form>

      {filas.length === 0 && historial && (
        <p className="panel px-6 py-12 text-center text-sm text-[var(--suave)]">Todavía no hay propuestas terminadas.</p>
      )}
      {filas.length === 0 && !historial && (
        <p className="panel px-6 py-12 text-center text-sm text-[var(--suave)]">
          Todavía no hay postulaciones en marcha. Las convocatorias esperando decisión están en{' '}
          <Link href="/oportunidades" className="text-[var(--acento)] underline">
            Oportunidades
          </Link>
          : al marcar «Postular», la licitación aparece aquí con sus 12 pasos.
        </p>
      )}

      {filas.length > 0 && (
        <>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--suave)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--verde)] text-[10px] font-bold text-white">✓</span> terminado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--marino)] ring-4 ring-[var(--acento-suave)]"><span className="h-1.5 w-1.5 rounded-full bg-white" /></span> en curso
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--rojo)] text-[10px] font-bold text-white">!</span> atrasado según el plan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-4 w-4 rounded-full border-2 border-stone-300" /> pendiente
          </span>
          <span className="inline-flex items-center gap-1.5"><span className="text-stone-300">–</span> no aplica</span>
          <span className="ml-auto">Los pasos que no aparecen en esta tabla se ven en la ficha.</span>
        </div>
        <div className="panel max-h-[calc(100vh-15rem)] overflow-auto">
          <table className="w-full min-w-[900px] table-fixed text-left">
            <colgroup>
              <col className="w-[360px]" />
              <col className="w-[92px]" />
              {pasosVista.map((c) => (
                <col key={c.numero} />
              ))}
              <col className="w-[190px]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_var(--borde)]">
              <tr className=" border-[var(--borde)] align-top text-[11px] leading-tight text-[var(--suave)]">
                <th className="px-4 py-3 text-xs font-medium">Convocatoria</th>
                <th className="px-2 py-3 text-xs font-medium">Presenta</th>
                {pasosVista.map((c) => (
                  <th key={c.numero} className="px-1 py-3 text-center font-medium" title={c.nombre}>
                    {c.nombre}
                  </th>
                ))}
                <th className="px-3 py-3 text-xs font-medium">Avance</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const propios = f.pasos.filter((p) => p.numero >= PRIMER_PASO);
                const actual = propios.find((p) => p.estado === 'EN_CURSO');
                const catActual = actual ? nombreCat.get(actual.numero) : undefined;
                const quien = actual && catActual ? responsableDe(actual, catActual, nombres) : null;
                const tonoActual = actual ? tonoPaso(actual.dias, f.faltan) : 'NEUTRO';
                const venceActual = actual ? (planes.get(f.postulacion.id)?.hitos.find((h) => h.paso === actual.numero)?.vence ?? null) : null;
                const aplican = f.pasos.filter((x) => x.estado !== 'NO_APLICA');
                const hechos = aplican.filter((x) => x.estado === 'TERMINADO').length;
                return (
                  <tr
                    key={f.postulacion.id}
                    className={`group relative border-b border-[var(--borde)] last:border-0 transition hover:bg-[var(--acento-suave)]/60 ${sp.id === f.proceso.id ? 'bg-[var(--acento-suave)]' : ''}`}
                  >
                    <td className="px-4 py-2.5">
                      <Link
                        href={hrefFicha(f.proceso.id)}
                        scroll={false}
                        title={f.proceso.objeto ?? undefined}
                        className="line-clamp-3 text-sm font-semibold leading-snug text-[var(--marino)] after:absolute after:inset-0 after:content-[''] group-hover:text-[var(--acento)]"
                      >
                        {tituloConvocatoria(f.proceso.objeto) ?? f.proceso.nomenclatura}
                      </Link>
                      <p className="mt-0.5 truncate text-xs text-[var(--suave)]">
                        <span className="tabular">{f.proceso.nomenclatura}</span>
                        {f.proceso.linea ? ` · ${f.proceso.linea}` : ''}
                        {f.postulacion.cliente_postor ? ` · ${f.postulacion.cliente_postor}` : ''}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 text-xs">
                      {f.postulacion.resultado ? (
                        <span className="text-[var(--suave)]">{fechaCorta(f.presentacion)}</span>
                      ) : (
                        <>
                          <span className="tabular font-medium">{fechaCorta(f.presentacion)}</span>
                        </>
                      )}
                    </td>
                    {pasosVista.map((c) => {
                      const p = propios.find((x) => x.numero === c.numero);
                      const titulo = `${c.numero}. ${c.nombre}`;
                      let marca;
                      if (!p || p.estado === 'NO_APLICA') marca = <span className="text-stone-300">–</span>;
                      const plan = planes.get(f.postulacion.id);
                      const hito = plan?.hitos.find((h) => h.paso === c.numero);
                      const atrasado = plan?.vencida ? p?.estado !== 'TERMINADO' && p?.estado !== 'NO_APLICA' && c.numero <= 6 : hito?.estado === 'ATRASADO';
                      if (!p || p.estado === 'NO_APLICA') marca = <span className="text-stone-300">–</span>;
                      else if (p.estado === 'TERMINADO')
                        marca = (
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--verde)] text-xs font-bold text-white" aria-label="terminado">✓</span>
                        );
                      else if (atrasado)
                        marca = (
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--rojo)] text-xs font-bold text-white" aria-label="atrasado" title={`${titulo}: ${hito?.vence ? `debía estar listo el ${hito.vence.split('-').reverse().join('/')}` : 'atrasado'}`}>!</span>
                        );
                      else if (p.estado === 'EN_CURSO')
                        marca = (
                          <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full ring-4 ${ANILLO_EN_CURSO[tonoPaso(p.dias, f.faltan)]}`} aria-label="en curso" title={`${titulo}: en curso${hito?.vence ? `, para el ${hito.vence.split('-').reverse().join('/')}` : ''}`}>
                            <span className="h-2 w-2 rounded-full bg-white" />
                          </span>
                        );
                      else marca = <span className="inline-block h-5 w-5 rounded-full border-2 border-stone-300" aria-label="pendiente" />;
                      return (
                        <td key={c.numero} className="px-1 py-2.5 text-center" title={titulo}>
                          {marca}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2.5 text-xs">
                      {f.postulacion.resultado ? (
                        <>
                          <span className="rounded-md bg-stone-100 px-2.5 py-0.5 font-medium text-stone-700">{NOMBRE_RESULTADO[f.postulacion.resultado]}</span>
                          <p className="mt-1 text-[var(--suave)]">{f.total ?? 0} días hábiles</p>
                        </>
                      ) : actual && catActual ? (
                        <>
                          {/* Lo que distingue una fila de otra no es el nombre del paso (ya está en la cabecera
                              de la grilla) sino su fecha: cuándo vence y desde cuándo se está en él. */}
                          <p className="font-medium text-[var(--marino)]">
                            {hechos} de {aplican.length} pasos
                          </p>
                          <p className="mt-0.5 leading-tight">
                            {f.faltan !== null ? (
                              <span
                                className={`rounded-md px-2 py-0.5 font-medium ${
                                  tonoActual === 'ROJO'
                                    ? 'bg-[var(--rojo-suave)] text-[var(--rojo)]'
                                    : tonoActual === 'AMBAR'
                                      ? 'bg-[var(--ambar-suave)] text-[var(--ambar)]'
                                      : 'bg-[var(--verde-suave)] text-[var(--verde)]'
                                }`}
                              >
                                {f.faltan === 1 ? 'falta 1 día' : `faltan ${f.faltan} días`}
                              </span>
                            ) : venceActual ? (
                              <span className="font-medium text-[var(--marino)]">para el {fechaCorta(venceActual)}</span>
                            ) : (
                              <span className="text-[var(--suave)]">sin fecha prevista</span>
                            )}
                            {actual.dias != null && (
                              <span className="text-[var(--suave)]"> · {actual.dias === 1 ? 'hace 1 día' : `hace ${actual.dias} días`}</span>
                            )}
                          </p>
                          <p className="mt-1 flex items-center gap-1.5 truncate text-[var(--suave)]">
                            <Avatar nombre={quien ?? ''} definido={quien !== 'Por definir'} tam="h-5 w-5 text-[9px]" />
                            <span className="truncate">{quien}</span>
                          </p>
                        </>
                      ) : (
                        <span className="text-[var(--suave)]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}

      {sp.id && <FichaPostulacion procesoId={sp.id} cerrarHref={`/postulaciones${qs ? '?' + qs : ''}`} />}
    </div>
  );
}
