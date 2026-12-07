import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { requerirSesion } from '@/auth';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { NOMBRE_ESTADO, TONO_ESTADO } from '@/core/cartera/estado';
import { diaDe, fechaHora, relativo } from '@/core/formato/fecha';
import {
  detectadas,
  enPreparacion,
  NOMBRE_NOTIFICACION,
  notificaciones,
  presentaciones,
  RANGOS,
  rangoDe,
  DIAS_NOTIFICACIONES,
  type FilaProceso,
  type Notificacion,
} from '@/core/centro/inicio';
import { ultimaBusqueda } from '@/core/postulaciones/engine/diaria';
import { colaDeFichas } from '@/core/postulaciones/engine/colaFichas';
import { enlaceSeace } from '@/components/cartera/ui';
import { AlVolver } from '@/components/centro/AlVolver';
import { GraficoPresentaciones } from '@/components/centro/GraficoPresentaciones';
import { TablaProcesos } from '@/components/centro/TablaProcesos';
import * as I from '@/components/centro/Iconos';

export const dynamic = 'force-dynamic';

/**
 * Centro de control, según el boceto de Willy (2026-12-06). Las reglas están en
 * `core/centro/inicio.ts`; acá sólo se dibujan.
 *
 * Arriba a la izquierda, las presentaciones por fecha con el filtro de 7, 14 o 30 días; encima del
 * gráfico, lo que vence en ese período y los procesos sin actualizar, porque siguen al mismo filtro.
 * A la derecha, lo que está en preparación y lo detectado (Willy, 7/12). Abajo, la tabla de
 * procesos y, al lado, las notificaciones del SEACE.
 */

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`;
/** El área de barras del gráfico: bajo, para que el panel quede del alto de las dos cifras de la derecha (Willy, 7/12). */
const ALTO_GRAFICO = 96;

/**
 * S/ 34.5 M · S/ 850 mil · S/ 9 999. Las cifras de tablero se leen compactas; la exacta está en la ficha.
 * Se redondea antes de elegir la unidad: 999 600 es «S/ 1 M», no «S/ 1,000 mil». Sin dato no es cero.
 */
function compacto(v: number | null, moneda?: string | null): string {
  if (v == null || !Number.isFinite(v) || v < 0) return 'Sin monto';
  const pre = moneda && moneda !== 'PEN' ? `${moneda} ` : 'S/ ';
  const miles = Math.round(v / 1_000);
  if (miles >= 1_000) return `${pre}${(v / 1_000_000).toLocaleString('es-PE', { maximumFractionDigits: 1 })} M`;
  if (v >= 10_000) return `${pre}${miles.toLocaleString('es-PE')} mil`;
  return `${pre}${Math.round(v).toLocaleString('es-PE')}`;
}

/* ---------------------------------------------------------------------------------- piezas */

function Panel({ id, titulo, icono, detalle, accion, children, className = '' }: { id?: string; titulo: string; icono: React.ReactNode; detalle?: React.ReactNode; accion?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={`scroll-mt-20 flex min-w-0 flex-col rounded-2xl border border-[var(--borde)] bg-white shadow-[0_1px_2px_rgba(0,31,61,0.04)] ${className}`}>
      <header className="flex flex-wrap items-center gap-3 px-5 pt-4 pb-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--fondo)] text-[var(--marino)]">{icono}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold leading-tight text-[var(--marino)]">{titulo}</h2>
          {detalle && <p className="text-xs text-[var(--suave)]">{detalle}</p>}
        </div>
        {accion && <div className="w-full shrink-0 sm:w-auto">{accion}</div>}
      </header>
      {children}
    </section>
  );
}

/**
 * Una cifra de la tarjeta de resumen, en su propio recuadro: el número y su unidad a la izquierda y,
 * a la derecha, un gráfico mínimo que dice cómo se reparte (Willy, 7/12). `urgente` pinta la cifra
 * en rojo: la usa sólo lo que vence pronto, para que el rojo siga significando «el plazo corre» y
 * no se vuelva decoración.
 */
function Dato({ etiqueta, valor, unidad, detalle, icono, grafico, pie, href, urgente = false }: { etiqueta: string; valor: string; unidad?: string; detalle?: React.ReactNode; icono: React.ReactNode; grafico?: React.ReactNode; pie?: React.ReactNode; href?: string; urgente?: boolean }) {
  const rojo = urgente && valor !== '0';
  return (
    <div className="flex flex-1 flex-col justify-center rounded-xl bg-[#F6F8FB] px-4 py-3">
      <div className="flex items-center gap-2 text-xs font-medium text-[var(--suave)]">
        <span className={`grid h-5 w-5 place-items-center rounded-md ${rojo ? 'bg-[var(--rojo-suave)] text-[var(--rojo)]' : 'bg-[var(--acento-suave)] text-[var(--acento)]'}`}>{icono}</span>
        <span className="min-w-0 flex-1 truncate">{etiqueta}</span>
        {href && (
          <Link href={href} className="inline-flex shrink-0 items-center gap-1 font-medium text-[var(--acento)] hover:underline">
            Ver lista <I.Flecha className="h-3 w-3" />
          </Link>
        )}
      </div>
      <div className="mt-2 flex items-end gap-4">
        <div className="min-w-0 shrink-0">
          <div className={`text-[28px] font-semibold leading-none tracking-tight tabular-nums ${rojo ? 'text-[var(--rojo)]' : 'text-[var(--marino)]'}`}>{valor}</div>
          {unidad && <div className="mt-1 text-xs text-[var(--suave)]">{unidad}</div>}
        </div>
        {grafico && <div className="min-w-0 flex-1">{grafico}</div>}
      </div>
      {detalle && <div className="mt-1.5 text-xs leading-snug text-[var(--suave)]">{detalle}</div>}
      {pie && <div className="mt-2">{pie}</div>}
    </div>
  );
}

/* Los gráficos de la tarjeta de resumen. Cada uno es una sola serie, sin ejes: la cifra grande ya
   dice el total y el gráfico sólo cómo se reparte. El detalle de cada marca va al pasar el cursor y
   en su nombre accesible, para que nada dependa sólo del color. */

/**
 * Un punto por proceso que vence en el período; rojo lleno los que vencen en 3 días o menos, el
 * mismo corte de urgencia de los procesos sin actualizar. Con muchos, una barra: los puntos dejan
 * de contarse a simple vista.
 */
function PuntosUrgencia({ dias }: { dias: number[] }) {
  const urgentes = dias.filter((d) => d <= 3).length;
  const leyenda = `${urgentes} en 3 días o menos`;
  if (dias.length === 0) return null;
  const marcas = [...dias].sort((a, b) => a - b);
  return (
    <figure aria-label={`${leyenda}, de ${dias.length}`} className="flex flex-col items-end gap-1.5">
      {marcas.length <= 26 ? (
        <div className="flex max-w-[150px] flex-wrap justify-end gap-[3px]" aria-hidden>
          {marcas.map((d, i) => (
            <span
              key={i}
              title={d <= 0 ? 'Vence hoy' : `Vence en ${d} ${d === 1 ? 'día' : 'días'}`}
              className={`h-2 w-2 rounded-full ${d <= 3 ? 'bg-[var(--rojo)]' : 'border-[1.5px] border-[var(--rojo)]/40 bg-white'}`}
            />
          ))}
        </div>
      ) : (
        <div className="flex h-2 w-[150px] overflow-hidden rounded-full bg-[var(--rojo-suave)]" aria-hidden>
          <span className="h-full rounded-full bg-[var(--rojo)]" style={{ width: `${(urgentes / dias.length) * 100}%` }} />
        </div>
      )}
      <figcaption className="text-[11px] leading-none text-[var(--suave)]">{leyenda}</figcaption>
    </figure>
  );
}

/** El monto de cada propuesta como parte del total: muestra si la suma es una grande o varias parejas. */
function BarraPartes({ partes, total }: { partes: { id: string; nombre: string; monto: number }[]; total: number }) {
  if (partes.length === 0 || total <= 0) return null;
  const mayor = partes[0]!;
  return (
    <figure aria-label={partes.map((x) => `${x.nombre}: ${compacto(x.monto)}`).join('; ')} className="flex flex-col items-end gap-1.5">
      <div className="flex h-2 w-full max-w-[150px] gap-0.5" aria-hidden>
        {partes.map((x, i) => (
          <span
            key={x.id}
            title={`${x.nombre} · ${compacto(x.monto)}`}
            className={`h-full rounded-full ${i === 0 ? 'bg-[var(--acento)]' : 'bg-[var(--acento)]/45'}`}
            style={{ width: `${(x.monto / total) * 100}%`, minWidth: 4 }}
          />
        ))}
      </div>
      <figcaption className="text-[11px] leading-none text-[var(--suave)]">
        La mayor, <b className="font-semibold text-[var(--marino)]">{compacto(mayor.monto)}</b>
      </figcaption>
    </figure>
  );
}

const INICIAL = ['do', 'lu', 'ma', 'mi', 'ju', 'vi', 'sá'];

/** Lo detectado cada uno de los siete días; hoy en el color de acento y los demás más suaves. */
function BarrasDias({ porDia, hoy }: { porDia: { dia: string; n: number }[]; hoy: string }) {
  const max = Math.max(1, ...porDia.map((d) => d.n));
  return (
    <figure aria-label={porDia.map((d) => `${d.dia === hoy ? 'hoy' : ddmm(d.dia)}: ${d.n}`).join('; ')} className="flex justify-end">
      <div className="flex items-end gap-1" aria-hidden>
        {porDia.map((d) => {
          const esHoy = d.dia === hoy;
          return (
            <div key={d.dia} className="flex w-[15px] flex-col items-center gap-1" title={`${esHoy ? 'Hoy' : ddmm(d.dia)}: ${plural(d.n, 'nueva', 'nuevas')}`}>
              <div className="flex h-8 w-full items-end">
                {d.n > 0 ? (
                  <span className={`w-full rounded-t-[3px] ${esHoy ? 'bg-[var(--acento)]' : 'bg-[var(--acento)]/35'}`} style={{ height: `${Math.max(12, (d.n / max) * 100)}%` }} />
                ) : (
                  <span className="h-[2px] w-full rounded-full bg-[var(--borde)]" />
                )}
              </div>
              <span className={`text-[9px] leading-none ${esHoy ? 'font-semibold text-[var(--marino)]' : 'text-[var(--suave)]'}`}>{INICIAL[new Date(`${d.dia}T12:00:00Z`).getUTCDay()]}</span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

function FilaTabla({ f, hoy, primera }: { f: FilaProceso; hoy: string; primera: boolean }) {
  const cerca = f.dias <= 3;
  return (
    <tr id={primera ? `dia-${f.fecha}` : undefined} data-proceso={f.clave} className="scroll-mt-24 align-top hover:bg-[var(--fondo)]/50">
      <td className="py-3 pr-3 pl-5">
        <Link href={f.href} className="line-clamp-2 text-[13px] font-medium leading-snug text-[var(--texto)] hover:underline" title={f.titulo}>
          {f.titulo}
        </Link>
        <div className="mt-0.5 truncate text-[11px] text-[var(--suave)]" title={[f.nomenclatura, f.entidad].filter(Boolean).join(' · ')}>
          {f.nomenclatura ?? 'Sin nomenclatura'}
          {f.entidad && <> · {f.entidad}</>}
        </div>
      </td>
      <td className="py-3 pr-3 text-right text-[13px] font-medium whitespace-nowrap tabular-nums text-[var(--texto)]">{compacto(f.monto, f.moneda)}</td>
      <td className="py-3 pr-3">
        <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${TONO_ESTADO[f.estado]}`}>{NOMBRE_ESTADO[f.estado]}</span>
        {f.elevadaEl !== null && <div className="mt-1 text-[11px] whitespace-nowrap text-[var(--ambar)]">Elevada{f.elevadaEl ? ` el ${ddmm(f.elevadaEl)}` : ''}</div>}
      </td>
      <td className="py-3 pr-3 whitespace-nowrap">
        <div className={`text-[13px] font-medium tabular-nums ${cerca ? 'text-[var(--rojo)]' : 'text-[var(--texto)]'}`}>
          {ddmm(f.fecha)}
          {f.hora && <span className="ml-1 font-normal text-[var(--suave)]">{f.hora.slice(0, 5)}</span>}
        </div>
        <div className="text-[11px] text-[var(--suave)]">{relativo(f.fecha, hoy)}</div>
        {!f.confirmada && (
          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--ambar)]" title="La fecha viene del Excel: se confirma al revisar la ficha del SEACE">
            <I.Alerta className="h-3 w-3" />
            del Excel
          </div>
        )}
      </td>
      <td className="py-3 pr-5">
        {f.nomenclatura ? (
          <a
            href={enlaceSeace(f.nomenclatura)}
            target="_blank"
            rel="noopener noreferrer"
            title="Abrir la ficha en el SEACE: la extensión lee el cronograma y la deja revisada"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--borde)] px-2.5 py-1 text-xs font-medium text-[var(--marino)] transition hover:border-[var(--acento)] hover:text-[var(--acento)]"
          >
            Revisión
            <I.Externo className="h-3 w-3" />
          </a>
        ) : (
          <span className="text-[11px] text-[var(--suave)]">Sin nomenclatura</span>
        )}
        <div className="mt-1 text-[11px] whitespace-nowrap text-[var(--suave)]">{f.revisadaEn ? `Última: ${fechaHora(f.revisadaEn)}` : 'Nunca revisada'}</div>
      </td>
    </tr>
  );
}

const ICONO_NOTIFICACION = (t: Notificacion['tipo']) =>
  t === 'FECHAS' ? <I.Calendario className="h-3.5 w-3.5" /> : t === 'INTEGRACION' ? <I.Documento className="h-3.5 w-3.5" /> : t === 'BUENA_PRO' || t === 'CONSENTIMIENTO' ? <I.Visto className="h-3.5 w-3.5" /> : t === 'ELEVACION' || t === 'PRONUNCIAMIENTO' ? <I.Pausa className="h-3.5 w-3.5" /> : <I.Alerta className="h-3.5 w-3.5" />;
const TONO_NOTIFICACION = (t: Notificacion['tipo']) =>
  t === 'FECHAS' || t === 'SUSPENSION' || t === 'NULIDAD' || t === 'CANCELACION' || t === 'DESIERTO' || t === 'RETROTRAER' || t === 'OTRA'
    ? 'bg-[var(--rojo-suave)] text-[var(--rojo)]'
    : t === 'ELEVACION' || t === 'PRONUNCIAMIENTO'
      ? 'bg-[var(--ambar-suave)] text-[var(--ambar)]'
      : t === 'BUENA_PRO' || t === 'CONSENTIMIENTO'
        ? 'bg-[var(--verde-suave)] text-[var(--verde)]'
        : 'bg-[var(--acento-suave)] text-[var(--acento)]';

function ItemNotificacion({ n, hoy }: { n: Notificacion; hoy: string }) {
  return (
    <li className="flex gap-3 px-5 py-3">
      <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${TONO_NOTIFICACION(n.tipo)}`}>{ICONO_NOTIFICACION(n.tipo)}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="text-[13px] font-semibold text-[var(--marino)]">{NOMBRE_NOTIFICACION[n.tipo]}</span>
          <span className="ml-auto shrink-0 text-[10px] text-[var(--suave)]" title={`Se supo el ${fechaHora(n.cuando)}`}>{relativo(diaDe(n.cuando), hoy)}</span>
        </div>
        <p className="mt-0.5 text-xs leading-snug text-[var(--texto)]">{n.detalle}</p>
        <p className="mt-1 line-clamp-2 text-xs leading-snug text-[var(--suave)]" title={n.titulo}>{n.titulo}</p>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="min-w-0 truncate text-[11px] text-[var(--suave)]">{n.nomenclatura ?? 'Sin nomenclatura'}</span>
          <Link href={n.href} className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--fondo)] px-2.5 py-1 text-[11px] font-medium text-[var(--marino)] transition hover:bg-[var(--acento-suave)] hover:text-[var(--acento)]">
            Ver proceso
            <I.Flecha className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </li>
  );
}

/* ---------------------------------------------------------------------------------- página */

export default async function CentroDeControl({ searchParams }: { searchParams: Promise<{ rango?: string }> }) {
  const sesion = await requerirSesion();
  if (!sesion) redirect('/login');
  const sp = await searchParams;
  const base = db();
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const rango = rangoDe(sp.rango);

  const p = presentaciones(base, hoy, rango);
  const prep = enPreparacion(base, hoy);
  const det = detectadas(base, hoy);
  const avisos = notificaciones(base, sesion.user.id, hoy);
  const ultima = ultimaBusqueda(base);
  // Los que hay que abrir hoy en el SEACE para saber si la fecha sigue en pie (Willy, 7/12).
  const cola = colaDeFichas(base, hoy);
  const sinActualizar = cola.hoy.length;

  const hoyMismo = p.filas.filter((f) => f.dias <= 0).length;
  const nombreRango = RANGOS.find((r) => r.dias === rango)!.nombre;
  const [, m, d] = hoy.split('-').map(Number) as [number, number, number];
  const busquedaFallo = !!ultima && (!!ultima.seace.error || !!ultima.oxi.error || !!ultima.oxi.omitida);
  // Si fallaron todas las páginas de gob.pe, falló; si fallaron algunas, se dice cuántas sin tapar lo que sí se leyó.
  const oxi = !ultima
    ? ''
    : ultima.oxi.omitida
      ? 'no se buscó'
      : ultima.oxi.error && (!ultima.oxi.fuentes || ultima.oxi.fallidas === ultima.oxi.fuentes)
        ? 'falló'
        : `${ultima.oxi.nuevas} nuevas${ultima.oxi.fallidas ? ` (${ultima.oxi.fallidas} de ${ultima.oxi.fuentes} páginas fallaron)` : ''}`;
  const vistos = new Set<string>();

  return (
    <div className="space-y-6">
      <AlVolver />

      <header className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--suave)]">{DIAS[new Date(`${hoy}T00:00:00Z`).getUTCDay()]} {d} de {MESES[m - 1]}</p>
          <h1 className="text-[28px] font-semibold leading-tight text-[var(--marino)]">Centro de control</h1>
        </div>
        <div className="ml-auto flex items-center gap-2 text-xs text-[var(--suave)]" title={ultima ? `SEACE: ${ultima.seace.error ?? `${ultima.seace.nuevas} nuevas`}. Obras por Impuestos: ${ultima.oxi.omitida ?? ultima.oxi.error ?? `${ultima.oxi.nuevas} nuevas`}` : undefined}>
          <span className={`h-2 w-2 rounded-full ${!ultima ? 'bg-[var(--gris)]' : busquedaFallo ? 'bg-[var(--ambar)]' : 'bg-[var(--verde)]'}`} aria-hidden />
          {!ultima
            ? 'Todavía no se corrió ninguna búsqueda'
            : `Búsqueda del ${fechaHora(ultima.en)} · SEACE ${ultima.seace.error ? 'falló' : `${ultima.seace.nuevas} nuevas`} · Obras por Impuestos ${oxi}`}
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel
          id="presentaciones"
          titulo="Presentaciones por fecha"
          icono={<I.Actividad className="h-4 w-4" />}
          detalle={`Del ${ddmm(p.desde)} al ${ddmm(p.hasta)}. El filtro manda también sobre la cifra de arriba y la tabla de procesos.`}
          accion={
            <nav aria-label="Período" className="flex gap-1 rounded-xl bg-[var(--fondo)] p-1 text-xs">
              {RANGOS.map((r) => (
                <Link
                  key={r.dias}
                  href={r.dias === 14 ? '/' : `/?rango=${r.dias}`}
                  scroll={false}
                  aria-current={r.dias === rango ? 'true' : undefined}
                  className={`rounded-lg px-3 py-1.5 font-medium transition ${r.dias === rango ? 'bg-white text-[var(--marino)] shadow-sm' : 'text-[var(--suave)] hover:text-[var(--marino)]'}`}
                >
                  {r.nombre}
                </Link>
              ))}
            </nav>
          }
        >
          {/* Lo que vence, arriba del gráfico y no en la tarjeta de la derecha (Willy, 7/12): sigue al
              mismo filtro que el gráfico, y los procesos sin actualizar van con ella porque una fecha
              de presentación vale lo que la última lectura de su ficha. Sin desglose por estado:
              repetía la cifra de «En preparación» (Willy, 6/12). */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-[var(--borde)] px-5 py-3">
            <div className="flex items-center gap-3">
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${p.filas.length ? 'bg-[var(--rojo-suave)] text-[var(--rojo)]' : 'bg-[var(--acento-suave)] text-[var(--acento)]'}`}>
                <I.Calendario className="h-4 w-4" />
              </span>
              <span className={`text-[28px] font-semibold leading-none tracking-tight tabular-nums ${p.filas.length ? 'text-[var(--rojo)]' : 'text-[var(--marino)]'}`}>{p.filas.length}</span>
              <span className="text-xs leading-tight text-[var(--suave)]">
                {p.filas.length === 1 ? 'proceso próximo a vencer' : 'procesos próximos a vencer'}
                <br />
                en {nombreRango === '1 mes' ? 'el próximo mes' : `los próximos ${nombreRango}`}
                {hoyMismo > 0 && <b className="font-medium text-[var(--rojo)]"> · {plural(hoyMismo, 'vence hoy', 'vencen hoy')}</b>}
              </span>
            </div>
            <PuntosUrgencia dias={p.filas.map((f) => f.dias)} />
            <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-[var(--fondo)] px-3 py-2">
              <span className="text-xs text-[var(--suave)]">
                <b className="text-sm font-semibold tabular-nums text-[var(--marino)]">{sinActualizar}</b> {sinActualizar === 1 ? 'proceso sin actualizar' : 'procesos sin actualizar'}
              </span>
              {/* Cuánto de lo abierto del SEACE tiene la ficha leída a tiempo: la parte llena es lo que está al día. */}
              <span
                className="h-1.5 w-12 overflow-hidden rounded-full bg-[var(--verde-suave)]"
                role="img"
                aria-label={`${cola.alDia} al día de ${cola.alDia + sinActualizar}`}
                title={`${cola.alDia} al día de ${cola.alDia + sinActualizar}`}
              >
                <span className="block h-full rounded-full bg-[var(--verde)]" style={{ width: `${cola.alDia + sinActualizar ? (cola.alDia / (cola.alDia + sinActualizar)) * 100 : 0}%` }} />
              </span>
              <span className="text-[11px] tabular-nums text-[var(--suave)]">{cola.alDia} al día</span>
              <Link href="/convocatorias/sin-actualizar" className="inline-flex items-center gap-1 text-xs font-medium text-[var(--acento)] hover:underline">
                Ver lista <I.Flecha className="h-3 w-3" />
              </Link>
            </div>
          </div>
          <div className="flex flex-1 flex-col justify-center border-t border-[var(--borde)] px-5 pt-3 pb-3">
            <GraficoPresentaciones filas={p.filas} desde={p.desde} dias={p.rango} feriados={cfg.feriadosSet} altoBarras={ALTO_GRAFICO} />
          </div>
        </Panel>
        {/* A la derecha, lo que no depende del filtro: lo que se prepara y lo que entra. */}
        <section aria-label="Resumen" className="flex min-w-0 flex-col gap-1.5 rounded-2xl border border-[var(--borde)] bg-white p-1.5 shadow-[0_1px_2px_rgba(0,31,61,0.04)]">
          <Dato
            etiqueta="En preparación"
            icono={<I.Lista className="h-3.5 w-3.5" />}
            valor={String(prep.n)}
            unidad={`${prep.n === 1 ? 'propuesta' : 'propuestas'} · ${compacto(prep.monto)}`}
            href="/convocatorias?v=todas&e=preparacion"
            grafico={<BarraPartes partes={prep.partes} total={prep.monto} />}
            detalle={
              <>
                {prep.sinMonto > 0 && <b className="block font-medium text-[var(--ambar)]">{plural(prep.sinMonto, 'no tiene monto', 'no tienen monto')}: el total es un piso.</b>}
                {prep.otraMoneda > 0 && <span className="block">{prep.otraMoneda} en otra moneda, fuera de la suma.</span>}
                {prep.fechaPasada.porPasar > 0 && <span className="block">{plural(prep.fechaPasada.porPasar, 'ya se presentó: pasa', 'ya se presentaron: pasan')} a Presentadas en el próximo cuarto de hora.</span>}
                {prep.fechaPasada.elevadas > 0 && (
                  <span className="flex items-center gap-1.5 text-[var(--ambar)]">
                    <I.Pausa className="h-3 w-3 shrink-0" />
                    {prep.fechaPasada.elevadas === 1 ? '1 con la presentación pasada, elevada al OECE' : `${prep.fechaPasada.elevadas} con la presentación pasada, elevadas al OECE`}
                  </span>
                )}
              </>
            }
          />
          {/* Al frente, los últimos 7 días: un día suelto sale en cero a menudo (el barrido es diario y el
              fin de semana publica poco) y no dice cuánto está entrando (Willy, 7/12). */}
          <Dato
            etiqueta="Detectadas en los últimos 7 días"
            icono={<I.Radar className="h-3.5 w-3.5" />}
            valor={String(det.semana)}
            unidad={det.semana === 1 ? 'nueva en la cartera' : 'nuevas en la cartera'}
            href="/convocatorias/detectadas"
            grafico={<BarrasDias porDia={det.porDia} hoy={hoy} />}
          />
        </section>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel
          id="procesos"
          titulo="Procesos"
          icono={<I.Lista className="h-4 w-4" />}
          detalle={`${plural(p.filas.length, 'presentación', 'presentaciones')} en ${nombreRango}. «Revisión» abre la ficha del SEACE y la extensión la lee.`}
        >
          {p.filas.length === 0 ? (
            <p className="border-t border-[var(--borde)] px-5 py-6 text-sm text-[var(--suave)]">Ninguna presentación conocida en {nombreRango}.</p>
          ) : (
            <TablaProcesos
              cabecera={
                <thead>
                  <tr className="border-b border-[var(--borde)] text-[11px] font-medium uppercase tracking-wide text-[var(--suave)]">
                    <th className="py-2 pr-3 pl-5 font-medium">Proceso</th>
                    <th className="py-2 pr-3 text-right font-medium">Monto</th>
                    <th className="py-2 pr-3 font-medium">Estado</th>
                    <th className="py-2 pr-3 font-medium">Presentación</th>
                    <th className="py-2 pr-5 font-medium">Revisión</th>
                  </tr>
                </thead>
              }
              filas={p.filas.map((f) => {
                const primera = !vistos.has(f.fecha);
                vistos.add(f.fecha);
                return { clave: f.clave, fecha: f.fecha, monto: f.monto, nodo: <FilaTabla f={f} hoy={hoy} primera={primera} /> };
              })}
            />
          )}
          {(p.sinFecha.seace > 0 || p.sinFecha.otras > 0) && (
            <footer className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--borde)] px-5 py-3 text-[11px] text-[var(--suave)]">
              <span className="font-medium">Procesos sin fecha de presentación, fuera del gráfico y de la tabla:</span>
              {p.sinFecha.seace > 0 && (
                <Link href="/convocatorias/sin-actualizar" className="text-[var(--acento)] hover:underline">
                  {p.sinFecha.seace} del SEACE: la fecha se sabe al leer la ficha
                </Link>
              )}
              {p.sinFecha.otras > 0 && <span>{plural(p.sinFecha.otras, 'manual o de Obras por Impuestos', 'manuales o de Obras por Impuestos')}</span>}
            </footer>
          )}
        </Panel>

        <Panel
          id="notificaciones"
          titulo="Notificaciones"
          icono={<I.Alerta className="h-4 w-4" />}
          detalle={`Elevaciones, bases, buena pro y fechas movidas · últimos ${DIAS_NOTIFICACIONES} días`}
        >
          {avisos.filas.length === 0 ? (
            <p className="border-t border-[var(--borde)] px-5 py-6 text-sm text-[var(--suave)]">Nada nuevo del SEACE en los últimos {DIAS_NOTIFICACIONES} días.</p>
          ) : (
            <ol className="max-h-[1400px] divide-y divide-[var(--borde)] overflow-y-auto border-t border-[var(--borde)]">
              {avisos.filas.map((n) => <ItemNotificacion key={n.clave} n={n} hoy={hoy} />)}
            </ol>
          )}
        </Panel>
      </div>
    </div>
  );
}
