import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { hoyLima, sumarDias } from '@/core/cartera/engine/deadlines';
import { dia } from '@/core/formato/fecha';
import { ACTIVOS, NOMBRE_ESTADO, accionInmediata, filasCartera, filtrarCartera, type EstadoCartera, type FilaCartera } from '@/core/cartera/vista';
import { NOMBRE_SECTOR } from '@/core/cartera/clasificacion';
import { PestanasConvocatorias } from '@/components/centro/PestanasConvocatorias';
import { FichaOportunidad } from '@/components/oportunidades/FichaOportunidad';
import { AccionesInmediatas } from '@/components/cartera/AccionesInmediatas';
import { millones } from '@/components/repositorio/ui';
import { BotonEnvio } from '@/components/BotonEnvio';
import { SelectAuto } from '@/components/postulaciones/SelectAuto';
import { subirExcelCartera } from './acciones';
import { FormAccion } from '@/components/FormAccion';

export const dynamic = 'force-dynamic';


const TONO: Record<EstadoCartera, string> = {
  POR_REVISAR: 'bg-[var(--acento-suave)] text-[var(--acento)]',
  EVALUANDO: 'bg-[var(--ambar-suave)] text-[var(--ambar)]',
  PREPARANDO: 'bg-[var(--marino)] text-white',
  PRESENTADA: 'bg-[var(--fondo)] text-[var(--marino)] ring-1 ring-inset ring-[var(--borde)]',
  GANADA: 'bg-[var(--verde)] text-white',
  NO_GANADA: 'bg-[var(--fondo)] text-[var(--suave)]',
  VENCIDA: 'bg-[var(--fondo)] text-[var(--gris)]',
  DESCARTADA: 'bg-[var(--fondo)] text-[var(--gris)]',
};

/**
 * Las pestañas son tipos de trabajo, no estados.
 *
 * Antes eran nueve categorías de la plataforma —«Evaluando o por revisar», «Vencidas sin decidir»—
 * que describían en qué parte del flujo estaba cada convocatoria. Eso ya lo dice la columna Estado
 * y el apartado de acciones inmediatas. Lo que no se podía pedir era «todas las supervisiones de
 * colegios», que es como GBO reparte el trabajo de verdad.
 */
const VISTAS = [
  { id: 'acciones', texto: 'Acciones inmediatas', incluye: (_e: EstadoCartera, f?: FilaCartera, hoy?: string) => !!f && !!hoy && accionInmediata(f, hoy) !== null },
  { id: 'consultoria', texto: 'Consultoría de obra', incluye: (_e: EstadoCartera, f?: FilaCartera, _h?: string) => f?.familia === 'CONSULTORIA' },
  { id: 'oxi', texto: 'OXI', incluye: (_e: EstadoCartera, f?: FilaCartera, _h?: string) => f?.familia === 'OXI' },
  { id: 'obras', texto: 'Obras', incluye: (_e: EstadoCartera, f?: FilaCartera, _h?: string) => f?.familia === 'OBRA' },
  { id: 'servicios', texto: 'Servicios', incluye: (_e: EstadoCartera, f?: FilaCartera, _h?: string) => f?.familia === 'SERVICIO' },
  { id: 'todas', texto: 'Todas', incluye: (_e?: EstadoCartera, _f?: FilaCartera, _h?: string) => true },
] as const;

/**
 * El estado, que dejó de ser pestaña y pasó a ser un filtro a la vista.
 *
 * Por omisión se muestra lo decidido. De 105 convocatorias, 91 están sin decidir: si entran en la
 * misma lista, las catorce que de verdad se están trabajando quedan sepultadas y una convocatoria
 * que nadie miró se ve tan urgente como un expediente a dos días de entregarse. Sin decidir es su
 * propio filtro, a un clic, y nunca el que se abre solo.
 */

const ESTADOS_FILTRO = [
  { id: '', texto: 'En curso', incluye: (f: FilaCartera) => f.estado === 'PREPARANDO' || f.estado === 'PRESENTADA' },
  { id: 'preparando', texto: 'Preparando', incluye: (f: FilaCartera) => f.estado === 'PREPARANDO' },
  { id: 'presentadas', texto: 'Presentadas', incluye: (f: FilaCartera) => f.estado === 'PRESENTADA' },
  { id: 'sindecidir', texto: 'Sin decidir', incluye: (f: FilaCartera) => f.estado === 'EVALUANDO' || f.estado === 'POR_REVISAR' },
  { id: 'cerradas', texto: 'Cerradas', incluye: (f: FilaCartera) => !ACTIVOS.has(f.estado) },
  { id: 'todas', texto: 'Todas', incluye: () => true },
] as const;


export default async function Convocatorias({ searchParams }: { searchParams: Promise<{ v?: string; q?: string; ficha?: string; op?: string; id?: string; t?: string; importado?: string; l?: string; fd?: string; fh?: string; mmin?: string; mmax?: string; o?: string; e?: string; s?: string; a?: string }> }) {
  const sp = await searchParams;
  // El cajón lateral de una convocatoria quedó atrás: ahora tiene página propia. Los enlaces viejos
  // —?id= y ?ficha=— siguen funcionando, pero llevan ahí.
  const suelto = sp.id ?? sp.ficha;
  if (suelto) redirect(`/convocatorias/${suelto}${sp.t === 'pasos' || sp.ficha ? '#expediente' : ''}`);
  const base = db();
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  // Una sola cartera: lo que viene del Excel de GBO y lo que encontró el barrido, en la misma lista.
  //
  // Estuvieron separadas en dos pantallas por un motivo razonable —algo que nadie miró todavía no
  // puede verse tan importante como un expediente en marcha— pero la separación era justo lo que
  // GBO pedía no tener. Lo que resuelve el motivo no es partir la lista, son el umbral y el orden:
  // `filasCartera` sólo trae lo detectado que está en el radar principal de GBO, y el filtro de
  // estado abre en lo que se está trabajando, con lo nuevo a un clic en «Sin decidir».
  const todas = filasCartera(base, hoy, cfg.feriadosSet);
  // Sin pestaña pedida se abre en lo que hay que hacer, no en la lista completa: entrar a la cartera
  // y ver 105 filas obliga a buscar; entrar y ver lo que vence hoy, no.
  const vista = VISTAS.find((v) => v.id === sp.v) ?? VISTAS[0];
  const enAcciones = vista.id === 'acciones';
  const q = (sp.q ?? '').trim().toLowerCase();
  const FECHA = /^\d{4}-\d{2}-\d{2}$/;
  const millonesA = (v?: string) => {
    const n = Number((v ?? '').replace(',', '.'));
    return v && Number.isFinite(n) && n >= 0 ? Math.round(n * 1_000_000) : null;
  };
  const filtro = {
    desde: sp.fd && FECHA.test(sp.fd) ? sp.fd : null,
    hasta: sp.fh && FECHA.test(sp.fh) ? sp.fh : null,
    min: millonesA(sp.mmin),
    max: millonesA(sp.mmax),
    orden: sp.o === 'monto' ? ('monto' as const) : ('fecha' as const),
  };
  const estado = ESTADOS_FILTRO.find((e) => e.id === sp.e) ?? ESTADOS_FILTRO[0];
  const sector = sp.s ?? '';
  // El motivo con el que se llegó desde el tablero: sin él la lista mezcla cinco cosas distintas y
  // quien hizo clic en «anotar el resultado» aterriza sobre una tarjeta de cronograma.
  const MOTIVOS_VALIDOS = ['CRONOGRAMA', 'PRESENTO', 'VENCIO', 'RESULTADO', 'ELEVADO', 'REVISAR'] as const;
  const motivo = (MOTIVOS_VALIDOS as readonly string[]).includes(sp.a ?? '') ? (sp.a as (typeof MOTIVOS_VALIDOS)[number]) : null;
  const conFiltro = !!(filtro.desde || filtro.hasta || filtro.min != null || filtro.max != null || sp.l || q || sp.e || sector);
  // Los filtros finos se abren solos cuando hay alguno puesto: si no, el operador no sabría por qué ve menos filas.
  const avanzado = !!(sp.l || sp.mmin || sp.mmax);
  const filas = filtrarCartera(
    todas.filter(
      (f) => vista.incluye(f.estado, f, hoy) && (enAcciones || estado.incluye(f)) && (!sector || f.sector === sector) && (!sp.l || f.linea === sp.l) && (!q || [f.titulo, f.entidad, f.nomenclatura, f.clientePostor, ...(f.postor?.candidatos.map((c) => c.empresa) ?? [])].some((t) => t?.toLowerCase().includes(q))),
    ),
    filtro,
  );
  const lineas = [...new Set(todas.map((f) => f.linea).filter(Boolean) as string[])].sort();
  // Los sectores que esta pestaña tiene de verdad: ofrecer «Hospitales» en una familia sin hospitales
  // es un filtro que siempre devuelve cero.
  const sectores = [...new Set(todas.filter((f) => vista.incluye(f.estado, f, hoy)).map((f) => f.sector).filter(Boolean) as string[])].sort();
  const postulaciones = new Map(
    (base.prepare('SELECT proceso_id, id FROM postulaciones').all() as { proceso_id: string; id: string }[]).map((r) => [r.proceso_id, r.id]),
  );

  const href = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (sp.v) p.set('v', sp.v);
    if (sp.q) p.set('q', sp.q);
    if (sp.l) p.set('l', sp.l);
    for (const k of ['fd', 'fh', 'mmin', 'mmax', 'o', 'e', 's', 'a'] as const) if (sp[k]) p.set(k, sp[k]!);
    for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
    for (const [k, v] of Object.entries(extra)) if (v === '') p.delete(k);
    const s = p.toString();
    return s ? `/convocatorias?${s}` : '/convocatorias';
  };
  // Una convocatoria tiene página propia: el cajón lateral sobrevive solo para las oportunidades,
  // que todavía no la tienen.
  const abrir = (f: FilaCartera) => (f.tipo === 'OPORTUNIDAD' ? href({ op: f.id }) : `/convocatorias/${f.id}`);

  return (
    <div className="space-y-4">
      <PestanasConvocatorias />
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-semibold text-[var(--marino)]">Cartera de convocatorias</h1>
        <div className="flex flex-wrap items-center gap-2">
        <details className="relative">
          <summary className="cursor-pointer list-none rounded-lg border border-[var(--borde)] bg-white px-3 py-1.5 text-sm text-[var(--marino)] marker:hidden hover:bg-[var(--fondo)]">
            Actualizar desde el Excel
          </summary>
          <FormAccion accion={subirExcelCartera} className="absolute right-0 z-20 mt-2 w-80 space-y-2 rounded-xl border border-[var(--borde)] bg-white p-4 text-xs shadow-lg">
            <p className="text-[var(--suave)]">Suba la versión más reciente de CARTERA_PROCESOS.xlsx. Se agregan las convocatorias nuevas, se actualizan las fechas que venían del Excel y el estado según sus notas. Lo leído del SEACE o corregido aquí se mantiene.</p>
            <input name="excel" type="file" accept=".xlsx" required className="block w-full text-xs" />
            <BotonEnvio enCurso="Importando…" className="rounded-lg bg-[var(--marino)] px-3 py-1.5 font-semibold text-white">
              Importar
            </BotonEnvio>
          </FormAccion>
        </details>
        </div>
      </header>

      {sp.importado && (() => {
        const fila = base.prepare(`SELECT valor FROM configuracion WHERE clave = 'excel_ultima_importacion'`).get() as { valor: string } | undefined;
        if (!fila) return null;
        const r = JSON.parse(fila.valor) as { archivo: string; creadas: number; fechas: number; estados: number; avisos: string[] };
        return (
          <div className="rounded-xl bg-[var(--verde-suave)] px-4 py-3 text-sm text-[var(--verde)]">
            <p className="font-semibold">
              {r.archivo} importado: {r.creadas} {r.creadas === 1 ? 'convocatoria nueva' : 'convocatorias nuevas'}, {r.fechas} {r.fechas === 1 ? 'fecha actualizada' : 'fechas actualizadas'} y{' '}
              {r.estados} {r.estados === 1 ? 'cambio de estado' : 'cambios de estado'}.
            </p>
            {r.avisos.length > 0 && (
              <details className="mt-1 text-[var(--marino)]">
                <summary className="cursor-pointer">
                  {r.avisos.length} {r.avisos.length === 1 ? 'fecha difiere' : 'fechas difieren'} del SEACE o de lo corregido aquí: se mantuvo lo de la plataforma
                </summary>
                <ul className="mt-1 list-disc pl-5 text-xs">
                  {r.avisos.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        );
      })()}
      <nav aria-label="Filtrar por estado" className="-mx-4 flex gap-1 overflow-x-auto border-b border-[var(--borde)] px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:px-0">
        {VISTAS.map((v) => {
          const n = todas.filter((f) => v.incluye(f.estado, f, hoy)).length;
          const activa = v.id === vista.id;
          return (
            <Link
              key={v.id}
              href={href({ v: v.id })}
              aria-current={activa ? 'page' : undefined}
              className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm ${activa ? 'border-[var(--marino)] font-semibold text-[var(--marino)]' : 'border-transparent text-[var(--suave)] hover:text-[var(--marino)]'}`}
            >
              {v.texto} <span className="text-xs font-normal">{n}</span>
            </Link>
          );
        })}
      </nav>

      {/* Estado y sector salen del cajón de «Más filtros»: son los dos cortes que se usan todo el
          día y esconderlos detrás de un clic los volvía invisibles. */}
      {!enAcciones && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 text-xs text-[var(--suave)]">Estado</span>
            {ESTADOS_FILTRO.map((e) => {
              const activo = e.id === estado.id;
              return (
                <Link
                  key={e.id || 'todos'}
                  href={href({ e: e.id })}
                  aria-current={activo ? 'true' : undefined}
                  className={`whitespace-nowrap rounded-full px-3 py-1 ${activo ? 'bg-[var(--marino)] font-medium text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`}
                >
                  {e.texto} <span className="text-xs opacity-70 tabular-nums">{todas.filter((f) => vista.incluye(f.estado, f, hoy) && e.incluye(f)).length}</span>
                </Link>
              );
            })}
          </div>

          {sectores.length > 1 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-xs text-[var(--suave)]">Sector</span>
              {[['', 'Todos'] as const, ...sectores.map((x) => [x, NOMBRE_SECTOR[x] ?? x] as const)].map(([id, texto]) => {
                const activo = id === sector;
                return (
                  <Link
                    key={id || 'todos'}
                    href={href({ s: id })}
                    aria-current={activo ? 'true' : undefined}
                    className={`whitespace-nowrap rounded-full px-3 py-1 ${activo ? 'bg-[var(--marino)] font-medium text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`}
                  >
                    {texto}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex shrink-0 rounded-lg border border-[var(--borde)] bg-white p-0.5 text-sm" role="group" aria-label="Presentación">
          {[
            ['Todas', 0],
            ['Esta semana', 7],
            ['2 semanas', 14],
            ['30 días', 30],
          ].map(([t, n]) => {
            const dias = n as number;
            const fh = dias ? sumarDias(hoy, dias) : '';
            const activo = dias ? filtro.desde === hoy && filtro.hasta === fh : !filtro.desde && !filtro.hasta;
            return (
              <Link
                key={t}
                href={dias ? href({ fd: hoy, fh }) : href({ fd: '', fh: '' })}
                aria-current={activo ? 'true' : undefined}
                className={`whitespace-nowrap rounded-md px-2.5 py-1.5 sm:px-3 ${activo ? 'bg-[var(--marino)] font-semibold text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`}
              >
                {t}
              </Link>
            );
          })}
        </div>

        {/* Ordenar es lo que más se toca: lo que vence antes y lo que más genera son los dos criterios
            con los que se decide postular, así que vive en la barra de filtros y no dentro de «Más filtros». */}
        <div className="flex shrink-0 rounded-lg border border-[var(--borde)] bg-white p-0.5 text-sm" role="group" aria-label="Ordenar">
          {([['fecha', 'Ordenar por fecha'], ['monto', 'Ordenar por monto']] as const).map(([o, texto]) => {
            const activo = filtro.orden === o;
            return (
              <Link
                key={o}
                href={href({ o: o === 'fecha' ? '' : o })}
                aria-current={activo ? 'true' : undefined}
                className={`whitespace-nowrap rounded-md px-2.5 py-1.5 sm:px-3 ${activo ? 'bg-[var(--marino)] font-semibold text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`}
              >
                {texto}
              </Link>
            );
          })}
        </div>

        <form action="/convocatorias" className="flex min-w-56 flex-1 items-center gap-2 text-sm">
          {sp.v && <input type="hidden" name="v" value={sp.v} />}
          {filtro.desde && <input type="hidden" name="fd" value={filtro.desde} />}
          {filtro.hasta && <input type="hidden" name="fh" value={filtro.hasta} />}
          <input
            name="q"
            defaultValue={sp.q}
            placeholder="Buscar entidad, obra o empresa…"
            aria-label="Buscar convocatorias"
            className="min-w-40 flex-1 rounded-lg border border-[var(--borde)] bg-white px-3 py-1.5 focus:border-[var(--acento)] focus:outline-none"
          />
          <button className="rounded-lg bg-[var(--marino)] px-4 py-1.5 font-medium text-white hover:bg-[var(--marino-2)]">Buscar</button>
        </form>

        <details className="relative">
          <summary className="cursor-pointer list-none rounded-lg border border-[var(--borde)] bg-white px-3 py-1.5 text-sm text-[var(--marino)] marker:hidden hover:bg-[var(--fondo)]">
            Más filtros{avanzado && <span className="ml-1.5 rounded-full bg-[var(--marino)] px-1.5 text-xs font-semibold text-white">{[sp.l, sp.mmin || sp.mmax].filter(Boolean).length}</span>}
          </summary>
          <form action="/convocatorias" className="absolute right-0 z-20 mt-2 w-80 space-y-3 rounded-xl border border-[var(--borde)] bg-white p-4 text-sm shadow-lg">
            {sp.v && <input type="hidden" name="v" value={sp.v} />}
            {sp.q && <input type="hidden" name="q" value={sp.q} />}
            {filtro.orden === 'monto' && <input type="hidden" name="o" value="monto" />}
            <fieldset>
              <legend className="mb-1 text-xs text-[var(--suave)]">Presentación entre</legend>
              <div className="flex items-center gap-2">
                <input type="date" name="fd" defaultValue={filtro.desde ?? ''} aria-label="Desde" className="w-full rounded-lg border border-[var(--borde)] bg-white px-2 py-1.5 text-[var(--texto)]" />
                <span className="text-xs text-[var(--suave)]">y</span>
                <input type="date" name="fh" defaultValue={filtro.hasta ?? ''} aria-label="Hasta" className="w-full rounded-lg border border-[var(--borde)] bg-white px-2 py-1.5 text-[var(--texto)]" />
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-1 text-xs text-[var(--suave)]">Valor referencial, en millones</legend>
              <div className="flex items-center gap-2">
                <input name="mmin" inputMode="decimal" defaultValue={sp.mmin ?? ''} placeholder="desde" aria-label="Desde, en millones" className="w-full rounded-lg border border-[var(--borde)] bg-white px-2 py-1.5 text-right tabular-nums" />
                <span className="text-xs text-[var(--suave)]">a</span>
                <input name="mmax" inputMode="decimal" defaultValue={sp.mmax ?? ''} placeholder="hasta" aria-label="Hasta, en millones" className="w-full rounded-lg border border-[var(--borde)] bg-white px-2 py-1.5 text-right tabular-nums" />
              </div>
            </fieldset>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--suave)]">Línea</span>
              <SelectAuto name="l" defaultValue={sp.l ?? ''} label="Línea de negocio" className="w-full rounded-lg border border-[var(--borde)] bg-white px-2 py-1.5">
                <option value="">Todas</option>
                {lineas.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </SelectAuto>
            </label>
            <div className="flex items-center justify-between">
              <button className="rounded-lg bg-[var(--marino)] px-4 py-1.5 font-medium text-white hover:bg-[var(--marino-2)]">Aplicar</button>
              {conFiltro && (
                <Link href={sp.v ? `/convocatorias?v=${sp.v}` : '/convocatorias'} className="text-[var(--acento)] hover:underline">
                  Quitar filtros
                </Link>
              )}
            </div>
          </form>
        </details>

        <p className="ml-auto shrink-0 text-xs text-[var(--suave)]">
          {filas.length} {filas.length === 1 ? 'convocatoria' : 'convocatorias'}
          {(() => {
            // El total suma solo lo que tiene valor publicado, y lo dice: una cifra que deja fuera
            // filas en silencio es la primera que alguien cuestiona.
            const conValor = filas.filter((f) => f.valorReferencial != null);
            const sinValor = filas.length - conValor.length;
            if (conValor.length === 0) return filas.length > 0 ? ' · ninguna con valor publicado' : '';
            return ` · ${millones(conValor.reduce((t, f) => t + f.valorReferencial!, 0))} en ${conValor.length} con valor publicado${sinValor > 0 ? ` · ${sinValor} sin valor` : ''}`;
          })()}
        </p>
      </div>

      {enAcciones ? (
        <AccionesInmediatas filas={filas} hoy={hoy} postulaciones={postulaciones} motivo={motivo} href={(a) => href({ a })} />
      ) : (
      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[52rem] text-sm">
          <thead className="whitespace-nowrap text-left text-xs text-[var(--suave)]">
            <tr className="border-b border-[var(--borde)]">
              <th className="py-2.5 pl-5 pr-3 font-medium">Convocatoria</th>
              <th className="px-3 py-2.5 font-medium">Presenta</th>
              <th className="px-3 py-2.5 text-right font-medium">Valor referencial</th>
              <th className="px-3 py-2.5 font-medium">Postor</th>
              <th className="px-4 py-2.5 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--borde)]">
            {filas.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-[var(--suave)]">
                  {conFiltro ? 'Ninguna convocatoria cumple estos filtros.' : 'No hay convocatorias en esta vista.'}
                </td>
              </tr>
            )}
            {filas.map((f) => {
              const p = f.postor;
              const activa = ACTIVOS.has(f.estado) && f.estado !== 'PRESENTADA';
              // La urgencia se ve antes de leer: una franja al borde de la fila.
              const urgencia = !activa || f.faltan === null ? '' : f.faltan <= 2 ? 'border-[var(--rojo)]' : f.faltan <= 5 ? 'border-[var(--ambar)]' : '';
              // La experiencia exigida solo se muestra cuando alguien registró una distinta del valor referencial.
              const exigidaPropia = p && !p.exigidaPorDefecto && p.exigida !== p.valorReferencial;
              return (
                <tr key={f.clave} className={`align-top hover:bg-[var(--acento-suave)]/30 ${ACTIVOS.has(f.estado) ? '' : 'text-[var(--suave)]'}`}>
                  <td className={`max-w-[26rem] border-l-[3px] py-3 pl-5 pr-3 ${urgencia || 'border-transparent'}`}>
                    <Link href={abrir(f)} scroll={false} className="group block">
                      <span className="line-clamp-2 font-semibold leading-snug text-[var(--marino)] group-hover:underline">{f.titulo}</span>
                      <span className="mt-0.5 block truncate text-xs text-[var(--suave)]">
                        {[f.linea, f.entidad, f.nomenclatura ?? 'sin nomenclatura'].filter(Boolean).join(' · ')}
                      </span>
                    </Link>
                    {f.incidenciaTono === 'AVISO' && f.incidencia && (
                      <span className="mt-1.5 inline-block rounded-md bg-[var(--ambar-suave)] px-2 py-0.5 text-xs font-medium text-[var(--ambar)]">{f.incidencia}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-sm">
                    {f.presentacion ? (
                      <>
                        <span className={`block font-medium ${urgencia === 'border-[var(--rojo)]' ? 'text-[var(--rojo)]' : 'text-[var(--texto)]'}`}>
                          {f.presentacion === hoy ? 'hoy' : dia(f.presentacion)}
                        </span>
                        {activa && f.faltan !== null && f.faltan > 0 && (
                          <span className="text-xs text-[var(--suave)]">faltan {f.faltan} {f.faltan === 1 ? 'día' : 'días'}</span>
                        )}
                        {f.estado === 'PRESENTADA' && f.buenaPro && <span className="text-xs text-[var(--suave)]">buena pro {dia(f.buenaPro)}</span>}
                      </>
                    ) : (
                      <span className="text-[var(--suave)]">sin fecha</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right">
                    <span className="block font-medium tabular-nums text-[var(--texto)]">{millones(f.valorReferencial ?? p?.valorReferencial)}</span>
                    {exigidaPropia && <span className="text-xs tabular-nums text-[var(--suave)]">exige {millones(p.exigida)}</span>}
                  </td>
                  <td className="max-w-[13rem] px-3 py-3 text-xs">
                    {p && p.candidatos.length > 0 ? (
                      <>
                        <ul className="space-y-0.5">
                          {p.candidatos.map((c) => (
                            <li key={c.empresa_id} className={`truncate ${c.estado === 'DESCARTADO' ? 'line-through opacity-50' : ''}`}>
                              <Link href={`/repositorio/empresas/${c.empresa_id}`} className="hover:underline">
                                {nombreCorto(c.empresa)}
                              </Link>
                              {c.participacion_pct != null && <span className="text-[var(--suave)]"> {c.participacion_pct} %</span>}
                            </li>
                          ))}
                        </ul>
                        {p.alcanza === true && <span className="mt-1 block font-semibold text-[var(--verde)]">Experiencia alcanza</span>}
                        {p.alcanza === false && <span className="mt-1 block font-semibold text-[var(--rojo)]">Faltan {millones(p.falta)}</span>}
                      </>
                    ) : f.clientePostor ? (
                      <span>{f.clientePostor}</span>
                    ) : (
                      <span className="text-[var(--suave)]">Sin definir</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONO[f.estado]}`}>{NOMBRE_ESTADO[f.estado]}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}

      {sp.op && <FichaOportunidad id={sp.op} cerrarHref={href({})} />}
    </div>
  );
}

/** Nombre corto de una empresa para la tabla: sin «Co., Ltd.», «S.A.C.» ni «Sucursal del Perú». */
function nombreCorto(n: string) {
  const corto = n
    .replace(/\s+(Sucursal del Per[uú])$/i, '')
    .replace(/,?\s+(Co\.,?\s*Ltd\.?|S\.A\.C\.|S\.A\.|S\.R\.L\.|E\.I\.R\.L\.)$/i, '')
    .replace(/\s+(Project Management|International Construction Consulting).*$/i, '');
  return corto.length > 28 ? corto.slice(0, 26) + '…' : corto;
}
