import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { requerirSesion } from '@/auth';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { diaDe, fechaHora, relativo } from '@/core/formato/fecha';
import { desdeCuando, tieneMarca } from '@/core/centro/novedades';
import { hayQueHacer, queCambio, resumen, vencePronto, type ClavePendiente, type FilaPendiente, type Pendiente, type Vence } from '@/core/centro/inicio';
import { ultimaBusqueda } from '@/core/postulaciones/engine/diaria';
import { enlaceSeace } from '@/components/cartera/ui';
import { FormAccion, MensajeAccion } from '@/components/FormAccion';
import { BotonEnvio } from '@/components/BotonEnvio';
import { AlVolver } from '@/components/centro/AlVolver';
import { FranjaVencimientos } from '@/components/centro/FranjaVencimientos';
import * as I from '@/components/centro/Iconos';
import { marcarNovedadesVistas } from './acciones-centro';

export const dynamic = 'force-dynamic';

/**
 * Centro de control: qué vence pronto, qué hay que hacer y qué cambió.
 * Las reglas de cada lista están en `core/centro/inicio.ts`; acá sólo se dibujan.
 *
 * Tablero en tres alturas: cinco cifras arriba que se leen de un vistazo y llevan a su detalle;
 * después, lado a lado, los vencimientos (gráfico de 15 días y agenda por día) y lo que cambió;
 * al final, lo pendiente en tarjetas, una por verbo.
 */

const NOMBRE_TIPO: Record<Vence['tipo'], string> = { PRESENTACION: 'Presentación', BUENA_PRO: 'Buena pro', INTEGRACION: 'Bases integradas', CONSULTAS: 'Fin de consultas' };
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`;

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
/** En una fila, cero también es «sin monto»: así lo guardan los datos abiertos cuando no lo publican. */
const montoFila = (v: number | null, moneda?: string | null) => compacto(v && v > 0 ? v : null, moneda);

/* ---------------------------------------------------------------------------------- piezas */

function Panel({ id, titulo, icono, detalle, accion, children, className = '' }: { id?: string; titulo: string; icono: React.ReactNode; detalle?: string; accion?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={`scroll-mt-20 flex min-w-0 flex-col rounded-2xl border border-[var(--borde)] bg-white shadow-[0_1px_2px_rgba(0,31,61,0.04)] ${className}`}>
      <header className="flex items-center gap-3 px-5 pt-4 pb-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--fondo)] text-[var(--marino)]">{icono}</span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-tight text-[var(--marino)]">{titulo}</h2>
          {detalle && <p className="truncate text-xs text-[var(--suave)]">{detalle}</p>}
        </div>
        {accion && <div className="ml-auto shrink-0">{accion}</div>}
      </header>
      {children}
    </section>
  );
}

function Cifra({ href, etiqueta, valor, detalle, icono, alerta }: { href: string; etiqueta: string; valor: string; detalle: React.ReactNode; icono: React.ReactNode; alerta?: string | null }) {
  return (
    <Link href={href} className="group flex min-w-0 flex-col rounded-2xl border border-[var(--borde)] bg-white p-4 shadow-[0_1px_2px_rgba(0,31,61,0.04)] transition hover:-translate-y-0.5 hover:border-[var(--acento)]/40 hover:shadow-[var(--sombra)]">
      <div className="flex items-center gap-2 text-xs font-medium text-[var(--suave)]">
        <span className="text-[var(--suave)]">{icono}</span>
        {etiqueta}
        <I.Flecha className="ml-auto h-3.5 w-3.5 opacity-0 transition group-hover:opacity-100" />
      </div>
      <div className="mt-2 font-sans text-[30px] font-semibold leading-none tracking-tight text-[var(--marino)]">{valor}</div>
      <div className="mt-2 text-xs text-[var(--suave)]">{detalle}</div>
      {alerta && (
        <div className="mt-2.5 inline-flex w-fit items-center gap-1 rounded-full bg-[var(--rojo-suave)] px-2 py-0.5 text-[11px] font-medium text-[var(--rojo)]">
          <I.Alerta className="h-3 w-3" />
          {alerta}
        </div>
      )}
    </Link>
  );
}

function Pastilla({ tono, children }: { tono: 'azul' | 'verde' | 'gris' | 'ambar' | 'rojo'; children: React.ReactNode }) {
  const c = {
    azul: 'bg-[var(--acento-suave)] text-[var(--acento)]',
    verde: 'bg-[var(--verde-suave)] text-[var(--verde)]',
    gris: 'bg-[var(--fondo)] text-[var(--suave)]',
    ambar: 'bg-[var(--ambar-suave)] text-[var(--ambar)]',
    rojo: 'bg-[var(--rojo-suave)] text-[var(--rojo)]',
  }[tono];
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${c}`}>{children}</span>;
}

function DiaAgenda({ d, filas, hoy }: { d: string; filas: Vence[]; hoy: string }) {
  const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
  const dist = relativo(d, hoy);
  return (
    <div id={`dia-${d}`} className="scroll-mt-20 grid grid-cols-[52px_minmax(0,1fr)] gap-2 px-4 py-2.5 sm:grid-cols-[72px_minmax(0,1fr)] sm:gap-3 sm:px-5">
      <div className="pt-0.5">
        <span className={`text-lg font-semibold leading-none ${filas[0]!.dias <= 3 ? 'text-[var(--rojo)]' : 'text-[var(--marino)]'}`}>{Number(d.slice(8, 10))}</span>
        <span className="ml-1 text-[11px] text-[var(--suave)]">{DIAS[dow]!.slice(0, 3)}</span>
        <div className={`text-[11px] leading-tight ${dist === 'hoy' || dist === 'mañana' ? 'font-semibold text-[var(--texto)]' : 'text-[var(--suave)]'}`}>{dist}</div>
      </div>
      <ul className="min-w-0">
        {filas.map((f) => (
          <li key={f.clave}>
            <Link
              href={f.href}
              title={[f.titulo, f.entidad, f.nomenclatura, f.confirmada ? null : 'Fecha del Excel: por confirmar en el SEACE'].filter(Boolean).join('\n')}
              className="group/fila -mx-2 grid grid-cols-[10px_minmax(0,1fr)_64px] items-center gap-2 rounded-lg px-2 py-1 hover:bg-[var(--fondo)] sm:grid-cols-[10px_124px_minmax(0,1fr)_72px_88px]"
            >
              <span className="h-2 w-2 rounded-full" style={{ background: f.nuestra ? '#1D5FA8' : '#8E9BAD' }} aria-hidden />
              <span className="hidden items-center gap-1 whitespace-nowrap text-xs font-medium text-[var(--marino)] sm:flex">
                {NOMBRE_TIPO[f.tipo]}
                {!f.confirmada && (
                  <span className="text-[var(--ambar)]">
                    <I.Alerta className="h-3 w-3" />
                    <span className="sr-only">por confirmar</span>
                  </span>
                )}
              </span>
              <span className="truncate text-[13px] text-[var(--texto)] group-hover/fila:underline">
                <b className="block text-[11px] font-medium text-[var(--marino)] sm:hidden">
                  {NOMBRE_TIPO[f.tipo]}
                  {f.nuestra ? ' · postulamos' : ''}
                  {f.confirmada ? '' : <span className="font-normal text-[var(--ambar)]"> · por confirmar</span>}
                </b>
                {f.titulo}
                <span className="ml-2 text-[11px] text-[var(--suave)]">{f.entidad}</span>
              </span>
              <span className="text-right text-[13px] font-medium tabular-nums text-[var(--texto)]">{montoFila(f.monto, f.moneda)}</span>
              <span className="hidden justify-self-end sm:block">
                {f.nuestra ? <Pastilla tono="azul">Postulamos</Pastilla> : f.origen === 'RADAR' ? <Pastilla tono="gris">Del radar</Pastilla> : <Pastilla tono="gris">Sin decidir</Pastilla>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Esta semana a la vista; la siguiente, plegada con su cuenta: el gráfico de arriba ya la muestra. */
function Agenda({ filas, hoy }: { filas: Vence[]; hoy: string }) {
  const dias = [...new Set(filas.map((f) => f.fecha))];
  const cerca = dias.filter((d) => filas.find((f) => f.fecha === d)!.dias <= 7);
  const lejos = dias.filter((d) => !cerca.includes(d));
  const nLejos = filas.filter((f) => f.dias > 7).length;
  return (
    <div>
      <div className="divide-y divide-[var(--borde)]">
        {cerca.map((d) => <DiaAgenda key={d} d={d} filas={filas.filter((f) => f.fecha === d)} hoy={hoy} />)}
      </div>
      {lejos.length > 0 && (
        <details className="group/semana border-t border-[var(--borde)]" open={cerca.length === 0}>
          <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-2.5 text-xs font-medium text-[var(--acento)] hover:bg-[var(--fondo)]/60 [&::-webkit-details-marker]:hidden">
            <I.Flecha className="h-3 w-3 transition group-open/semana:rotate-90" />
            La semana siguiente: {plural(nLejos, 'fecha', 'fechas')} en {plural(lejos.length, 'día', 'días')}
          </summary>
          <div className="divide-y divide-[var(--borde)] border-t border-[var(--borde)]">
            {lejos.map((d) => <DiaAgenda key={d} d={d} filas={filas.filter((f) => f.fecha === d)} hoy={hoy} />)}
          </div>
        </details>
      )}
    </div>
  );
}

const ICONO_GRUPO: Record<ClavePendiente, React.ReactNode> = {
  CONFIRMAR: <I.Visto className="h-4 w-4" />,
  ANOTAR: <I.Documento className="h-4 w-4" />,
  VERIFICAR: <I.Reloj className="h-4 w-4" />,
  PREPARACION: <I.Lista className="h-4 w-4" />,
  DECIDIR: <I.Moneda className="h-4 w-4" />,
  FICHAS: <I.Radar className="h-4 w-4" />,
};
const TONO_GRUPO: Record<Pendiente['tono'], { insignia: string }> = {
  ROJO: { insignia: 'bg-[var(--rojo-suave)] text-[var(--rojo)]' },
  AMBAR: { insignia: 'bg-[var(--ambar-suave)] text-[var(--ambar)]' },
  AZUL: { insignia: 'bg-[var(--acento-suave)] text-[var(--acento)]' },
  NEUTRO: { insignia: 'bg-[var(--fondo)] text-[var(--marino)]' },
};

function FilaTarea({ f }: { f: FilaPendiente }) {
  return (
    <li className="flex items-center gap-3 py-1.5">
      <div className="min-w-0 flex-1">
        <Link href={f.href} className="block truncate text-[13px] text-[var(--texto)] hover:underline" title={f.titulo}>{f.titulo}</Link>
        <div className="truncate text-[11px] text-[var(--suave)]">
          {f.fecha ? ddmm(f.fecha) : 'Sin fecha'}
          {f.detalle ? ` · ${f.detalle}` : ''}
        </div>
      </div>
      <span className="shrink-0 text-xs tabular-nums text-[var(--suave)]">{montoFila(f.monto, f.moneda)}</span>
      {f.seace && f.nomenclatura && (
        <a href={enlaceSeace(f.nomenclatura)} target="_blank" rel="noopener noreferrer" title="Abrir en el SEACE" className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-[var(--acento)] hover:bg-[var(--acento-suave)]">
          <I.Externo className="h-3.5 w-3.5" />
        </a>
      )}
    </li>
  );
}

function TarjetaPendiente({ g }: { g: Pendiente }) {
  const t = TONO_GRUPO[g.tono];
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-[var(--borde)] bg-white p-4 shadow-[0_1px_2px_rgba(0,31,61,0.04)]">
      <div className="flex items-start gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${t.insignia}`}>{ICONO_GRUPO[g.clave]}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold leading-tight text-[var(--marino)]">{g.verbo}</h3>
          <p className="text-xs text-[var(--suave)]">{g.nombre}</p>
        </div>
        <span className="text-[26px] font-semibold leading-none text-[var(--marino)]">{g.total}</span>
      </div>
      {g.nota && <p className="mt-2 text-[11px] leading-snug text-[var(--suave)]">{g.nota}</p>}
      <ul className="mt-2 flex-1 divide-y divide-[var(--borde)]">
        {g.filas.slice(0, 3).map((f) => <FilaTarea key={f.clave} f={f} />)}
      </ul>
      {g.total > 3 && (
        <Link href={g.href} className="mt-2 inline-flex items-center gap-1 self-start text-xs font-medium text-[var(--acento)] hover:underline">
          Ver las {g.total}
          <I.Flecha className="h-3 w-3" />
        </Link>
      )}
    </article>
  );
}

/* ---------------------------------------------------------------------------------- página */

export default async function CentroDeControl() {
  const sesion = await requerirSesion();
  if (!sesion) redirect('/login');
  const base = db();
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const usuario = sesion.user.id;

  const vence = vencePronto(base, hoy, cfg.feriadosSet);
  const hacer = hayQueHacer(base, hoy, cfg.feriadosSet);
  const desde = desdeCuando(base, usuario);
  // Quien nunca marcó no «miró» todavía: se le muestra la última semana y se le dice.
  const marco = tieneMarca(base, usuario);
  const cambio = queCambio(base, usuario, desde);
  const r = resumen(base, hoy);
  const ultima = ultimaBusqueda(base);

  const semana = vence.filas.filter((f) => f.dias <= 7);
  const hoyMismo = vence.filas.filter((f) => f.dias <= 0).length;
  const proximaNuestra = vence.filas.find((f) => f.nuestra && f.tipo === 'PRESENTACION');
  const deCartera = hacer.grupos.filter((g) => g.clave !== 'FICHAS');
  const pendientes = deCartera.reduce((s, g) => s + g.total, 0);
  const urgentes = hacer.grupos.filter((g) => g.tono === 'ROJO').reduce((s, g) => s + g.total, 0);
  const fichas = hacer.grupos.find((g) => g.clave === 'FICHAS');
  const conFechas = cambio.conFechas;
  const hayCambios = cambio.convocatorias.length > 0 || cambio.radarNuevas.total > 0 || cambio.radarCerradas > 0 || cambio.desdeExcel > 0;
  const [, m, d] = hoy.split('-').map(Number) as [number, number, number];
  const busquedaFallo = !!ultima && (!!ultima.seace.error || !!ultima.oxi.error || !!ultima.oxi.omitida);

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
            : `Búsqueda del ${fechaHora(ultima.en)} · SEACE ${ultima.seace.error ? 'falló' : `${ultima.seace.nuevas} nuevas`} · Obras por Impuestos ${ultima.oxi.omitida ? 'no se buscó' : ultima.oxi.error ? 'falló' : `${ultima.oxi.nuevas} nuevas`}`}
        </div>
      </header>

      {/* Cinco cifras: cada una lleva a su detalle. */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Cifra
          href="#vence"
          etiqueta="Vencen en 7 días"
          icono={<I.Calendario className="h-4 w-4" />}
          valor={String(semana.length)}
          detalle={proximaNuestra ? <>Próxima nuestra: <b className="font-medium text-[var(--texto)]">{NOMBRE_TIPO[proximaNuestra.tipo].toLowerCase()} {relativo(proximaNuestra.fecha, hoy)}</b></> : 'Ninguna presentación nuestra en 14 días'}
          alerta={hoyMismo > 0 ? `${hoyMismo} vence${hoyMismo === 1 ? '' : 'n'} hoy` : null}
        />
        <Cifra
          href="#pendientes"
          etiqueta="Pendientes de cartera"
          icono={<I.Lista className="h-4 w-4" />}
          valor={String(pendientes)}
          detalle={fichas ? `y ${fichas.total} fichas del radar por leer` : 'en la cartera'}
          alerta={urgentes > 0 ? `${urgentes} sin confirmar si se presentó` : null}
        />
        <Cifra
          href="/convocatorias"
          etiqueta="En juego"
          icono={<I.Moneda className="h-4 w-4" />}
          valor={compacto(r.enJuego.monto)}
          detalle={
            <>
              {plural(r.enJuego.n + r.enJuegoOtraMoneda, 'propuesta', 'propuestas')} en preparación o esperando la buena pro
              {r.enJuegoSinMonto > 0 && <>. <b className="font-medium text-[var(--ambar)]">{r.enJuegoSinMonto} sin monto: el total es un piso</b></>}
              {r.enJuegoOtraMoneda > 0 && <>. {r.enJuegoOtraMoneda} en otra moneda, fuera del total</>}
            </>
          }
        />
        <Cifra
          href="/oportunidades"
          etiqueta="Radar principal"
          icono={<I.Radar className="h-4 w-4" />}
          valor={String(r.radar.total)}
          detalle={`${r.radar.consultoria} de consultoría · ${vence.radarSinFecha} sin fecha de presentación`}
        />
        <Cifra
          href="#cambios"
          etiqueta={marco ? 'Cambios en la cartera desde que miró' : 'Cambios en la cartera, última semana'}
          icono={<I.Actividad className="h-4 w-4" />}
          valor={String(cambio.convocatorias.length + cambio.masConvocatorias)}
          detalle={[
            conFechas > 0 ? `${conFechas} con fechas movidas` : 'Ninguna fecha movida',
            cambio.radarNuevas.total > 0 ? `${cambio.radarNuevas.total} nuevas en el radar` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel
          id="vence"
          titulo="Vence pronto"
          icono={<I.Calendario className="h-4 w-4" />}
          detalle={`${plural(vence.filas.length, 'fecha', 'fechas')} en los próximos 14 días · ${vence.filas.filter((f) => !f.confirmada).length} del Excel, por confirmar en el SEACE (⚠)`}
        >
          <div className="border-y border-[var(--borde)] bg-[var(--fondo)]/30 px-5 pt-4 pb-3">
            <FranjaVencimientos filas={vence.filas} hoy={hoy} feriados={cfg.feriadosSet} />
          </div>
          {vence.filas.length === 0 ? <p className="px-5 py-6 text-sm text-[var(--suave)]">Ninguna fecha conocida en los próximos 14 días.</p> : <Agenda filas={vence.filas} hoy={hoy} />}
          <footer className="mt-auto flex flex-wrap gap-2 border-t border-[var(--borde)] px-5 py-3">
            <span className="mr-1 self-center text-[11px] font-medium text-[var(--suave)]">Sin fecha, no pueden estar arriba:</span>
            {vence.sinPresentacion > 0 && <Pastilla tono="ambar">{plural(vence.sinPresentacion, 'activa sin presentación', 'activas sin presentación')}</Pastilla>}
            {vence.sinBuenaPro > 0 && <Pastilla tono="ambar">{plural(vence.sinBuenaPro, 'presentada sin buena pro', 'presentadas sin buena pro')}</Pastilla>}
            {vence.radarSinFecha > 0 && (
              <Link href="/oportunidades/fichas">
                <Pastilla tono="gris">{vence.radarSinFecha} del radar: se sabe al leer la ficha →</Pastilla>
              </Link>
            )}
            {vence.oxiSinFecha > 0 && <Pastilla tono="gris">{vence.oxiSinFecha} de Obras por Impuestos</Pastilla>}
          </footer>
        </Panel>

        <Panel
          id="cambios"
          titulo={marco ? 'Cambió desde que usted miró' : 'Cambió en la última semana'}
          icono={<I.Actividad className="h-4 w-4" />}
          detalle={marco ? `Desde el ${fechaHora(desde)}` : 'Todavía no marcó nada como visto'}
          accion={
            hayCambios && (
              <FormAccion accion={marcarNovedadesVistas} silencioso className="flex flex-col items-end">
                <BotonEnvio enCurso="Marcando…" className="inline-flex items-center gap-1 rounded-lg border border-[var(--borde)] px-2.5 py-1 text-xs font-medium text-[var(--marino)] hover:bg-[var(--fondo)]">
                  Marcar visto
                </BotonEnvio>
                <MensajeAccion className="mt-1 text-[11px]" />
              </FormAccion>
            )
          }
        >
          {!hayCambios && <p className="px-5 pb-5 text-sm text-[var(--suave)]">{marco ? 'Nada cambió desde la última vez.' : 'Nada cambió en la última semana.'}</p>}
          {(cambio.radarNuevas.total > 0 || cambio.radarCerradas > 0 || cambio.desdeExcel > 0) && (
            <div className="mx-5 mb-3 grid grid-cols-2 gap-2">
              {cambio.radarNuevas.total > 0 && (
                <Link href="/oportunidades" className="rounded-xl bg-[var(--acento-suave)]/70 px-3 py-2 hover:bg-[var(--acento-suave)]">
                  <div className="text-lg font-semibold leading-tight text-[var(--marino)]">{cambio.radarNuevas.total}</div>
                  <div className="text-[11px] leading-tight text-[var(--suave)]">nuevas en el radar principal</div>
                </Link>
              )}
              {cambio.radarCerradas > 0 && (
                <div className="rounded-xl bg-[var(--fondo)] px-3 py-2">
                  <div className="text-lg font-semibold leading-tight text-[var(--marino)]">{cambio.radarCerradas}</div>
                  <div className="text-[11px] leading-tight text-[var(--suave)]">del radar con señal de cierre</div>
                </div>
              )}
              {cambio.desdeExcel > 0 && (
                <div className="col-span-2 rounded-xl bg-[var(--fondo)] px-3 py-2 text-[11px] text-[var(--suave)]">
                  <b className="font-semibold text-[var(--marino)]">{cambio.desdeExcel}</b> fechas cambiaron sólo por la reimportación del Excel de GBO. No se listan.
                </div>
              )}
            </div>
          )}
          <ol className="relative mx-5 mb-4 border-l border-[var(--borde)]">
            {cambio.convocatorias.map((c) => {
              const tono = c.lineas.some((l) => l.tono === 'FECHA') ? 'FECHA' : c.lineas.some((l) => l.tono === 'AVISO') ? 'AVISO' : 'DATO';
              const punto = tono === 'FECHA' ? 'bg-[var(--rojo)]' : tono === 'AVISO' ? 'bg-[var(--ambar)]' : 'bg-[var(--gris)]';
              return (
                <li key={c.proceso} className="relative py-2 pl-5">
                  <span className={`absolute top-3.5 -left-[5px] h-2.5 w-2.5 rounded-full ring-2 ring-white ${punto}`} aria-hidden />
                  <div className="flex items-baseline gap-2">
                    <Link href={`/convocatorias/${c.proceso}`} className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--texto)] hover:underline" title={c.titulo}>{c.titulo}</Link>
                    <span className="shrink-0 text-[10px] text-[var(--suave)]">{relativo(diaDe(c.ultima), hoy)}</span>
                  </div>
                  <ul className="mt-0.5 space-y-0.5">
                    {c.lineas.map((l, i) => (
                      <li key={i} className={`flex items-start gap-1.5 text-xs ${l.tono === 'FECHA' ? 'font-medium text-[var(--texto)]' : 'text-[var(--suave)]'}`}>
                        {l.tono === 'FECHA' ? <I.Calendario className="mt-px h-3 w-3 shrink-0 text-[var(--rojo)]" /> : l.tono === 'AVISO' ? <I.Alerta className="mt-px h-3 w-3 shrink-0 text-[var(--ambar)]" /> : <I.Punto className="mt-px h-3 w-3 shrink-0 text-[var(--suave)]" />}
                        <span>{l.texto}</span>
                      </li>
                    ))}
                  </ul>
                  {(c.mas > 0 || c.accionesAnteriores > 0) && (
                    <p className="mt-0.5 text-[11px] text-[var(--suave)]">
                      {[c.mas > 0 && plural(c.mas, 'cambio más', 'cambios más'), c.accionesAnteriores > 0 && plural(c.accionesAnteriores, 'acción anterior del SEACE', 'acciones anteriores del SEACE')].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
          {cambio.masConvocatorias > 0 && <p className="mx-5 mb-4 text-xs text-[var(--suave)]">Y {plural(cambio.masConvocatorias, 'convocatoria más', 'convocatorias más')} con cambios.</p>}
        </Panel>
      </div>

      <section id="pendientes" className="scroll-mt-20">
        <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
          <h2 className="whitespace-nowrap text-lg font-semibold text-[var(--marino)]">Hay que hacer</h2>
          <span className="text-xs text-[var(--suave)]">{plural(pendientes, 'pendiente', 'pendientes')} de cartera{fichas ? ` · ${fichas.total} fichas del radar` : ''}</span>
        </div>
        {hacer.grupos.length === 0 && <p className="rounded-2xl border border-[var(--borde)] bg-white px-5 py-6 text-sm text-[var(--suave)]">Nada pendiente.</p>}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {hacer.grupos.map((g) => <TarjetaPendiente key={g.clave} g={g} />)}
          {hacer.enSuspenso.length > 0 && (
            <article className="relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-dashed border-[var(--borde)] bg-white/60 p-4">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--fondo)] text-[var(--suave)]"><I.Pausa className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold leading-tight text-[var(--marino)]">Esperar el pronunciamiento</h3>
                  <p className="text-xs text-[var(--suave)]">Elevadas al OECE: el plazo está en suspenso</p>
                </div>
                <span className="text-[26px] font-semibold leading-none text-[var(--marino)]">{hacer.enSuspenso.length}</span>
              </div>
              <ul className="mt-2 divide-y divide-[var(--borde)]">
                {hacer.enSuspenso.map((f) => <FilaTarea key={f.clave} f={f} />)}
              </ul>
            </article>
          )}
        </div>
        {hacer.vencidasViejas > 0 && (
          <p className="mt-3 text-xs text-[var(--suave)]">
            Además, {plural(hacer.vencidasViejas, 'convocatoria venció', 'convocatorias vencieron')} hace más de una semana sin decisión y ya no piden nada.{' '}
            <Link href="/convocatorias?v=todas&e=cerradas" className="text-[var(--acento)] hover:underline">Están en la cartera entre las cerradas</Link>, con el rótulo «Plazo vencido», junto a las vencidas esta semana y a las que cerró el SEACE.
          </p>
        )}
      </section>
    </div>
  );
}
