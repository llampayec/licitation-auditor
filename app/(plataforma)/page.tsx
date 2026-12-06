import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { requerirSesion } from '@/auth';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { dia, diaLargo, fechaHora, relativo } from '@/core/formato/fecha';
import { desdeCuando, tieneMarca } from '@/core/centro/novedades';
import { hayQueHacer, queCambio, resumen, vencePronto, type Pendiente, type Tramo, type Vence } from '@/core/centro/inicio';
import { ultimaBusqueda } from '@/core/postulaciones/engine/diaria';
import { enlaceSeace, soles } from '@/components/cartera/ui';
import { FormAccion, MensajeAccion } from '@/components/FormAccion';
import { BotonEnvio } from '@/components/BotonEnvio';
import { AlVolver } from '@/components/centro/AlVolver';
import { marcarNovedadesVistas } from './acciones-centro';

export const dynamic = 'force-dynamic';

/**
 * Centro de control: qué vence pronto, qué hay que hacer y qué cambió. Nada más.
 * El porqué de cada regla está en `core/centro/inicio.ts`.
 */

const NOMBRE_TIPO: Record<Vence['tipo'], string> = {
  PRESENTACION: 'Presentación',
  BUENA_PRO: 'Buena pro',
  INTEGRACION: 'Bases integradas',
  CONSULTAS: 'Fin de consultas',
};
const NOMBRE_TRAMO: Record<Tramo, string> = { HOY: 'Hoy', SEMANA: 'Esta semana', PROXIMA: 'La semana siguiente' };
const TONO: Record<Pendiente['tono'], string> = {
  ROJO: 'bg-[var(--rojo-suave)] text-[var(--rojo)]',
  AMBAR: 'bg-[var(--ambar-suave)] text-[var(--ambar)]',
  AZUL: 'bg-[var(--acento-suave)] text-[var(--acento)]',
  NEUTRO: 'bg-[var(--fondo)] text-[var(--suave)]',
};
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const millones = (v: number) => (v >= 1_000_000 ? `S/ ${(v / 1_000_000).toFixed(1)} millones` : soles(v));

function Seccion({ id, titulo, cuenta, children, lado }: { id?: string; titulo: string; cuenta?: string; children: React.ReactNode; lado?: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 rounded-[var(--radio)] border border-[var(--borde)] bg-[var(--superficie)] shadow-[var(--sombra)]">
      <header className="flex items-baseline gap-3 border-b border-[var(--borde)] px-5 py-3">
        <h2 className="text-base font-semibold text-[var(--marino)]">{titulo}</h2>
        {cuenta && <span className="text-xs text-[var(--suave)]">{cuenta}</span>}
        {lado && <div className="ml-auto">{lado}</div>}
      </header>
      {children}
    </section>
  );
}

function FilaVence({ f, hoy }: { f: Vence; hoy: string }) {
  return (
    <li className="flex items-center gap-3 px-5 py-2">
      <div className="w-24 shrink-0">
        <div className={`text-sm font-semibold tabular-nums ${f.dias <= 3 ? 'text-[var(--rojo)]' : 'text-[var(--texto)]'}`}>{dia(f.fecha)}</div>
        <div className="text-[11px] text-[var(--suave)]">{relativo(f.fecha, hoy)}{f.hora ? ` · ${f.hora.slice(0, 5)}` : ''}</div>
      </div>
      <div className="min-w-0 flex-1">
        <Link href={f.href} className="block truncate text-sm hover:underline" title={f.titulo}>
          <span className="font-medium">{NOMBRE_TIPO[f.tipo]}</span> · {f.titulo}
        </Link>
        <div className="truncate text-[11px] text-[var(--suave)]">
          {[f.nomenclatura, f.entidad].filter(Boolean).join(' · ')}
          {!f.confirmada && <span className="text-[var(--ambar)]"> · fecha por confirmar en el SEACE</span>}
        </div>
      </div>
      <span className="w-28 shrink-0 text-right text-sm tabular-nums">{f.monto ? soles(f.monto, f.moneda) : <span className="text-[var(--gris)]">Sin monto</span>}</span>
      <span className={`w-24 shrink-0 rounded-full px-2 py-0.5 text-center text-[11px] font-medium ${f.nuestra ? 'bg-[var(--verde-suave)] text-[var(--verde)]' : TONO.NEUTRO}`}>
        {f.nuestra ? 'Postulamos' : f.origen === 'RADAR' ? 'Del radar' : 'Sin decidir'}
      </span>
    </li>
  );
}

function Grupo({ g }: { g: Pendiente }) {
  return (
    <div className="border-b border-[var(--borde)] px-5 py-3 last:border-b-0">
      <div className="flex items-baseline gap-2">
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${TONO[g.tono]}`}>{g.total}</span>
        <h3 className="text-sm font-semibold">{g.verbo}</h3>
        <span className="text-xs text-[var(--suave)]">{g.nombre}</span>
        {g.total > g.filas.length && (
          <Link href={g.href} className="ml-auto text-xs text-[var(--acento)] hover:underline">
            Ver las {g.total}
          </Link>
        )}
      </div>
      {g.nota && <p className="mt-0.5 text-[11px] text-[var(--suave)]">{g.nota}</p>}
      <ul className="mt-1.5">
        {g.filas.map((f) => (
          <li key={f.clave} className="flex items-center gap-3 py-1">
            <span className="w-14 shrink-0 text-xs tabular-nums text-[var(--suave)]">{f.fecha ? dia(f.fecha) : 'Sin fecha'}</span>
            <div className="min-w-0 flex-1">
              <Link href={f.href} className="block truncate text-sm hover:underline" title={f.titulo}>{f.titulo}</Link>
              {f.detalle && <div className="truncate text-[11px] text-[var(--suave)]">Falta: {f.detalle}</div>}
            </div>
            <span className="w-28 shrink-0 text-right text-xs tabular-nums text-[var(--suave)]">{f.monto ? soles(f.monto, f.moneda) : 'Sin monto'}</span>
            {f.seace && f.nomenclatura ? (
              <a href={enlaceSeace(f.nomenclatura)} target="_blank" rel="noopener noreferrer" className="w-16 shrink-0 text-right text-xs text-[var(--acento)] hover:underline">
                SEACE ↗
              </a>
            ) : (
              <span className="w-16 shrink-0" />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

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

  const tramos = (['HOY', 'SEMANA', 'PROXIMA'] as Tramo[]).map((t) => ({ t, filas: vence.filas.filter((f) => f.tramo === t) })).filter((x) => x.filas.length > 0);
  const pendientes = hacer.grupos.filter((g) => g.clave !== 'FICHAS').reduce((s, g) => s + g.total, 0);
  const hayCambios = cambio.convocatorias.length > 0 || cambio.radarNuevas.total > 0 || cambio.radarCerradas > 0 || cambio.desdeExcel > 0;

  return (
    <div className="space-y-5">
      <AlVolver />
      <header>
        <h1 className="text-2xl font-semibold text-[var(--marino)]">Centro de control</h1>
        <p className="mt-1 text-sm text-[var(--suave)]">
          {diaLargo(hoy)} · {plural(vence.filas.length, 'fecha', 'fechas')} en los próximos 14 días · {plural(pendientes, 'pendiente', 'pendientes')} ·{' '}
          {plural(r.enJuego.n, 'propuesta', 'propuestas')} en juego por {millones(r.enJuego.monto)} ·{' '}
          <Link href="/oportunidades" className="text-[var(--acento)] hover:underline">
            {r.radar.total} en el radar principal ({r.radar.consultoria} de consultoría)
          </Link>
        </p>
      </header>

      <Seccion titulo="Vence pronto" cuenta="Próximos 14 días">
        {tramos.length === 0 && <p className="px-5 py-4 text-sm text-[var(--suave)]">Ninguna fecha conocida en los próximos 14 días.</p>}
        {tramos.map(({ t, filas }) => (
          <div key={t}>
            <div className="bg-[var(--fondo)] px-5 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--suave)]">
              {NOMBRE_TRAMO[t]} · {filas.length}
            </div>
            <ul className="divide-y divide-[var(--borde)]">
              {filas.map((f) => <FilaVence key={f.clave} f={f} hoy={hoy} />)}
            </ul>
          </div>
        ))}
        <footer className="space-y-0.5 border-t border-[var(--borde)] px-5 py-2.5 text-xs text-[var(--suave)]">
          <p className="font-medium text-[var(--texto)]">Lo que esta lista no puede mostrar</p>
          {vence.sinPresentacion > 0 && (
            <p>
              {plural(vence.sinPresentacion, 'convocatoria activa', 'convocatorias activas')} sin fecha de presentación.
            </p>
          )}
          {vence.sinBuenaPro > 0 && <p>{plural(vence.sinBuenaPro, 'propuesta presentada', 'propuestas presentadas')} sin fecha de buena pro.</p>}
          {vence.oxiSinFecha > 0 && <p>{plural(vence.oxiSinFecha, 'proceso de Obras por Impuestos', 'procesos de Obras por Impuestos')} del radar sin fecha de presentación: no tienen ficha en el SEACE que la dé.</p>}
          {vence.radarSinFecha > 0 && (
            <p>
              <Link href="/oportunidades/fichas" className="text-[var(--acento)] hover:underline">{plural(vence.radarSinFecha, 'convocatoria del radar', 'convocatorias del radar')}</Link> sin fecha de presentación: se sabe al leer la ficha en el SEACE.
            </p>
          )}
        </footer>
      </Seccion>

      <Seccion titulo="Hay que hacer" cuenta={plural(pendientes, 'pendiente', 'pendientes')}>
        {hacer.grupos.length === 0 && <p className="px-5 py-4 text-sm text-[var(--suave)]">Nada pendiente.</p>}
        {hacer.grupos.map((g) => <Grupo key={g.clave} g={g} />)}
        {hacer.vencidasViejas > 0 && (
          <p className="border-t border-[var(--borde)] px-5 py-2.5 text-xs text-[var(--suave)]">
            Además, {plural(hacer.vencidasViejas, 'convocatoria venció', 'convocatorias vencieron')} hace más de una semana sin decisión. Ya no piden nada.{' '}
            <Link href="/convocatorias?v=todas&e=cerradas" className="text-[var(--acento)] hover:underline">Están en la cartera entre las cerradas</Link>, con el rótulo «Plazo vencido», junto a las vencidas esta semana y a las que cerró el SEACE.
          </p>
        )}
        {hacer.enSuspenso.length > 0 && (
          <div className="border-t border-[var(--borde)] px-5 py-2.5">
            <p className="text-xs text-[var(--suave)]">
              {plural(hacer.enSuspenso.length, 'convocatoria está elevada', 'convocatorias están elevadas')} al OECE y sin pronunciamiento. El plazo está en suspenso: no vencieron ni piden nada todavía.
            </p>
            <ul className="mt-1">
              {hacer.enSuspenso.map((f) => (
                <li key={f.clave} className="flex items-center gap-3 py-0.5 text-xs">
                  <Link href={f.href} className="min-w-0 flex-1 truncate hover:underline" title={f.titulo}>{f.titulo}</Link>
                  <span className="shrink-0 text-[var(--suave)]">{f.detalle}</span>
                  <span className="w-28 shrink-0 text-right tabular-nums text-[var(--suave)]">{f.monto ? soles(f.monto, f.moneda) : 'Sin monto'}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Seccion>

      <Seccion
        id="cambios"
        titulo={marco ? 'Cambió desde que usted miró' : 'Cambió en la última semana'}
        cuenta={marco ? `Desde el ${fechaHora(desde)}` : 'Todavía no marcó nada como visto'}
        lado={
          hayCambios && (
            <FormAccion accion={marcarNovedadesVistas} silencioso className="flex items-center gap-2">
              <MensajeAccion className="text-xs" />
              <BotonEnvio enCurso="Marcando…" className="rounded-lg border border-[var(--borde)] px-3 py-1 text-xs font-medium hover:bg-[var(--fondo)]">Marcar visto</BotonEnvio>
            </FormAccion>
          )
        }
      >
        {!hayCambios && <p className="px-5 py-4 text-sm text-[var(--suave)]">{marco ? 'Nada cambió desde la última vez.' : 'Nada cambió en la última semana.'}</p>}
        <ul className="divide-y divide-[var(--borde)]">
          {cambio.convocatorias.map((c) => (
            <li key={c.proceso} className="px-5 py-2">
              <Link href={`/convocatorias/${c.proceso}`} className="block truncate text-sm font-medium hover:underline" title={c.titulo}>{c.titulo}</Link>
              <ul className="mt-0.5 space-y-0.5">
                {c.lineas.map((l, i) => (
                  <li key={i} className={`text-xs ${l.tono === 'FECHA' ? 'font-medium text-[var(--rojo)]' : l.tono === 'AVISO' ? 'text-[var(--ambar)]' : 'text-[var(--suave)]'}`}>
                    {l.texto}
                  </li>
                ))}
                {c.mas > 0 && <li className="text-[11px] text-[var(--gris)]">y {plural(c.mas, 'cambio más', 'cambios más')} en la ficha</li>}
                {c.accionesAnteriores > 0 && <li className="text-[11px] text-[var(--gris)]">La ficha trajo además {plural(c.accionesAnteriores, 'acción anterior', 'acciones anteriores')} del SEACE.</li>}
              </ul>
            </li>
          ))}
        </ul>
        {(cambio.masConvocatorias > 0 || cambio.radarNuevas.total > 0 || cambio.radarCerradas > 0 || cambio.desdeExcel > 0) && (
          <div className="space-y-1 border-t border-[var(--borde)] px-5 py-2.5 text-xs text-[var(--suave)]">
            {cambio.masConvocatorias > 0 && <p>Y {plural(cambio.masConvocatorias, 'convocatoria más', 'convocatorias más')} con cambios.</p>}
            {cambio.desdeExcel > 0 && <p>{plural(cambio.desdeExcel, 'fecha cambió', 'fechas cambiaron')} sólo porque se volvió a importar el Excel de GBO. No se listan: las escribió GBO.</p>}
            {cambio.radarNuevas.total > 0 && (
              <p>
                <Link href="/oportunidades" className="text-[var(--acento)] hover:underline">{plural(cambio.radarNuevas.total, 'convocatoria nueva', 'convocatorias nuevas')} en el radar principal</Link>
                {cambio.radarNuevas.filas[0]?.monto ? `. La mayor, de ${soles(cambio.radarNuevas.filas[0].monto, cambio.radarNuevas.filas[0].moneda)}.` : '.'}
              </p>
            )}
            {cambio.radarCerradas > 0 && <p>{plural(cambio.radarCerradas, 'convocatoria que ya estaba en el radar principal muestra', 'convocatorias que ya estaban en el radar principal muestran')} ahora señal de cierre.</p>}
          </div>
        )}
      </Seccion>

      <p className="text-xs text-[var(--gris)]">
        {!ultima && 'Todavía no se corrió ninguna búsqueda.'}
        {ultima && (
          <>
            Última búsqueda: {fechaHora(ultima.en)}. SEACE (datos abiertos): {ultima.seace.error ? `falló: ${ultima.seace.error}` : `${plural(ultima.seace.nuevas, 'nueva', 'nuevas')}`}. Obras por Impuestos:{' '}
            {ultima.oxi.omitida ? `no se buscó. ${ultima.oxi.omitida}` : ultima.oxi.error ? `falló: ${ultima.oxi.error}` : `${plural(ultima.oxi.nuevas, 'nueva', 'nuevas')}.`}
          </>
        )}
      </p>
    </div>
  );
}
