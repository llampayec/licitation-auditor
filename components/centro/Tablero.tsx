import Link from 'next/link';
import type { FilaTablero, GrupoTablero, Tablero as Datos } from '@/core/centro/tablero';
import type { Novedad } from '@/core/centro/novedades';
import { Dinero } from './Dinero';
import { ColaSeace, type EnCola } from './ColaSeace';
import { SelectorResponsable } from '@/components/centro/SelectorResponsable';
import { enlaceSeace, soles } from '@/components/cartera/ui';

/**
 * El tablero del centro de control.
 *
 * Tres reglas lo gobiernan, y las tres salieron de ver qué fallaba en las versiones anteriores.
 *
 * El verbo es del montón, no de la fila. Cuando cada renglón traía su propio botón —decidir, abrir,
 * revisar, confirmar— había que leer la fila entera para saber qué hacer con ella. Ahora la cabecera
 * del grupo lo dice antes de leer nada y todos los botones de abajo son iguales.
 *
 * Lo que se está trabajando manda. Decidir si se va es un juicio de minutos; preparar una propuesta
 * son tres semanas con veinte formas de equivocarse. Por eso la primera franja es para las que están
 * en marcha, con espacio para mostrar en qué paso andan y cuánto les falta.
 *
 * Los números son los montones. No hay un contador arriba que informe y después haya que buscar a
 * qué se refiere: el número está pegado al nombre del grupo que lo contiene y a la acción que lo
 * resuelve. Lo único que no tiene acción —el monto acumulado— se muestra como cifra y nada más.
 */

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const dd = (f: string) => String(new Date(`${f}T00:00:00Z`).getUTCDate()).padStart(2, '0');
const diaSemana = (f: string) => DIA[new Date(`${f}T00:00:00Z`).getUTCDay()] ?? '';
const mes = (f: string) => MES[new Date(`${f}T00:00:00Z`).getUTCMonth()] ?? '';

const TONO: Record<GrupoTablero['tono'], { cab: string; cifra: string; boton: string }> = {
  ROJO: { cab: 'bg-[var(--rojo-suave)]', cifra: 'text-[var(--rojo)]', boton: 'bg-[var(--rojo)] text-[#2A0E0B]' },
  AMBAR: { cab: 'bg-[var(--ambar-suave)]', cifra: 'text-[var(--ambar)]', boton: 'bg-[var(--ambar)] text-[#2B2008]' },
  AZUL: { cab: 'bg-[var(--acento-suave)]', cifra: 'text-[var(--acento)]', boton: 'bg-[var(--acento)] text-[#07192B]' },
  NEUTRO: { cab: 'bg-[var(--superficie-2)]', cifra: 'text-[var(--texto)]', boton: 'bg-[var(--acento)] text-[#07192B]' },
};

function Pieza({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <section className={`overflow-hidden rounded-[9px] border border-[var(--borde)] bg-[var(--superficie)] ${className}`}>{children}</section>;
}

/** A qué fila lleva el verbo de cada montón. El de preparación no es una fila: es abrir un expediente. */
const FILA_DE: Partial<Record<GrupoTablero['clave'], string>> = {
  CONFIRMAR: '/convocatorias?v=acciones&a=PRESENTO',
  VERIFICAR: '/convocatorias?v=acciones&a=VENCIO',
  DECIDIR: '/fila/decidir',
};

function Cabecera({ g }: { g: GrupoTablero }) {
  const t = TONO[g.tono];
  const fila = FILA_DE[g.clave];
  return (
    <div className={`flex items-center gap-2 border-b border-[var(--borde)] px-3 py-1.5 ${t.cab}`}>
      <span className={`text-base leading-none font-bold tabular-nums ${t.cifra}`}>{g.total}</span>
      <h2 className={`text-xs font-semibold ${t.cifra}`}>{g.nombre}</h2>
      {fila ? (
        <Link href={fila} className={`ml-auto rounded px-2 py-[3px] text-[10px] font-bold tracking-wide hover:opacity-85 ${t.boton}`}>
          {g.verbo.toUpperCase()} →
        </Link>
      ) : (
        <span className={`ml-auto rounded px-2 py-[3px] text-[10px] font-bold tracking-wide ${t.boton}`}>{g.verbo.toUpperCase()}</span>
      )}
    </div>
  );
}

/** El día de la presentación, que es la columna por la que se barre la tabla. */
function Cuando({ f }: { f: FilaTablero }) {
  if (!f.presentacion) return <p className="text-xs text-[var(--gris)]">sin fecha</p>;
  const color = f.vencida ? 'text-[var(--rojo)]' : f.faltan !== null && f.faltan <= 3 ? 'text-[var(--ambar)]' : 'text-[var(--texto)]';
  return (
    <>
      <p className={`text-[11.5px] font-semibold tabular-nums ${color}`}>
        {f.vencida ? `${dd(f.presentacion)} ${mes(f.presentacion)}` : `${diaSemana(f.presentacion)} ${dd(f.presentacion)}`}
      </p>
      <p className="text-[10px] text-[var(--gris)]">
        {f.vencida ? 'venció' : f.faltan !== null ? `${f.faltan} ${f.faltan === 1 ? 'día' : 'días'}` : ''}
      </p>
    </>
  );
}

function Bandera({ children, alerta }: { children: React.ReactNode; alerta?: boolean }) {
  return (
    <span className={`rounded px-1.5 py-[2px] text-[9.5px] font-semibold whitespace-nowrap ${alerta ? 'bg-[var(--ambar-suave)] text-[var(--ambar)]' : 'bg-[var(--superficie-2)] text-[var(--suave)]'}`}>
      {children}
    </span>
  );
}

/** Una de las que ya están en marcha: en qué paso va, cuánto lleva y qué la traba. */
function Tarjeta({ f, personas }: { f: FilaTablero; personas: { id: string; nombre: string }[] }) {
  const pct = f.avance && f.avance.total > 0 ? Math.round((f.avance.hechas / f.avance.total) * 100) : 0;
  const apura = f.faltan !== null && f.faltan <= 3;
  return (
    <div className="bg-[var(--superficie)] p-3.5">
      <p className="flex items-baseline gap-2 text-[11px]">
        <span className={`text-[13px] font-bold tabular-nums ${apura ? 'text-[var(--ambar)]' : 'text-[var(--texto)]'}`}>
          {f.presentacion ? `${diaSemana(f.presentacion)} ${dd(f.presentacion)}` : 'sin fecha'}
        </span>
        <span className="text-[var(--gris)]">{f.faltan !== null ? `faltan ${f.faltan} ${f.faltan === 1 ? 'día' : 'días'}` : ''}</span>
      </p>
      <Link href={`/convocatorias/${f.proceso}`} className="mt-1.5 line-clamp-2 block min-h-[2.2rem] text-[13.5px] leading-snug font-semibold hover:underline">
        {f.titulo}
      </Link>
      <p className="mt-0.5 truncate text-[10.5px] text-[var(--gris)]">
        {[f.nomenclatura, f.entidad, f.valorReferencial ? soles(f.valorReferencial, f.moneda) : null].filter(Boolean).join(' · ')}
      </p>

      {f.avance && (
        <>
          <p className="mt-2.5 text-[11px] text-[var(--suave)]">Paso abierto: {f.avance.pasoAbierto ?? 'ninguno'}</p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--superficie-2)]">
            <div className="h-full rounded-full bg-[var(--acento)]" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 text-[11px] text-[var(--gris)]">
            <b className="text-[12px] font-semibold text-[var(--texto)] tabular-nums">
              {f.avance.hechas} de {f.avance.total}
            </b>{' '}
            tareas del expediente
          </p>
        </>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {f.veredicto.faltantes
          .filter((x) => x.clave !== 'EXPEDIENTE')
          .slice(0, 3)
          .map((x) => (
            <Bandera key={x.clave} alerta={x.bloquea}>
              {x.token}
            </Bandera>
          ))}
        <Link href={`/convocatorias/${f.proceso}`} className="ml-auto rounded-[5px] bg-[var(--acento)] px-3 py-1 text-[11px] font-semibold text-[#07192B]">
          Abrir
        </Link>
      </div>
    </div>
  );
}

/** Un montón que se resuelve en lista: una fila por convocatoria, el mismo botón en todas. */
function Lista({ g, personas, limite = 4 }: { g: GrupoTablero; personas: { id: string; nombre: string }[]; limite?: number }) {
  const externo = g.clave === 'VERIFICAR';
  return (
    <Pieza>
      <Cabecera g={g} />
      <ul>
        {g.filas.slice(0, limite).map((f) => (
          <li key={f.proceso} className="flex items-center gap-2.5 border-b border-[var(--borde-suave)] px-3 py-1.5 last:border-b-0">
            <div className="w-[58px] shrink-0">
              <Cuando f={f} />
            </div>
            <div className="min-w-0 flex-1">
              <Link href={`/convocatorias/${f.proceso}`} className="block truncate text-[12.5px] font-semibold hover:underline">
                {f.titulo}
              </Link>
              <p className="truncate text-[10px] text-[var(--gris)]">
                {[f.nomenclatura, f.valorReferencial ? soles(f.valorReferencial, f.moneda) : null].filter(Boolean).join(' · ')}
              </p>
            </div>
            {g.clave === 'DECIDIR' && (
              <div className="hidden w-24 shrink-0 xl:block">
                <SelectorResponsable proceso={f.proceso} actual={f.responsableId} personas={personas} />
              </div>
            )}
            {externo ? (
              <a
                href={enlaceSeace(f.nomenclatura)}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 rounded-[5px] border border-[var(--borde)] px-2.5 py-1 text-[11px] font-semibold text-[var(--texto)] hover:bg-[var(--superficie-2)]"
              >
                Revisar
              </a>
            ) : (
              <Link
                href={`/convocatorias/${f.proceso}`}
                className={`shrink-0 rounded-[5px] px-2.5 py-1 text-[11px] font-semibold ${TONO[g.tono].boton}`}
              >
                {g.clave === 'CONFIRMAR' ? 'Sí / No' : 'Decidir'}
              </Link>
            )}
          </li>
        ))}
      </ul>
      {g.total > limite && (
        <p className="border-t border-[var(--borde-suave)] bg-[#0D1B29] px-3 py-1.5 text-[10.5px] text-[var(--gris)]">
          {g.total - limite} más ·{' '}
          <Link href="/convocatorias" className="text-[var(--acento)] hover:underline">
            ver todas
          </Link>
        </p>
      )}
    </Pieza>
  );
}

/** Barras de una sola serie: la forma de lo que viene, que ninguna tabla transmite. */
function Barras({
  titulo,
  nota,
  datos,
  alto,
}: {
  titulo: string;
  nota: string;
  datos: { dia: string; n: number; nuestras?: number }[];
  alto: number;
}) {
  const max = Math.max(1, ...datos.map((d) => d.n));
  const apilado = datos.some((d) => (d.nuestras ?? 0) > 0 && d.n > (d.nuestras ?? 0));
  return (
    <Pieza>
      <div className="px-3.5 pt-2.5 pb-2">
        <p className="flex items-baseline gap-2">
          <span className="text-xs font-semibold">{titulo}</span>
          <span className="text-[10.5px] text-[var(--gris)]">{nota}</span>
        </p>
        <div className="mt-2 flex items-end gap-1" style={{ height: alto }}>
          {datos.map((d) => (
            <div
              key={d.dia}
              className="flex h-full flex-1 flex-col items-center justify-end gap-1"
              title={
                apilado
                  ? `${dd(d.dia)} ${mes(d.dia)}: ${d.nuestras ?? 0} que presentamos, ${d.n - (d.nuestras ?? 0)} sin decidir`
                  : `${dd(d.dia)} ${mes(d.dia)}: ${d.n}`
              }
            >
              {d.n > 0 && alto > 60 && <span className="text-[10px] font-semibold text-[var(--suave)] tabular-nums">{d.n}</span>}
              <div
                className="flex w-full max-w-[26px] flex-col justify-end gap-px"
                style={{ height: `${Math.max(2, Math.round((d.n / max) * (alto - (alto > 60 ? 18 : 2))))}px` }}
              >
                {d.n > (d.nuestras ?? 0) && (
                  <span
                    className="w-full rounded-t bg-[var(--gris)]"
                    style={{ flexGrow: d.n - (d.nuestras ?? 0) }}
                  />
                )}
                {(d.nuestras ?? 0) > 0 && (
                  <span className={`w-full bg-[var(--acento)] ${d.n === (d.nuestras ?? 0) ? 'rounded-t' : ''}`} style={{ flexGrow: d.nuestras }} />
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-1">
          {datos.map((d) => (
            <span key={d.dia} className="flex-1 text-center text-[9.5px] text-[var(--gris)] tabular-nums">
              {dd(d.dia)}
            </span>
          ))}
        </div>
        {apilado && (
          <p className="mt-1.5 flex items-center gap-3 text-[10px] text-[var(--gris)]">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-[var(--acento)]" /> las que presentamos
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-[var(--gris)]" /> las que vencen sin decisión
            </span>
          </p>
        )}
      </div>
    </Pieza>
  );
}

function Novedades({ nv }: { nv: Novedad }) {
  return (
    <li className="border-b border-[var(--borde-suave)] px-3 py-2 last:border-b-0">
      <Link href={`/convocatorias/${nv.proceso}`} className="line-clamp-2 text-[12.5px] font-semibold hover:underline">
        {nv.titulo}
      </Link>
      <p className="text-[10px] text-[var(--gris)]">{nv.nomenclatura}</p>
      <ul className="mt-1 space-y-0.5">
        {nv.cambios.map((c, i) => (
          <li key={i} className={`text-[11.5px] ${c.tono === 'AVISO' ? 'text-[var(--ambar)]' : c.tono === 'FECHA' ? 'text-[var(--acento)]' : 'text-[var(--suave)]'}`}>
            {c.texto}
          </li>
        ))}
        {nv.mas > 0 && <li className="text-[11px] text-[var(--gris)]">y {nv.mas} más</li>}
      </ul>
    </li>
  );
}

export function Tablero({
  datos,
  novedades,
  personas,
  hoy,
  sinRevisar,
  porRevisar,
  porAnotar,
  hrefCalendario,
}: {
  datos: Datos;
  novedades: Novedad[];
  personas: { id: string; nombre: string }[];
  hoy: string;
  sinRevisar: { total: number; proximas: number; primera: string | null };
  /** Las primeras de cada cola, para resolverlas desde acá sin cambiar de pantalla. */
  porRevisar: EnCola[];
  porAnotar: EnCola[];
  hrefCalendario: string;
}) {
  const g = (c: GrupoTablero['clave']) => datos.grupos.find((x) => x.clave === c);
  const preparacion = g('PREPARACION');
  const d = datos.dinero;


  // La sala se come el relleno del layout —py-8— para que el oscuro arranque pegado a la barra y
  // llegue al pie: si no, queda una franja blanca arriba y otra abajo.
  return (
    <div className="sala -mx-4 -mt-8 -mb-8 min-h-[calc(100vh-4rem)] px-4 pt-6 pb-8 sm:-mx-6 sm:px-6">
      <header className="mb-3 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <h1 className="text-[17px] font-semibold tracking-tight">Centro de control</h1>
          <p className="text-xs text-[var(--gris)]">
            {diaSemana(hoy)} {dd(hoy)} de {mes(hoy)} ·{' '}
            <Link href={hrefCalendario} className="text-[var(--acento)] hover:underline">
              ver el calendario
            </Link>
          </p>
        </div>
        <div className="ml-auto text-right">
          <p className="text-2xl leading-none font-semibold tracking-tight tabular-nums">{soles(d.enJuego.monto, d.moneda)}</p>
          <p className="mt-1 text-[11px] text-[var(--suave)]">
            en juego en {d.enJuego.n} {d.enJuego.n === 1 ? 'convocatoria' : 'convocatorias'}
            {d.sinResultado.n > 0 && (
              <span className="text-[var(--ambar)]">
                {' '}
                · {soles(d.sinResultado.monto, d.moneda)} esperan que alguien anote el resultado
              </span>
            )}
          </p>
        </div>
      </header>

      <div className="mb-3 grid gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
        {preparacion ? (
          <Pieza>
            <Cabecera g={preparacion} />
            {/* Una sola convocatoria ocupa el ancho entero: una rejilla de dos deja media tarjeta vacía. */}
            <div className={`grid gap-px bg-[var(--borde)] ${preparacion.filas.length > 1 ? 'sm:grid-cols-2' : ''}`}>
              {preparacion.filas.slice(0, 4).map((f) => (
                <Tarjeta key={f.proceso} f={f} personas={personas} />
              ))}
            </div>
          </Pieza>
        ) : (
          <Pieza>
            <div className="px-4 py-5">
              <p className="text-[13px] font-semibold">Nada en preparación</p>
              <p className="mt-1 text-xs text-[var(--suave)]">Ningún expediente se está armando ahora mismo.</p>
            </div>
          </Pieza>
        )}
        <Dinero d={d} />
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-3">
          <Barras
            titulo="Cierres por día"
            nota={(() => {
              const mias = datos.calendario.reduce((a, b) => a + b.nuestras, 0);
              const otras = datos.calendario.reduce((a, b) => a + (b.n - b.nuestras), 0);
              return `próximos 14 días · ${mias} ${mias === 1 ? 'propuesta a presentar' : 'propuestas a presentar'} y ${otras} ${otras === 1 ? 'convocatoria que vence' : 'convocatorias que vencen'} sin decisión`;
            })()}
            datos={datos.calendario}
            alto={110}
          />
          {g('DECIDIR') && <Lista g={g('DECIDIR')!} personas={personas} limite={5} />}
        </div>

        <div className="space-y-3">
          {sinRevisar.total > 0 && (
            <Pieza>
              <div className="flex items-center gap-2 border-b border-[var(--borde)] bg-[var(--ambar-suave)] px-3 py-1.5">
                <span className="text-base leading-none font-bold text-[var(--ambar)] tabular-nums">{sinRevisar.total}</span>
                <h2 className="text-xs font-semibold text-[var(--ambar)]">Sin revisar hoy en el SEACE</h2>
                <Link href="/convocatorias?v=acciones&a=REVISAR" className="ml-auto text-[10.5px] text-[var(--suave)] hover:text-[var(--texto)] hover:underline">
                  ver todas
                </Link>
              </div>
              <ColaSeace filas={porRevisar} total={sinRevisar.total} verTodas="/convocatorias?v=acciones&a=REVISAR" />
            </Pieza>
          )}

          <Barras
            titulo="Fechas movidas por el SEACE"
            nota={`últimos 14 días · ${datos.movimientos.reduce((a, b) => a + b.n, 0)} cambios`}
            datos={datos.movimientos}
            alto={46}
          />

          {novedades.length > 0 && (
            <Pieza>
              <div className="flex items-center gap-2 border-b border-[var(--borde)] bg-[var(--superficie-2)] px-3 py-1.5">
                <span className="text-base leading-none font-bold tabular-nums">{novedades.reduce((a, n) => a + n.cambios.length + n.mas, 0)}</span>
                <h2 className="text-xs font-semibold text-[var(--suave)]">Detectado hoy en el SEACE</h2>
              </div>
              {/* Tres a la vista y el resto a un clic: el día puede traer treinta cambios y la columna
                  no puede crecer sin fin, pero tampoco puede esconderlos. */}
              <ul>
                {novedades.slice(0, 3).map((nv) => (
                  <Novedades key={nv.proceso} nv={nv} />
                ))}
              </ul>
              {novedades.length > 3 && (
                <details className="group/nv border-t border-[var(--borde)]">
                  <summary className="cursor-pointer list-none px-3 py-1.5 text-[10.5px] text-[var(--acento)] hover:underline [&::-webkit-details-marker]:hidden">
                    <span className="group-open/nv:hidden">
                      ver las {novedades.length - 3} convocatorias restantes
                    </span>
                    <span className="hidden group-open/nv:inline">ver menos</span>
                  </summary>
                  <ul>
                    {novedades.slice(3).map((nv) => (
                      <Novedades key={nv.proceso} nv={nv} />
                    ))}
                  </ul>
                </details>
              )}
            </Pieza>
          )}

          {g('CONFIRMAR') && <Lista g={g('CONFIRMAR')!} personas={personas} limite={3} />}

          {g('VERIFICAR') && <Lista g={g('VERIFICAR')!} personas={personas} limite={3} />}

          {d.sinResultado.n > 0 && (
            <Pieza>
              <div className="flex items-center gap-2 border-b border-[var(--borde)] bg-[var(--ambar-suave)] px-3 py-1.5">
                <span className="text-base leading-none font-bold text-[var(--ambar)] tabular-nums">{d.sinResultado.n}</span>
                <h2 className="text-xs font-semibold text-[var(--ambar)]">Sin resultado anotado</h2>
                <Link
                  href="/convocatorias?v=acciones&a=RESULTADO"
                  className="ml-auto rounded bg-[var(--ambar)] px-2 py-[3px] text-[10px] font-bold tracking-wide text-[#2B2008] hover:opacity-85"
                >
                  ANOTAR EL RESULTADO →
                </Link>
              </div>
              <p className="px-3 pt-2 pb-1 text-[11px] leading-relaxed text-[var(--suave)]">
                {soles(d.sinResultado.monto, d.moneda)} que la plataforma no sabe si se ganaron. Al abrir la ficha, la extensión lee la buena pro
                y la registra.
              </p>
              <ColaSeace filas={porAnotar} total={d.sinResultado.n} verTodas="/convocatorias?v=acciones&a=RESULTADO" />
            </Pieza>
          )}
        </div>
      </div>
    </div>
  );
}
