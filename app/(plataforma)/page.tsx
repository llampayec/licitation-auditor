import Link from 'next/link';
import { db } from '@/lib/db';
import { requerirSesion } from '@/auth';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { esHabil, hoyLima, sumarDias } from '@/core/cartera/engine/deadlines';
import { cuando as cuandoDe, diaLargo, diaSinMes as diaCorto, mesLargo, mismoMes, numeroDia } from '@/core/formato/fecha';
import { centroDeControl } from '@/core/centro/plan';
import { FichaProceso } from '@/components/cartera/FichaProceso';
import { FichaOportunidad } from '@/components/oportunidades/FichaOportunidad';
import { listarEmpresas, resumenPostor } from '@/core/repositorio/repo';
import { postulacionDe, responsablesActivos } from '@/core/postulaciones/db/repo';
import { decidir } from './convocatorias/acciones';
import { ultimaBusqueda } from '@/core/postulaciones/engine/diaria';
import { cuantasConNovedad, desdeCuando, novedades } from '@/core/centro/novedades';
import { Tablero } from '@/components/centro/Tablero';
import { usuariosActivos } from '@/core/cartera/db/consultas';
import { porAnotar, porRevisar, sinRevisarHoy } from '@/core/centro/hoy';
import { tablero } from '@/core/centro/tablero';
import { dineroPostulado } from '@/core/centro/dinero';
import { lunesDe } from '@/core/centro/plan';

export const dynamic = 'force-dynamic';


/** «Semana del 16 al 20 de noviembre» (o «del 30 de noviembre al 4 de diciembre»). */
const semanaTexto = (hoy: string) => {
  const l = lunesDe(hoy);
  const v = sumarDias(l, 4);
  return mismoMes(l, v)
    ? `Semana del ${numeroDia(l)} al ${numeroDia(v)} de ${mesLargo(v)}`
    : `Semana del ${numeroDia(l)} de ${mesLargo(l)} al ${numeroDia(v)} de ${mesLargo(v)}`;
};

/** Cómo se dice cuándo vence una acción, desde el punto de vista de hoy. */
const cuando = (vence: string, hoy: string) => (vence < hoy ? `venció el ${diaCorto(vence)}` : cuandoDe(vence, hoy, diaCorto));


export default async function CentroDeControl({ searchParams }: { searchParams: Promise<{ ficha?: string; op?: string; tarea?: string; falta?: string; s?: string; t?: string }> }) {
  const sp = await searchParams;
  const sesion = await requerirSesion();
  const base = db();
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const c = centroDeControl(base, hoy, cfg);
  const dinero = dineroPostulado(base, 'PEN', hoy);

  // Las fechas por revisar de una propuesta en curso se actualizan en su propia tarjeta, no en «Por decidir».
  const enCurso = new Set([...c.planes.filter((p) => !p.vencida).map((p) => p.proceso), ...c.proximos.map((x) => x.proceso)]);
  const revisarHoy = new Set(c.revisarHoy);
  const todasDecisiones = c.decisiones.filter((d) => !(d.tipo === 'SEACE' && enCurso.has(d.id)));
  const oportunidades = todasDecisiones.filter((d) => d.tipo === 'OPORTUNIDAD');
  const ultima = ultimaBusqueda(base);
  const LIMITE_DECIDIR = 6;
  c.decisiones = todasDecisiones.slice(0, LIMITE_DECIDIR);
  c.decisionesOcultas = Math.max(0, todasDecisiones.length - LIMITE_DECIDIR);
  // Todo lo que vence en las próximas dos semanas, en una sola lista ordenada por fecha de presentación:
  // lo más urgente para empezar, con propuestas en preparación primero ante empate.
  const lista = [
    ...c.planes.filter((pl) => !pl.vencida).map((pl) => ({
      clave: pl.postulacion,
      fecha: pl.presentacion ?? '9999',
      plan: pl,
      proximo: null,
    })),
    ...c.proximos.map((x) => ({
      clave: x.proceso,
      fecha: x.presentada ? (x.buenaPro ?? x.primera) : (x.presentacion ?? '9999'),
      plan: null,
      proximo: x,
    })),
  ].sort((a, b) => {
    const cmp = a.fecha.localeCompare(b.fecha);
    if (cmp !== 0) return cmp;
    if (a.plan && !b.plan) return -1;
    if (!a.plan && b.plan) return 1;
    const nomA = a.plan ? a.plan.nomenclatura ?? a.plan.convocatoria : a.proximo!.nomenclatura ?? a.proximo!.convocatoria;
    const nomB = b.plan ? b.plan.nomenclatura ?? b.plan.convocatoria : b.proximo!.nomenclatura ?? b.proximo!.convocatoria;
    return nomA.localeCompare(nomB);
  });
  const urgentes = c.acciones.filter((a) => a.urgencia !== 'LUEGO');
  const seguimiento = c.acciones.filter((a) => a.tipo === 'BUENA_PRO');
  // La próxima presentación es la primera de todo lo que está en pantalla: propuestas en curso y convocatorias sin decidir.
  const proximaFecha = [
    ...c.planes.map((p) => p.presentacion),
    ...c.proximos.map((x) => x.presentacion),
  ]
    .filter((f): f is string => !!f && f >= hoy)
    .sort()[0];
  const atrasadas = c.acciones.filter((a) => a.urgencia === 'ATRASADA').length;
  const sinRespuesta = c.planes.filter((p) => p.vencida).length;

  // Frase del día: lo que hay, en lenguaje llano.
  const frase = [
    urgentes.length ? `${urgentes.length} ${urgentes.length === 1 ? 'tarea pendiente' : 'tareas pendientes'}${atrasadas ? `, ${atrasadas} ${atrasadas === 1 ? 'atrasada' : 'atrasadas'}` : ''}` : 'nada urgente por hacer',
    sinRespuesta ? `${sinRespuesta} ${sinRespuesta === 1 ? 'presentación' : 'presentaciones'} por confirmar` : null,
    oportunidades.length ? `${oportunidades.length} ${oportunidades.length === 1 ? "oportunidad detectada" : "oportunidades detectadas"}` : null,
    proximaFecha ? `la próxima presentación es ${cuandoDe(proximaFecha, hoy, (f) => `el ${diaLargo(f)}`)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // La lista se parte en tres para que lo de hoy no se pierda entre lo de dentro de dos semanas.
  const finDeSemana = sumarDias(hoy, 7);
  const grupos = [
    { titulo: 'Hoy', items: lista.filter((x) => x.fecha <= hoy) },
    { titulo: 'Esta semana', items: lista.filter((x) => x.fecha > hoy && x.fecha <= finDeSemana) },
    { titulo: 'Más adelante', items: lista.filter((x) => x.fecha > finDeSemana) },
  ].filter((g) => g.items.length > 0);

  // Lo que cambió desde la última vez que esta persona miró: va arriba porque es lo único que se pierde.
  const desdeVisto = sesion ? desdeCuando(base, sesion.user.id) : new Date().toISOString();
  const cambios = novedades(base, desdeVisto);
  // Para el tablero: lo que la extensión detectó hoy, sin lo que escribió una persona en la
  // plataforma. Son dos cosas distintas y mezclarlas hacía que un cambio propio pareciera del SEACE.
  const detectadoHoy = novedades(base, `${hoy}T00:00:00`, { convocatorias: 40, porConvocatoria: 8, soloSeace: true });
  const totalConCambios = cambios.length > 0 ? cuantasConNovedad(base, desdeVisto) : 0;

  const responsables = responsablesActivos(base);
  const empresas = listarEmpresas(base).map((e) => ({ id: e.id, nombre: e.nombre }));
  const postores = new Map(c.planes.map((p) => [p.proceso, resumenPostor(base, p.proceso)]));

  const vista = sp.s === 'calendario' ? 'calendario' : 'lista';
  const href = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (vista === 'calendario') p.set('s', 'calendario');
    for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/?${s}` : '/';
  };

  const datosTablero = tablero(base, hoy, cfg.feriadosSet);
  const revisarSeace = sinRevisarHoy(base, hoy);

  return (
    <div className="space-y-6">
      {vista === 'calendario' ? (
        <>
          <nav aria-label="Centro de control" className="flex flex-wrap items-center gap-1 rounded-xl bg-white p-1 text-sm shadow-[var(--sombra)] ring-1 ring-[var(--borde)] sm:inline-flex">
            {[
              ['lista', 'Tablero', '/'],
              ['calendario', 'Calendario', '/?s=calendario'],
            ].map(([id, texto, destino]) => (
              <Link
                key={id}
                href={destino!}
                aria-current={vista === id ? 'page' : undefined}
                className={`rounded-lg px-4 py-2 transition-colors ${vista === id ? 'bg-[var(--marino)] font-semibold text-white' : 'text-[var(--suave)] hover:bg-[var(--fondo)]'}`}
              >
                {texto}
              </Link>
            ))}
          </nav>
          <Calendario c={c} hoy={hoy} feriados={cfg.feriadosSet} hrefFicha={(id) => href({ ficha: id })} />
        </>
      ) : (
        <Tablero
          datos={datosTablero}
          novedades={detectadoHoy}
          personas={usuariosActivos(base)}
          hoy={hoy}
          porRevisar={porRevisar(base, hoy)}
          porAnotar={porAnotar(base, hoy)}
          sinRevisar={revisarSeace}
          hrefCalendario="/?s=calendario"
        />
      )}

      {sp.ficha && (
        <FichaProceso
          id={sp.ficha}
          cerrarHref={href({})}
          pestana={sp.t ?? (postulacionDe(base, sp.ficha) ? 'pasos' : 'datos')}
          pestanaHref={(t) => href({ ficha: sp.ficha, t })}
        />
      )}
      {sp.op && <FichaOportunidad id={sp.op} cerrarHref={href({})} faltaLinea={sp.falta === 'linea'} />}
    </div>
  );
}

const DECISION_CORTA: Record<string, string> = { POR_REVISAR: 'Sin decidir', EVALUANDO: 'Evaluando', PARTICIPAR: 'Por preparar' };

const NOMBRE_FECHA: Record<string, string> = { CONSULTAS: 'Consultas', INTEGRACION: 'Bases integradas', PRESENTACION: 'Presentación', BUENA_PRO: 'Buena pro' };

const MAX_DIA = 6;

interface ItemCal {
  clave: string;
  fecha: string;
  clase: string;
  etiqueta: string;
  convocatoria: string;
  proceso: string;
  aviso?: string;
  tarea?: boolean;
}

const ESTILO: Record<string, string> = {
  PRESENTACION: 'bg-[var(--marino)] text-white',
  BUENA_PRO: 'bg-[var(--verde)] text-white',
  CONSULTAS: 'bg-[var(--fondo)] text-[var(--suave)]',
  INTEGRACION: 'bg-[var(--fondo)] text-[var(--suave)]',
  TAREA: 'bg-white text-[var(--marino)] ring-1 ring-inset ring-[var(--acento)]/40',
  EVALUANDO: 'bg-white text-[var(--marino)] ring-1 ring-inset ring-[var(--marino)]/35',
  ATRASADA: 'bg-[var(--rojo-suave)] text-[var(--rojo)] ring-1 ring-inset ring-[var(--rojo)]/30',
};

/**
 * Calendario de dos semanas hábiles (esta y la próxima): fechas del SEACE y lo que vence del plan, cada cosa en su día.
 * Lo atrasado no tiene día que mostrar, así que va en una franja arriba.
 */
function Calendario({ c, hoy, feriados, hrefFicha }: { c: ReturnType<typeof centroDeControl>; hoy: string; feriados: ReadonlySet<string>; hrefFicha: (id: string) => string }) {
  const lunes = lunesDe(hoy);
  const semanas = [0, 7].map((o) => [0, 1, 2, 3, 4].map((d) => sumarDias(lunes, o + d)));
  const fin = sumarDias(lunes, 11); // domingo de la segunda semana
  const corto = (t: string) => (t.length > 46 ? `${t.slice(0, 44).trimEnd()}…` : t);
  const items: ItemCal[] = [];
  for (const e of c.calendario) {
    if (e.tipo === 'INTERNO') continue;
    // Buena pro de una convocatoria a la que no se postuló: no hay nada que esperar.
    if (e.tipo === 'BUENA_PRO' && !e.participa) continue;
    const clase = e.tipo === 'PRESENTACION' && !e.participa ? ESTILO.EVALUANDO! : ESTILO[e.tipo]!;
    items.push({ clave: `${e.proceso}-${e.tipo}`, fecha: e.fecha, clase, etiqueta: NOMBRE_FECHA[e.tipo] ?? e.texto, convocatoria: corto(e.convocatoria), proceso: e.proceso, aviso: e.fechaCambiada ? 'fecha cambiada en el SEACE' : undefined });
  }
  for (const a of c.acciones) {
    if (a.tipo === 'ENVIAR' || a.tipo === 'BUENA_PRO') continue; // ya están como presentación y buena pro
    const atrasada = a.vence < hoy;
    items.push({ clave: a.clave, fecha: a.vence, clase: atrasada ? ESTILO.ATRASADA! : ESTILO.TAREA!, etiqueta: a.texto, convocatoria: corto(a.convocatoria), proceso: a.proceso, aviso: a.responsableDefinido ? a.responsable : undefined, tarea: true });
  }
  const atrasados = items.filter((i) => i.tarea && i.fecha < hoy).sort((x, y) => x.fecha.localeCompare(y.fecha));
  // Lo que cae en fin de semana o feriado se muestra el día hábil anterior, con su fecha real.
  const celda = (f: string) => {
    let d = f;
    while (!semanas.flat().includes(d) && d > lunes) d = sumarDias(d, -1);
    return d;
  };
  const porDia = new Map<string, ItemCal[]>();
  for (const i of items) {
    if ((i.tarea ? i.fecha < hoy : i.fecha < lunes) || i.fecha > fin) continue;
    const d = celda(i.fecha);
    porDia.set(d, [...(porDia.get(d) ?? []), i]);
  }
  // En cada día: lo nuestro primero (presentaciones, buena pro, tareas), luego lo que se evalúa.
  const rango = (i: ItemCal) => [ESTILO.PRESENTACION, ESTILO.BUENA_PRO, ESTILO.ATRASADA, ESTILO.TAREA, ESTILO.EVALUANDO, ESTILO.CONSULTAS].indexOf(i.clase);
  for (const l of porDia.values()) l.sort((a, b) => rango(a) - rango(b));
  const Chip = ({ i, conFecha }: { i: ItemCal; conFecha?: boolean }) => (
    <Link href={hrefFicha(i.proceso)} scroll={false} title={`${i.etiqueta} · ${i.convocatoria}${i.aviso ? ` · ${i.aviso}` : ''}`} className={`block rounded-md px-2 py-1 text-[11px] leading-tight hover:brightness-95 ${i.clase}`}>
      <span className="block truncate font-semibold">
        {conFecha ? `${diaCorto(i.fecha)} · ` : ''}
        {i.etiqueta}
      </span>
      <span className="block truncate opacity-80">{i.convocatoria}</span>
    </Link>
  );

  return (
    <section aria-labelledby="t-cal">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="t-cal" className="text-sm font-semibold text-[var(--marino)]">
          Calendario
        </h2>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--suave)]">
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[var(--marino)] align-middle" />Presentamos</span>
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm ring-1 ring-[var(--marino)]/50 align-middle" />Presentación sin decidir</span>
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[var(--verde)] align-middle" />Buena pro</span>
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm ring-1 ring-[var(--acento)] align-middle" />Vence una tarea del plan</span>
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[var(--fondo)] ring-1 ring-[var(--borde)] align-middle" />Consultas y bases integradas</span>
        </p>
      </div>
      {atrasados.length > 0 && (
        <div className="mb-3 rounded-xl border border-[var(--rojo)]/20 bg-[var(--rojo-suave)]/40 p-3">
          <p className="mb-2 text-xs font-semibold text-[var(--rojo)]">Atrasado · {atrasados.length}</p>
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
            {atrasados.map((i) => (
              <Chip key={i.clave} i={i} conFecha />
            ))}
          </div>
        </div>
      )}
      <div className="panel overflow-x-auto">
        <div className="grid min-w-[52rem] grid-cols-5">
          {semanas.map((sem, si) =>
            sem.map((d) => {
              const pasado = d < hoy;
              const feriado = !esHabil(d, feriados);
              const lista = porDia.get(d) ?? [];
              return (
                <div
                  key={d}
                  className={`min-h-[7.5rem] border-[var(--borde)] p-2 ${si === 0 ? 'border-b' : ''} [&:not(:nth-child(5n))]:border-r ${pasado ? 'bg-[var(--fondo)]/60' : ''} ${d === hoy ? 'bg-[var(--acento-suave)]' : ''}`}
                >
                  <p className={`mb-1.5 text-xs ${d === hoy ? 'font-bold text-[var(--marino)]' : pasado ? 'text-[var(--gris)]' : 'text-[var(--suave)]'}`}>
                    {d === hoy ? 'Hoy' : diaCorto(d)}
                    {feriado && <span className="ml-1 text-[var(--ambar)]">feriado</span>}
                  </p>
                  <div className="space-y-1">
                    {lista.slice(0, MAX_DIA).map((i) => (
                      <Chip key={i.clave} i={i} conFecha={i.fecha !== d} />
                    ))}
                    {lista.length > MAX_DIA && (
                      <Link href="/convocatorias" className="block px-2 text-[11px] font-medium text-[var(--acento)] hover:underline">
                        +{lista.length - MAX_DIA} más
                      </Link>
                    )}
                  </div>
                </div>
              );
            }),
          )}
        </div>
      </div>
    </section>
  );
}
