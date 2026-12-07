import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { hoyLima, sumarDias } from '@/core/cartera/engine/deadlines';
import { dia } from '@/core/formato/fecha';
import { NOMBRE_ESTADO, TONO_ESTADO, filasCartera, filtrarCartera, procesosDetectados, type EstadoCartera, type FilaCartera } from '@/core/cartera/vista';
import { CANALES, NOMBRE_CANAL, NOMBRE_SECTOR, NOMBRE_TIPO, SECTORES } from '@/core/cartera/clasificacion';
import { deLaHoja } from '@/core/cartera/tipologia';
import { DETECTADAS, esDetectada } from '@/core/postulaciones/db/consultas';
import { millones } from '@/components/repositorio/ui';
import { BotonEnvio } from '@/components/BotonEnvio';
import { subirExcelCartera } from './acciones';
import { FormAccion } from '@/components/FormAccion';
import { claseBoton } from '@/components/ui/estilos';

export const dynamic = 'force-dynamic';

/**
 * Las pestañas son tipos de trabajo, no estados.
 *
 * Antes eran nueve categorías de la plataforma —«Evaluando o por revisar», «Vencidas sin decidir»—
 * que describían en qué parte del flujo estaba cada convocatoria. Eso ya lo dice la columna Estado.
 * Lo que no se podía pedir era «todas las supervisiones de colegios», que es como GBO reparte el
 * trabajo de verdad. La pestaña «Acciones inmediatas» salió el 2026-12-06: de sus cinco motivos
 * quedó uno, «falta el resultado», que también salió: la presentada sin resultado se cierra sola
 * cuando pasa su buena pro.
 */
const VISTAS = [
  { id: 'todas', texto: 'Todas', incluye: (_e?: EstadoCartera, _f?: FilaCartera) => true },
  { id: 'consultoria', texto: 'Consultoría de obra', incluye: (_e: EstadoCartera, f?: FilaCartera, _h?: string) => f?.familia === 'CONSULTORIA' },
  { id: 'obras', texto: 'Ejecución de obra', incluye: (_e: EstadoCartera, f?: FilaCartera, _h?: string) => f?.familia === 'OBRA' },
  { id: 'servicios', texto: 'Servicios', incluye: (_e: EstadoCartera, f?: FilaCartera, _h?: string) => f?.familia === 'SERVICIO' },
] as const;

/**
 * Sector y canal, los otros dos ejes con que GBO reparte la cartera (Willy, 2026-12-07; ver
 * db/migrations/051_canal.sql). Las pestañas son el tipo de trabajo; estos dos van en «Más filtros».
 * «Sin sector» se puede pedir: lo que no se sabe también se busca.
 */
const SIN_SECTOR = 'ninguno';
const pasaSector = (f: FilaCartera, s: string) => !s || (s === SIN_SECTOR ? !f.sector : f.sector === s);
const pasaCanal = (f: FilaCartera, c: string) => !c || f.canal === c;
const canalDe = (c?: string) => CANALES.find(([k]) => k.toLowerCase() === (c ?? '').toLowerCase())?.[0] ?? '';
const sectorDe = (s?: string) => (s === SIN_SECTOR ? SIN_SECTOR : SECTORES.find(([k]) => k === s)?.[0] ?? '');

/** Las líneas que escribía el radar (`linea_sugerida`), que eran un sector. */
const SECTOR_DE_LINEA_RADAR: Record<string, string> = { CARRETERAS: 'CARRETERA', COLEGIOS: 'COLEGIOS', HOSPITALES: 'HOSPITALES', SANEAMIENTO: 'SANEAMIENTO' };

/** La pestaña de cada tipo de trabajo. */
const VISTA_DE_TIPO: Record<string, string> = { CONSULTORIA: 'consultoria', OBRA: 'obras', SERVICIO: 'servicios' };

/**
 * Un enlace guardado antes de los tres ejes, traducido a los filtros de ahora y sin perder el resto
 * de la dirección; null si no hace falta. Como FILTRO_ANTERIOR con los estados: un filtro viejo que
 * se ignorara abriría la lista entera sin decir por qué.
 */
function enlaceAnterior(sp: Record<string, string | string[] | undefined>): string | null {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const x of v == null ? [] : [v].flat()) q.append(k, x);
  let cambio = false;
  if (q.get('v') === 'oxi') {
    q.delete('v');
    q.set('c', 'oxi');
    cambio = true;
  }
  if (q.get('s') === 'INTERNACIONAL') {
    q.delete('s');
    q.set('c', 'internacional');
    cambio = true;
  } else if (q.get('s') === 'SUELOS') {
    q.set('s', 'ENERGIA');
    cambio = true;
  }
  const l = q.get('l');
  if (l !== null) {
    q.delete('l');
    cambio = true;
    // Una línea del radar, en mayúsculas, era sólo un sector; una hoja del Excel dice también tipo y canal.
    const radar = l === l.toUpperCase();
    const h = radar ? { sector: SECTOR_DE_LINEA_RADAR[l] } : deLaHoja(l);
    if (h.sector && !q.get('s')) q.set('s', h.sector);
    if (!radar && h.canal && h.canal !== 'NACIONAL' && !q.get('c')) q.set('c', h.canal.toLowerCase());
    if (!radar && h.familia && !q.get('v')) q.set('v', VISTA_DE_TIPO[h.familia]!);
  }
  return cambio ? `/convocatorias${q.size ? `?${q}` : ''}` : null;
}

/**
 * El filtro de estado son los cuatro estados, con el mismo nombre que la pastilla de la tabla:
 * «Abiertas», «Todas», «Histórico» o «Falta el resultado» no eran estados y confundían (Willy,
 * 2026-12-06). Cada uno se marca o se desmarca, y la lista se abre con los tres abiertos: lo
 * descartado y lo terminado queda en Cerrada, sin marcar. Estado y sector viven en «Más filtros»
 * (Willy, 2026-12-07); afuera queda una pastilla por cada uno que no esté en lo de siempre, para
 * que se vea por qué la lista muestra menos.
 */
/** Los botones rápidos de presentación: esta semana, 2 semanas y 30 días. */
const RAPIDOS = [7, 14, 30] as const;

const ESTADOS_ORDEN: readonly EstadoCartera[] = ['POR_REVISAR', 'PREPARANDO', 'PRESENTADA', 'CERRADA'];
const ABIERTOS: readonly EstadoCartera[] = ['POR_REVISAR', 'PREPARANDO', 'PRESENTADA'];
const ID_ESTADO: Record<EstadoCartera, string> = { POR_REVISAR: 'porevaluar', PREPARANDO: 'preparacion', PRESENTADA: 'presentada', CERRADA: 'cerrada' };

/**
 * Los nombres de filtro de antes del cambio, que siguen en enlaces guardados, en marcadores y en el
 * Centro: llevan a los estados que los reemplazaron en lugar de abrir la lista sin filtro.
 */
const FILTRO_ANTERIOR: Record<string, readonly EstadoCartera[]> = {
  go: ['PREPARANDO'],
  revisar: ['POR_REVISAR'],
  presentadas: ['PRESENTADA'],
  cerradas: ['CERRADA'],
  historico: ['CERRADA'],
  todas: ESTADOS_ORDEN,
  // «Falta el resultado» salió el mismo día: esas convocatorias se cierran solas.
  resultado: ['CERRADA'],
};

/** Desde «Más filtros» llega una casilla por estado (`e=a&e=b`); desde un enlace, separados por coma. */
function estadosDe(e?: string | string[]): readonly EstadoCartera[] {
  if (!e) return ABIERTOS;
  const elegidos = new Set<EstadoCartera>();
  for (const parte of (Array.isArray(e) ? e : [e]).flatMap((x) => x.split(','))) {
    if (Object.hasOwn(FILTRO_ANTERIOR, parte)) FILTRO_ANTERIOR[parte]!.forEach((x) => elegidos.add(x));
    const x = ESTADOS_ORDEN.find((k) => ID_ESTADO[k] === parte);
    if (x) elegidos.add(x);
  }
  return elegidos.size ? ESTADOS_ORDEN.filter((k) => elegidos.has(k)) : ABIERTOS;
}

/** El valor de `e` para un conjunto de estados; vacío cuando es el de siempre, para que la dirección quede limpia. */
const idsDe = (es: readonly EstadoCartera[]) =>
  es.length === ABIERTOS.length && ABIERTOS.every((x) => es.includes(x)) ? '' : ESTADOS_ORDEN.filter((k) => es.includes(k)).map((k) => ID_ESTADO[k]).join(',');

export default async function Convocatorias({ searchParams }: { searchParams: Promise<{ v?: string; q?: string; ficha?: string; id?: string; d?: string; importado?: string; fd?: string; fh?: string; mmin?: string; mmax?: string; o?: string; e?: string | string[]; s?: string; c?: string; l?: string }> }) {
  const sp = await searchParams;
  // El cajón lateral de una convocatoria quedó atrás: ahora tiene página propia. Los enlaces viejos
  // —?id=, que todavía usa el plantel, y ?ficha=— siguen funcionando, pero llevan ahí.
  const suelto = sp.id ?? sp.ficha;
  if (suelto) redirect(`/convocatorias/${suelto}`);
  // La pestaña OXI pasó a ser el canal Obras por Impuestos, y la línea dejó de ser filtro: un enlace
  // guardado lleva a lo mismo con los filtros de ahora.
  const anterior = enlaceAnterior(sp);
  if (anterior) redirect(anterior);
  const base = db();
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  // Una sola cartera: lo que viene del Excel de GBO y lo que el radar principal trajo solo
  // (`incorporacion.ts`) son procesos por igual.
  const todas = filasCartera(base, hoy, cfg.feriadosSet);
  // Desde el Centro de control: «detectadas hoy» lleva a esas convocatorias dentro de la cartera.
  const detectada = esDetectada(sp.d) ? sp.d : null;
  const detectadas = detectada ? procesosDetectados(base, hoy, detectada) : null;
  // Se abre en todos los tipos de trabajo y sólo en lo abierto: ordenada por fecha, lo que vence pronto queda arriba.
  const vista = VISTAS.find((v) => v.id === sp.v) ?? VISTAS[0];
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
    hoy,
  };
  const elegidos = estadosDe(sp.e);
  // El valor de `e` ya normalizado: vacío si son los tres abiertos de siempre.
  const eIds = idsDe(elegidos);
  const incluyeEstado = (f: FilaCartera) => elegidos.includes(f.estado);
  const sector = sectorDe(sp.s);
  const canal = canalDe(sp.c);
  const conFiltro = !!(filtro.desde || filtro.hasta || filtro.min != null || filtro.max != null || q || eIds || sector || canal || detectada);
  // Cuántos filtros de «Más filtros» están puestos: la cifra en el botón dice que hay algo escondido.
  // Las fechas cuentan sólo si no son uno de los botones rápidos, que ya se ven marcados afuera; el
  // monto, sólo si se entendió (un «abc» no filtra y no se cuenta).
  const rangoPropio = !!(filtro.desde || filtro.hasta) && !RAPIDOS.some((n) => filtro.desde === hoy && filtro.hasta === sumarDias(hoy, n));
  const puestos = [eIds, sector, canal, filtro.min != null || filtro.max != null, rangoPropio].filter(Boolean).length;
  // Todo filtro menos la pestaña. La cifra de cada pestaña usa los mismos, para que diga cuántas
  // filas se ven al abrirla: con estado y sector dentro de «Más filtros», una cifra que no los
  // contara no coincidiría con la lista (Willy, 7/12).
  const pasaBusqueda = (f: FilaCartera) =>
    (!detectadas || detectadas.has(f.id)) && (!q || [f.titulo, f.entidad, f.nomenclatura, f.clientePostor, ...(f.postor?.candidatos.map((c) => c.empresa) ?? [])].some((t) => t?.toLowerCase().includes(q)));
  const pasaSinEstado = (f: FilaCartera) => pasaBusqueda(f) && pasaSector(f, sector) && pasaCanal(f, canal);
  const pasa = (f: FilaCartera) => incluyeEstado(f) && pasaSinEstado(f);
  const enVista = (v: (typeof VISTAS)[number]) => filtrarCartera(todas.filter((f) => v.incluye(f.estado, f) && pasa(f)), filtro);
  const filas = enVista(vista);
  // Cuántas filas daría cada opción de sector y de canal con el resto de lo puesto, igual que las
  // casillas de estado: la cifra dice lo que se va a ver al elegirla.
  const cuantas = (prueba: (f: FilaCartera) => boolean) =>
    filtrarCartera(todas.filter((f) => vista.incluye(f.estado, f) && incluyeEstado(f) && pasaBusqueda(f) && prueba(f)), filtro).length;

  const href = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (sp.v) p.set('v', sp.v);
    if (sp.q) p.set('q', sp.q);
    for (const k of ['fd', 'fh', 'mmin', 'mmax', 'o', 'd'] as const) if (sp[k]) p.set(k, sp[k]!);
    if (sector) p.set('s', sector);
    if (canal) p.set('c', canal.toLowerCase());
    if (eIds) p.set('e', eIds);
    for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
    for (const [k, v] of Object.entries(extra)) if (v === '') p.delete(k);
    const s = p.toString();
    return s ? `/convocatorias?${s}` : '/convocatorias';
  };
  const abrir = (f: FilaCartera) => `/convocatorias/${f.id}`;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-semibold text-[var(--marino)]">Cartera de convocatorias</h1>
        <div className="flex flex-wrap items-center gap-2">
        <Link href="/cartera/nueva" className={claseBoton('secundario', 'compacto')}>
          + Registrar una licitación
        </Link>
        <details className="relative">
          <summary className={`${claseBoton('secundario', 'compacto')} cursor-pointer list-none marker:hidden`}>
            Actualizar desde el Excel
          </summary>
          <FormAccion accion={subirExcelCartera} className="absolute right-0 z-20 mt-2 w-80 space-y-2 rounded-xl border border-[var(--borde)] bg-white p-4 text-xs shadow-lg">
            <p className="text-[var(--suave)]">Se sube la versión más reciente de CARTERA_PROCESOS.xlsx. Se agregan las convocatorias nuevas, se actualizan las fechas que venían del Excel y el estado según las notas del Excel. Lo leído del SEACE o corregido aquí se mantiene.</p>
            <input name="excel" type="file" accept=".xlsx" required className="block w-full text-xs" />
            <BotonEnvio enCurso="Importando…" className={claseBoton('primario', 'compacto')}>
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
      <nav aria-label="Tipo de trabajo" className="-mx-4 flex gap-1 overflow-x-auto border-b border-[var(--borde)] px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:px-0">
        {VISTAS.map((v) => {
          const n = v.id === vista.id ? filas.length : enVista(v).length;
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

      {/* Lo que está puesto en «Más filtros» fuera de lo de siempre, a la vista y con su ✕: si no, no se
          sabría por qué la lista muestra menos. «Detectadas» llega desde el Centro. */}
      {(eIds || sector || canal || detectada) && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {eIds && (
            <Link href={href({ e: '' })} className="whitespace-nowrap rounded-full bg-[var(--acento-suave)] px-3 py-1 text-[var(--acento)] hover:opacity-80" title="Volver a los tres estados abiertos">
              {elegidos.length === ESTADOS_ORDEN.length ? 'Todos los estados' : elegidos.map((k) => NOMBRE_ESTADO[k]).join(', ')} ✕
            </Link>
          )}
          {sector && (
            <Link href={href({ s: '' })} className="whitespace-nowrap rounded-full bg-[var(--acento-suave)] px-3 py-1 text-[var(--acento)] hover:opacity-80" title="Quitar este filtro">
              {sector === SIN_SECTOR ? 'Sin sector' : NOMBRE_SECTOR[sector]} ✕
            </Link>
          )}
          {canal && (
            <Link href={href({ c: '' })} className="whitespace-nowrap rounded-full bg-[var(--acento-suave)] px-3 py-1 text-[var(--acento)] hover:opacity-80" title="Quitar este filtro">
              {NOMBRE_CANAL[canal]} ✕
            </Link>
          )}
          {detectada && (
            <Link href={href({ d: '' })} className="whitespace-nowrap rounded-full bg-[var(--acento-suave)] px-3 py-1 text-[var(--acento)] hover:opacity-80" title="Quitar este filtro">
              {DETECTADAS.find((x) => x.clave === detectada)?.nombre} ✕
            </Link>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex shrink-0 rounded-lg border border-[var(--borde)] bg-white p-0.5 text-sm" role="group" aria-label="Presentación">
          {[
            ['Todas', 0],
            ['Esta semana', RAPIDOS[0]],
            ['2 semanas', RAPIDOS[1]],
            ['30 días', RAPIDOS[2]],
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
          {/* Buscar no borra lo puesto en «Más filtros»: con estado y sector escondidos ahí, perderlos
              en silencio al buscar cambiaría la lista sin que se note. */}
          {sp.v && <input type="hidden" name="v" value={sp.v} />}
          {filtro.desde && <input type="hidden" name="fd" value={filtro.desde} />}
          {filtro.hasta && <input type="hidden" name="fh" value={filtro.hasta} />}
          {eIds && <input type="hidden" name="e" value={eIds} />}
          {sector && <input type="hidden" name="s" value={sector} />}
          {canal && <input type="hidden" name="c" value={canal.toLowerCase()} />}
          {sp.mmin && <input type="hidden" name="mmin" value={sp.mmin} />}
          {sp.mmax && <input type="hidden" name="mmax" value={sp.mmax} />}
          {filtro.orden === 'monto' && <input type="hidden" name="o" value="monto" />}
          {detectada && <input type="hidden" name="d" value={detectada} />}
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
            Más filtros{puestos > 0 && <span className="ml-1.5 rounded-full bg-[var(--marino)] px-1.5 text-xs font-semibold text-white">{puestos}</span>}
          </summary>
          <form action="/convocatorias" className="absolute right-0 z-20 mt-2 w-96 max-w-[calc(100vw-2rem)] space-y-3 rounded-xl border border-[var(--borde)] bg-white p-4 text-sm shadow-lg">
            {sp.v && <input type="hidden" name="v" value={sp.v} />}
            {sp.q && <input type="hidden" name="q" value={sp.q} />}
            {detectada && <input type="hidden" name="d" value={detectada} />}
            {filtro.orden === 'monto' && <input type="hidden" name="o" value="monto" />}
            <fieldset>
              <legend className="mb-1 text-xs text-[var(--suave)]">Estado</legend>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                {ESTADOS_ORDEN.map((k) => (
                  <label key={k} className="flex items-center gap-2">
                    <input type="checkbox" name="e" value={ID_ESTADO[k]} defaultChecked={elegidos.includes(k)} className="accent-[var(--marino)]" />
                    <span className="text-[var(--texto)]">{NOMBRE_ESTADO[k]}</span>
                    <span className="text-xs tabular-nums text-[var(--suave)]">{filtrarCartera(todas.filter((f) => vista.incluye(f.estado, f) && f.estado === k && pasaSinEstado(f)), filtro).length}</span>
                  </label>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-[var(--suave)]">Sin ninguno marcado, se muestran los tres abiertos.</p>
            </fieldset>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs text-[var(--suave)]">Sector</span>
                <select name="s" defaultValue={sector} aria-label="Sector" className="w-full rounded-lg border border-[var(--borde)] bg-white px-2 py-1.5">
                  <option value="">Todos ({cuantas((f) => pasaCanal(f, canal))})</option>
                  {[...SECTORES.map(([k, nombre]) => [k, nombre] as const), [SIN_SECTOR, 'Sin sector'] as const].map(([k, nombre]) => (
                    <option key={k} value={k}>
                      {nombre} ({cuantas((f) => pasaSector(f, k) && pasaCanal(f, canal))})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-[var(--suave)]">Canal</span>
                <select name="c" defaultValue={canal.toLowerCase()} aria-label="Canal" className="w-full rounded-lg border border-[var(--borde)] bg-white px-2 py-1.5">
                  <option value="">Todos ({cuantas((f) => pasaSector(f, sector))})</option>
                  {CANALES.map(([k, nombre]) => (
                    <option key={k} value={k.toLowerCase()}>
                      {nombre} ({cuantas((f) => pasaCanal(f, k) && pasaSector(f, sector))})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <fieldset>
              <legend className="mb-1 text-xs text-[var(--suave)]">Presentación entre</legend>
              <div className="flex items-center gap-2">
                <input type="date" name="fd" defaultValue={filtro.desde ?? ''} aria-label="Desde" className="w-full min-w-0 rounded-lg border border-[var(--borde)] bg-white px-2 py-1.5 text-[var(--texto)]" />
                <span className="text-xs text-[var(--suave)]">y</span>
                <input type="date" name="fh" defaultValue={filtro.hasta ?? ''} aria-label="Hasta" className="w-full min-w-0 rounded-lg border border-[var(--borde)] bg-white px-2 py-1.5 text-[var(--texto)]" />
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
              const activa = f.estado !== 'CERRADA' && f.estado !== 'PRESENTADA';
              // La urgencia se ve antes de leer: una franja al borde de la fila.
              const urgencia = !activa || f.faltan === null ? '' : f.faltan <= 2 ? 'border-[var(--rojo)]' : f.faltan <= 5 ? 'border-[var(--ambar)]' : '';
              // La experiencia exigida solo se muestra cuando alguien registró una distinta del valor referencial.
              const exigidaPropia = p && !p.exigidaPorDefecto && p.exigida !== p.valorReferencial;
              return (
                <tr key={f.clave} data-proceso={f.id} className={`align-top hover:bg-[var(--acento-suave)]/30 ${f.estado === 'CERRADA' ? 'text-[var(--suave)]' : ''}`}>
                  <td className={`max-w-[26rem] border-l-[3px] py-3 pl-5 pr-3 ${urgencia || 'border-transparent'}`}>
                    <Link href={abrir(f)} scroll={false} className="group block">
                      <span className="line-clamp-2 font-semibold leading-snug text-[var(--marino)] group-hover:underline">{f.titulo}</span>
                      <span className="mt-0.5 block truncate text-xs text-[var(--suave)]">
                        {[
                          // En «Todas» el tipo de trabajo es lo que distingue una obra de su supervisión; en su pestaña ya se sabe.
                          vista.id === 'todas' || !f.familia ? (f.familia ? NOMBRE_TIPO[f.familia] : 'Sin tipo de trabajo') : null,
                          f.sector ? NOMBRE_SECTOR[f.sector] : 'Sin sector',
                          f.canal ? (f.canal !== 'NACIONAL' ? NOMBRE_CANAL[f.canal] : null) : 'Canal por confirmar',
                          f.entidad,
                          f.nomenclatura ?? 'sin nomenclatura',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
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
                    <span className={`inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${TONO_ESTADO[f.estado]}`}>{NOMBRE_ESTADO[f.estado]}</span>
                    {f.motivo && <span className="mt-1 block max-w-[10rem] text-xs text-[var(--suave)]">{f.motivo}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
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
