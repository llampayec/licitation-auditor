import Link from 'next/link';
import { db } from '@/lib/db';
import { contarTarjetas, hitosDelMes, hitosProximos, hitosVencidos } from '@/core/cartera/db/consultas';
import { refrescarPlazos } from '@/core/cartera/engine/recalculo';
import { contarBandeja } from '@/core/postulaciones/db/consultas';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { diasHabiles, hoyLima, semaforoPorDias, sumarDias } from '@/core/cartera/engine/deadlines';
import { FichaLateral } from '@/components/cartera/FichaLateral';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { HITO_CORTO, fechaCorta } from '@/components/cartera/ui';

export const dynamic = 'force-dynamic';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const COLOR: Record<string, string> = {
  ROJO: 'bg-[var(--rojo-suave)] text-[var(--rojo)] border-[var(--rojo)]/30',
  AMBAR: 'bg-[var(--ambar-suave)] text-[var(--ambar)] border-[var(--ambar)]/30',
  VERDE: 'bg-[var(--verde-suave)] text-[var(--verde)] border-[var(--verde)]/30',
  SUSPENDIDO: 'bg-slate-100 text-slate-700 border-slate-300',
};

function mesValido(m: string | undefined, hoy: string): string {
  return m && /^\d{4}-\d{2}$/.test(m) ? m : hoy.slice(0, 7);
}
function moverMes(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

const TONO_TEXTO: Record<string, string> = {
  ROJO: 'text-[var(--rojo)]',
  AMBAR: 'text-[var(--ambar)]',
  VERDE: 'text-[var(--verde)]',
};
const TONO_BARRA: Record<string, string> = {
  ROJO: 'bg-[var(--rojo)]',
  AMBAR: 'bg-[var(--ambar)]',
  VERDE: 'bg-[var(--verde)]',
};
function Cifra({ titulo, valor, detalle, color, href }: { titulo: string; valor: number; detalle: string; color: string; href: string }) {
  return (
    <Link href={href} className="panel group flex items-center gap-4 px-5 py-4 transition hover:shadow-md">
      <span className="titulo text-4xl font-bold tabular" style={{ color }}>{valor}</span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-[var(--marino)]">{titulo}</span>
        <span className="block text-xs text-[var(--suave)]">{detalle}</span>
      </span>
    </Link>
  );
}

function etiquetaDia(d: string, hoy: string): string {
  if (d === hoy) return 'Hoy';
  if (d === sumarDias(hoy, 1)) return 'Mañana';
  return '';
}

export default async function Plazos({ searchParams }: { searchParams: Promise<{ mes?: string; id?: string; dia?: string }> }) {
  const sp = await searchParams;
  const base = db();
  const hoy = hoyLima();
  const mes = mesValido(sp.mes, hoy);
  const cfg = leerConfiguracion(base);
  refrescarPlazos(base, hoy, cfg);
  const t = contarTarjetas(base, hoy);
  const vencidos = hitosVencidos(base, hoy, sumarDias(hoy, -14));
  const agenda = hitosProximos(base, hoy, sumarDias(hoy, 14)).filter((h) => h.tipo === 'PRESENTACION');
  const hitos = hitosDelMes(base, mes, hoy);
  const feriados = new Map(cfg.feriados.map((f) => [f.fecha, f.nombre]));
  const bandeja = contarBandeja(base);
  const agendaPorDia = new Map<string, typeof agenda>();
  for (const h of agenda) agendaPorDia.set(h.fecha, [...(agendaPorDia.get(h.fecha) ?? []), h]);

  // Calendario: semanas de lunes a domingo que cubren el mes
  const primero = `${mes}-01`;
  const dowPrimero = (new Date(`${primero}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = lunes
  const inicio = sumarDias(primero, -dowPrimero);
  const dias: string[] = [];
  for (let d = inicio; dias.length < 42; d = sumarDias(d, 1)) dias.push(d);
  const semanas = Math.ceil((dowPrimero + Number(new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)).getUTCDate())) / 7);
  const porDia = new Map<string, typeof hitos>();
  for (const h of hitos) porDia.set(h.fecha, [...(porDia.get(h.fecha) ?? []), h]);
  const dia = sp.dia && /^\d{4}-\d{2}-\d{2}$/.test(sp.dia) ? sp.dia : undefined;
  const href = (o: { mes?: string; dia?: string; id?: string }) => {
    const q = new URLSearchParams();
    const m = o.mes ?? mes;
    if (m !== hoy.slice(0, 7)) q.set('mes', m);
    if (o.dia) q.set('dia', o.dia);
    if (o.id) q.set('id', o.id);
    const t = q.toString();
    return `/cartera/plazos${t ? '?' + t : ''}`;
  };
  const hrefFicha = (id: string) => href({ id, dia });
  const tonoDe = (h: { tipo: string; fecha: string; semaforo: string | null }) =>
    h.semaforo === 'SUSPENDIDO' ? 'SUSPENDIDO' : h.fecha < hoy ? 'PASADO' : semaforoPorDias(diasHabiles(hoy, h.fecha, cfg.feriadosSet), cfg.umbrales);
  const NOMBRE_TIPO: Record<string, [string, string]> = {
    PRESENTACION: ['Presentación', 'Presentaciones'],
    BUENA_PRO: ['Buena pro', 'Buena pro'],
    CONSULTAS: ['Fin de consultas', 'Fin de consultas'],
    INTEGRACION: ['Integración de bases', 'Integración de bases'],
  };
  const ORDEN_TIPO = ['PRESENTACION', 'BUENA_PRO', 'CONSULTAS', 'INTEGRACION'];
  const delDiaElegido = dia ? (porDia.get(dia) ?? []) : [];
  const NOMBRE_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const textoDia = (f: string) => `${NOMBRE_DIA[new Date(`${f}T12:00:00Z`).getUTCDay()]} ${Number(f.slice(8))} de ${MESES[Number(f.slice(5, 7)) - 1]!.toLowerCase()}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-[var(--marino)]">Plazos</h1>
          <p className="text-sm text-[var(--suave)]">{t.abiertos} procesos abiertos · hoy {fechaCorta(hoy)}</p>
        </div>
        <Link href="/cartera/procesos?revision=si" className="rounded-lg border border-[var(--borde)] bg-white px-3 py-1.5 text-sm text-[var(--suave)] hover:bg-[var(--acento-suave)]">
          Pendientes de actualizar en el SEACE: <b className="text-[var(--marino)]">{t.revisarHoy}</b>
        </Link>
      </div>

      {t.abiertos === 0 && bandeja.nuevas + bandeja.evaluando > 0 && (
        <section className="panel border-l-4 border-l-[var(--acento)] px-5 py-4">
          <h2 className="font-semibold">Todavía no hay procesos en la cartera</h2>
          <p className="mt-1 text-sm text-[var(--suave)]">
            {bandeja.nuevas + bandeja.evaluando} convocatorias vigentes esperan decisión. Al marcar «Postular» en{' '}
            <Link href="/oportunidades" className="text-[var(--acento)] underline">
              Oportunidades
            </Link>
            , la licitación entra aquí con sus plazos y su seguimiento de 12 pasos.
          </p>
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Cifra titulo="Urgentes" valor={t.rojo} detalle={`Vencen en ${cfg.umbrales.rojo} días hábiles o menos`} color="var(--rojo)" href="/cartera/procesos?semaforo=ROJO" />
        <Cifra titulo="Esta semana" valor={t.ambar} detalle={`Vencen en ${cfg.umbrales.rojo + 1} a ${cfg.umbrales.ambar} días hábiles`} color="var(--ambar)" href="/cartera/procesos?semaforo=AMBAR" />
        <Cifra titulo="Más adelante" valor={t.verde} detalle="Con tiempo suficiente" color="var(--verde)" href="/cartera/procesos?semaforo=VERDE" />
      </div>

      <section className="panel overflow-hidden">
        <header className="border-b border-[var(--borde)] px-5 py-4">
          <h2 className="font-semibold text-[var(--marino)]">Presentaciones de propuestas · próximos 14 días</h2>
        </header>
        {agendaPorDia.size === 0 && vencidos.length === 0 && <p className="px-5 py-6 text-sm text-[var(--suave)]">No hay presentaciones en los próximos 14 días.</p>}
        <div className="divide-y divide-[var(--borde)]">
          {vencidos.length > 0 && (
            <div className="grid grid-cols-[6.5rem_1fr] gap-4 px-5 py-3.5">
              <p className="titulo text-lg font-bold text-[var(--rojo)]">Vencido</p>
              <ul className="space-y-2.5">
                {vencidos.map((h) => (
                  <li key={h.proceso_id} className="flex gap-3">
                    <span className="mt-1 w-1 shrink-0 rounded-full bg-[var(--rojo)]" />
                    <div className="min-w-0 flex-1">
                      <Link href={hrefFicha(h.proceso_id)} scroll={false} className="font-semibold text-[var(--marino)] hover:underline">
                        {tituloConvocatoria(h.objeto) ?? h.nomenclatura}
                      </Link>
                      <p className="truncate text-xs text-[var(--suave)]">{h.nomenclatura}{h.entidad ? ` · ${h.entidad}` : ''}</p>
                    </div>
                    <span className="shrink-0 text-sm font-medium text-[var(--rojo)]">{fechaCorta(h.fecha)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {[...agendaPorDia.entries()].map(([d, items]) => {
            const dh = diasHabiles(hoy, d, cfg.feriadosSet);
            const tono = semaforoPorDias(dh, cfg.umbrales);
            const etiqueta = etiquetaDia(d, hoy);
            return (
              <div key={d} className="grid grid-cols-[6.5rem_1fr] gap-4 px-5 py-3.5">
                <div>
                  <p className={`titulo text-lg font-bold ${TONO_TEXTO[tono] ?? 'text-[var(--marino)]'}`}>{etiqueta || fechaCorta(d).split(' ')[0]}</p>
                  <p className="text-sm text-[var(--suave)]">{etiqueta ? fechaCorta(d) : fechaCorta(d).split(' ').slice(1).join(' ')}</p>
                </div>
                <ul className="space-y-2.5">
                  {items.map((h) => (
                    <li key={`${h.proceso_id}-${h.tipo}`} className="flex gap-3">
                      <span className={`mt-1 w-1 shrink-0 rounded-full ${TONO_BARRA[tono] ?? 'bg-[var(--gris)]'}`} />
                      <div className="min-w-0 flex-1">
                        <Link href={hrefFicha(h.proceso_id)} scroll={false} className="flex items-center gap-2 font-semibold text-[var(--marino)] hover:underline">
                          <span>{tituloConvocatoria(h.objeto) ?? h.nomenclatura}</span>
                          {h.revision_pendiente ? (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--ambar)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" role="img" aria-label="Pendiente de actualizar en el SEACE">
                              <title>Pendiente de actualizar en el SEACE</title>
                              <path d="M21 12a9 9 0 1 1-3-6.7" />
                              <path d="M21 4v5h-5" />
                            </svg>
                          ) : null}
                        </Link>
                        <p className="truncate text-xs text-[var(--suave)]">{h.nomenclatura}{h.entidad ? ` · ${h.entidad}` : ''}{h.cambio_cronograma_en ? ' · ▲ cambió el cronograma' : ''}</p>
                      </div>
                      <span className={`shrink-0 text-sm font-medium ${TONO_TEXTO[tono] ?? ''}`}>{dh <= 0 ? 'Hoy' : dh === 1 ? '1 día hábil' : `${dh} días hábiles`}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <section id="calendario" className="panel overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--borde)] px-5 py-4">
          <div className="flex items-center gap-1">
            <Link href={href({ mes: moverMes(mes, -1) })} scroll={false} aria-label="Mes anterior" title="Mes anterior" className="flex h-9 w-9 items-center justify-center rounded-lg text-2xl leading-none text-[var(--marino)] hover:bg-[var(--acento-suave)] hover:text-[var(--marino)]">‹</Link>
            <h2 className="min-w-44 text-center text-lg font-semibold text-[var(--marino)]">{MESES[Number(mes.slice(5, 7)) - 1]} {mes.slice(0, 4)}</h2>
            <Link href={href({ mes: moverMes(mes, 1) })} scroll={false} aria-label="Mes siguiente" title="Mes siguiente" className="flex h-9 w-9 items-center justify-center rounded-lg text-2xl leading-none text-[var(--marino)] hover:bg-[var(--acento-suave)] hover:text-[var(--marino)]">›</Link>
            {mes !== hoy.slice(0, 7) && (
              <Link href={href({ mes: hoy.slice(0, 7) })} scroll={false} className="ml-2 rounded-lg border border-[var(--borde)] px-3 py-1.5 text-sm hover:bg-[var(--acento-suave)]">Volver a este mes</Link>
            )}
          </div>
          <p className="flex items-center gap-3 text-xs text-[var(--suave)]">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[var(--rojo)]" />Urgente</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[var(--ambar)]" />Esta semana</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[var(--verde)]" />Más adelante</span>
          </p>
        </header>
        <div className="grid grid-cols-7 border-b border-[var(--borde)] text-center text-xs font-medium text-[var(--suave)]">
          {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => <div key={d} className="py-1.5">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {dias.slice(0, semanas * 7).map((d, i) => {
            const enMes = d.startsWith(mes);
            const feriado = feriados.get(d);
            const finde = i % 7 >= 5;
            const delDia = porDia.get(d) ?? [];
            const grupos = ORDEN_TIPO.map((tipo) => [tipo, delDia.filter((h) => h.tipo === tipo)] as const).filter(([, l]) => l.length > 0);
            const elegido = d === dia;
            return (
              <div key={d} className={`relative min-h-24 border-b border-r border-[var(--borde)] p-1.5 last:border-r-0 ${enMes ? '' : 'bg-stone-50/70 text-stone-400'} ${finde || feriado ? 'bg-[#F7F9FC]' : ''} ${elegido ? 'ring-2 ring-inset ring-[var(--acento)]' : ''} ${delDia.length ? 'transition hover:bg-[var(--acento-suave)]/50' : ''}`}>
                {delDia.length > 0 && <Link href={href({ dia: d })} scroll={false} aria-label={`Ver las fechas del ${textoDia(d)}`} className="absolute inset-0" />}
                <div className="flex items-center justify-between text-xs">
                  <span className={d === hoy ? 'rounded-md bg-[var(--marino)] px-1.5 font-semibold text-white' : ''}>{Number(d.slice(8))}</span>
                  {feriado && <span className="truncate pl-1 text-[10px] text-[var(--suave)]" title={feriado}>Feriado</span>}
                </div>
                <div className="pointer-events-none relative mt-1 space-y-0.5">
                  {grupos.map(([tipo, l]) => {
                    const tono = tonoDe({ tipo, fecha: d, semaforo: l[0]!.semaforo });
                    return (
                      <p key={tipo} className={`truncate rounded border px-1 text-[11px] leading-5 ${COLOR[tono] ?? 'bg-stone-50 border-stone-200 text-stone-500'}`}>
                        <b>{l.length}</b> {NOMBRE_TIPO[tipo]![l.length === 1 ? 0 : 1]}
                      </p>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        <p className="border-t border-[var(--borde)] px-5 py-2.5 text-xs text-[var(--suave)]">Haga clic en un día para ver sus fechas.</p>
      </section>

      {dia && !sp.id && (
        <>
          <Link href={href({})} scroll={false} aria-label="Cerrar" className="fixed inset-0 z-30 bg-[var(--marino)]/25 backdrop-blur-[2px]" />
          <aside aria-label="Fechas del día" className="fixed inset-y-0 right-0 z-40 w-full max-w-lg overflow-y-auto bg-[var(--fondo)] shadow-2xl">
            <header className="sticky top-0 border-b border-[var(--borde)] bg-white/90 px-6 py-5 backdrop-blur">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-[var(--marino)] first-letter:uppercase">{textoDia(dia)}</h2>
                  <p className="text-sm text-[var(--suave)]">{feriados.get(dia) ? `Feriado · ${feriados.get(dia)}` : `${delDiaElegido.length} ${delDiaElegido.length === 1 ? 'fecha' : 'fechas'}`}</p>
                </div>
                <Link href={href({})} scroll={false} className="rounded-lg px-3 py-1.5 text-sm text-[var(--suave)] hover:bg-stone-100">Cerrar ✕</Link>
              </div>
              <div className="mt-3 flex gap-2 text-sm">
                <Link href={href({ dia: sumarDias(dia, -1), mes: sumarDias(dia, -1).slice(0, 7) })} scroll={false} className="rounded-lg border border-[var(--borde)] px-3 py-1 hover:bg-[var(--acento-suave)]">← Día anterior</Link>
                <Link href={href({ dia: sumarDias(dia, 1), mes: sumarDias(dia, 1).slice(0, 7) })} scroll={false} className="rounded-lg border border-[var(--borde)] px-3 py-1 hover:bg-[var(--acento-suave)]">Día siguiente →</Link>
              </div>
            </header>
            <div className="space-y-5 p-6">
              {delDiaElegido.length === 0 && <p className="text-sm text-[var(--suave)]">No hay fechas este día.</p>}
              {ORDEN_TIPO.map((tipo) => {
                const l = delDiaElegido.filter((h) => h.tipo === tipo);
                if (!l.length) return null;
                const dh = dia >= hoy ? diasHabiles(hoy, dia, cfg.feriadosSet) : null;
                return (
                  <section key={tipo} className="panel overflow-hidden">
                    <h3 className="border-b border-[var(--borde)] px-4 py-2.5 text-sm font-semibold text-[var(--marino)]">
                      {NOMBRE_TIPO[tipo]![1]} <span className="font-normal text-[var(--suave)]">· {dh === null ? 'ya pasó' : dh <= 0 ? 'hoy' : dh === 1 ? 'en 1 día hábil' : `en ${dh} días hábiles`}</span>
                    </h3>
                    <ul className="divide-y divide-[var(--borde)]">
                      {l.map((h) => (
                        <li key={`${h.proceso_id}-${h.tipo}`}>
                          <Link href={hrefFicha(h.proceso_id)} scroll={false} className="flex items-start gap-2 px-4 py-3 hover:bg-[var(--acento-suave)]/50">
                            <span className="min-w-0 flex-1">
                              <span className="block font-medium text-[var(--marino)]">{tituloConvocatoria(h.objeto) ?? h.nomenclatura}</span>
                              <span className="block text-xs text-[var(--suave)]">{h.nomenclatura}{h.cambio_cronograma_en ? ' · ▲ cambió el cronograma' : ''}</span>
                            </span>
                            {h.revision_pendiente ? <span className="shrink-0 rounded-md bg-[var(--ambar-suave)] px-2 py-0.5 text-xs text-[var(--ambar)]">Por actualizar</span> : null}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          </aside>
        </>
      )}

      {sp.id && <FichaLateral id={sp.id} cerrarHref={href({ dia })} />}
    </div>
  );
}
