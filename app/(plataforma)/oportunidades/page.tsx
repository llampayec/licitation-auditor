import Link from 'next/link';
import { claseBoton } from '@/components/ui/estilos';
import { db } from '@/lib/db';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { diasHabiles, hoyLima } from '@/core/cartera/engine/deadlines';
import { bandejaOportunidades, contarBandeja, DETECTADAS, paginaDe, type FiltrosBandeja } from '@/core/postulaciones/db/consultas';
import { esVista, NOMBRE_ROL, nombreSector, POR_PAGINA, SECTORES_RADAR, VISTAS, type VistaRadar } from '@/core/postulaciones/engine/radar';
import { criterios } from '@/core/postulaciones/db/repo';
import { fechaCorta, soles } from '@/components/cartera/ui';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { BotonEnvio } from '@/components/BotonEnvio';
import { SelectAuto } from '@/components/postulaciones/SelectAuto';
import { FichaOportunidad } from '@/components/oportunidades/FichaOportunidad';
import { llevarACartera } from './acciones';
import { FormAccion } from '@/components/FormAccion';

export const dynamic = 'force-dynamic';

const CIERRE: Record<string, string> = {
  BUENA_PRO: 'Buena pro publicada', CONTRATO: 'Contrato publicado', OTORGAMIENTO_PUBLICADO: 'Buena pro publicada',
  EVALUACION_O_DESIERTO: 'En evaluación o desierta', PROPUESTAS_PRESENTADAS: 'Ofertas ya presentadas',
};


export default async function Oportunidades({ searchParams }: { searchParams: Promise<FiltrosBandeja & { id?: string; falta?: string }> }) {
  const sp = await searchParams;
  const base = db();
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  // El radar principal ya no espera acá: entra solo a la cartera (incorporacion.ts). La pestaña
  // queda sólo si alguien llega con el enlace, y la lista abre en lo que quedó fuera.
  const vista: VistaRadar = esVista(sp.vista) ? sp.vista : 'complementario';
  const filas = bandejaOportunidades(base, { ...sp, vista });
  const cuenta = contarBandeja(base, { ...sp, vista });
  const lista = criterios(base);
  const decididas = sp.estado === 'decididas';
  const vistas = VISTAS.filter((v) => v.clave !== 'radar' || vista === 'radar');
  const pagina = paginaDe(sp);
  const paginas = Math.max(1, Math.ceil(cuenta.total / POR_PAGINA));
  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, id: undefined, falta: undefined, ...extra })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/oportunidades?${s}` : '/oportunidades';
  };
  const sel = 'rounded-full border border-[var(--borde)] bg-white px-4 py-2 text-sm shadow-sm outline-none transition focus:border-[var(--acento)]';
  const yaDecididas = cuenta.enCartera + cuenta.descartadas;
  const pastilla = (activa: boolean) =>
    `rounded-lg px-3.5 py-1.5 font-medium transition ${activa ? 'bg-[var(--marino)] text-white' : 'text-[var(--suave)] hover:bg-[var(--acento-suave)]'}`;
  const numero = (activa: boolean) => (activa ? 'text-white/70' : 'text-[var(--gris)]');
  const explicacion = decididas ? 'Lo que ya está en la cartera o se descartó antes de que la cartera recibiera todo, de lo más reciente a lo más antiguo.' : VISTAS.find((v) => v.clave === vista)!.explica;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {/* Se entra desde Configuración: dejó de ser una pestaña de Convocatorias (Willy, 7/12). */}
          <Link href="/admin/configuracion" className="text-xs text-[var(--acento)] hover:underline">
            ← Configuración
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-[var(--marino)]">Registro del barrido</h1>
          <p className="mt-1 max-w-3xl text-sm text-[var(--suave)]">
            Todo lo que el barrido del SEACE vio. El radar principal entra solo a la{' '}
            <Link href="/convocatorias?v=todas&e=porevaluar" className="text-[var(--acento)] hover:underline">
              cartera
            </Link>
            ; acá queda lo demás, por si algo le interesa a GBO.
          </p>
          <p className="mt-1 max-w-3xl text-sm text-[var(--suave)]">
            {explicacion} {!decididas && 'Primero las de mayor monto.'}
          </p>
        </div>
        <Link href="/cartera/nueva?desde=oportunidades" className={claseBoton('secundario')}>
          + Registrar una licitación
        </Link>
      </div>

      {/* Cada fila sin decidir cae en una sola vista: las cuentas suman todo lo detectado y nada se calla. */}
      <nav aria-label="Vistas" className="flex flex-wrap gap-1 rounded-xl bg-white p-1 text-sm shadow-sm ring-1 ring-[var(--borde)] sm:inline-flex">
        {vistas.map((v) => {
          const activa = !decididas && vista === v.clave;
          return (
            <Link key={v.clave} href={qs({ estado: undefined, vista: v.clave === 'complementario' ? undefined : v.clave, rol: undefined, pagina: undefined })} className={pastilla(activa)} title={v.explica}>
              {v.nombre} <span className={numero(activa)}>{cuenta.vistas[v.clave]}</span>
            </Link>
          );
        })}
        <Link href={qs({ estado: 'decididas', vista: undefined, rol: undefined, pagina: undefined })} className={pastilla(decididas)}>
          En la cartera o descartadas <span className={numero(decididas)}>{yaDecididas}</span>
        </Link>
      </nav>

      <form className="flex flex-wrap items-center gap-2" method="get">
        {decididas && <input type="hidden" name="estado" value="decididas" />}
        {!decididas && vista !== 'complementario' && <input type="hidden" name="vista" value={vista} />}
        <SelectAuto name="rol" defaultValue={sp.rol ?? ''} label="Tipo" className={sel}>
          <option value="">Consultoría y obra · {cuenta.roles.CONSULTORIA + cuenta.roles.EJECUCION + cuenta.roles.OTRO}</option>
          <option value="CONSULTORIA">Consultoría · {cuenta.roles.CONSULTORIA}</option>
          <option value="EJECUCION">Obra · {cuenta.roles.EJECUCION}</option>
          {cuenta.roles.OTRO > 0 && <option value="OTRO">Otro · {cuenta.roles.OTRO}</option>}
        </SelectAuto>
        <SelectAuto name="sector" defaultValue={sp.sector ?? ''} label="Sector" className={sel}>
          <option value="">Todos los sectores</option>
          {SECTORES_RADAR.map((s) => (
            <option key={s.clave} value={s.clave}>
              {s.nombre}
            </option>
          ))}
          <option value="SIN_SECTOR">Sin sector reconocido</option>
        </SelectAuto>
        <SelectAuto name="detectada" defaultValue={sp.detectada ?? ''} label="Cuándo entró" className={sel}>
          <option value="">Detectadas en cualquier fecha</option>
          {DETECTADAS.map((d) => (
            <option key={d.clave} value={d.clave}>
              {d.nombre}
            </option>
          ))}
        </SelectAuto>
        <SelectAuto name="criterio" defaultValue={sp.criterio ?? ''} label="Criterio" className={sel}>
          <option value="">Todos los criterios</option>
          {lista.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </SelectAuto>
        <span className="text-sm text-[var(--suave)]">
          {cuenta.total === 0 ? '' : `${(pagina - 1) * POR_PAGINA + 1}–${Math.min(pagina * POR_PAGINA, cuenta.total)} de ${cuenta.total}`}
        </span>
      </form>

      {filas.length === 0 && (
        <p className="panel px-6 py-14 text-center text-sm text-[var(--suave)]">
          {decididas ? 'Todavía no hay convocatorias en la cartera ni descartadas.' : 'No hay convocatorias en esta vista con estos filtros.'}
        </p>
      )}

      <div className="space-y-3">
        {filas.map((o, i) => {
          const faltan = o.presentacion && o.presentacion >= hoy ? diasHabiles(hoy, o.presentacion, cfg.feriadosSet) : null;
          const color = faltan === null ? 'text-[var(--suave)]' : faltan <= 3 ? 'text-[var(--rojo)]' : faltan <= 7 ? 'text-[var(--ambar)]' : 'text-[var(--verde)]';
          return (
            <article key={o.id} className="panel entra relative p-5 hover:shadow-lg" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
              <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
                {/* Primero el nombre, después los metadatos y como mucho dos chips: el mismo orden que en la cartera. */}
                <div className="min-w-64 flex-1">
                  <h2 className="line-clamp-2 text-base font-semibold leading-snug text-[var(--marino)]" title={o.objeto ?? undefined}>
                    <Link href={qs({ id: o.id })} scroll={false} className="after:absolute after:inset-0 after:content-['']">
                      {tituloConvocatoria(o.objeto) ?? o.nomenclatura ?? o.ocid}
                    </Link>
                  </h2>
                  <p className="mt-1 truncate text-xs text-[var(--suave)]">
                    {[o.nomenclatura ?? o.ocid, o.entidad, o.tipo, !o.decidida_por_nombre ? null : o.estado === 'DESCARTADA' ? `La descartó ${o.decidida_por_nombre}` : o.estado === 'EN_CARTERA' ? `La llevó a la cartera ${o.decidida_por_nombre}` : null].filter(Boolean).join(' · ')}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                    {o.rol && <span className={`rounded-md px-2.5 py-0.5 ${o.rol === 'CONSULTORIA' ? 'bg-[var(--acento-suave)] text-[var(--acento)]' : 'bg-[var(--fondo)] text-[var(--texto)]'}`}>{NOMBRE_ROL[o.rol] ?? o.rol}</span>}
                    {nombreSector(o.sector) && <span className="rounded-md bg-[var(--fondo)] px-2.5 py-0.5 text-[var(--texto)]">{nombreSector(o.sector)}</span>}
                    {o.region && <span className="text-[var(--suave)]">{o.region}</span>}
                    {o.vigencia === 'POR_CONFIRMAR' && !o.senal_cierre && <span className="rounded-md bg-[var(--ambar-suave)] px-2.5 py-0.5 text-[var(--ambar)]" title="Publicada hace más de 90 días y sin señal de cierre">Vigencia por confirmar</span>}
                    {o.senal_cierre && <span className="rounded-md bg-[var(--fondo)] px-2.5 py-0.5 text-[var(--suave)]">{CIERRE[o.senal_cierre] ?? 'Cerrada'}</span>}
                    {o.estado === 'EN_CARTERA' && <span className="rounded-md bg-[var(--acento-suave)] px-2.5 py-0.5 text-[var(--acento)]">En la cartera</span>}
                    {o.estado === 'DESCARTADA' && <span className="rounded-md bg-[var(--fondo)] px-2.5 py-0.5 text-[var(--suave)]">Descartada{o.motivo_descarte ? ` · ${o.motivo_descarte}` : ''}</span>}
                  </div>
                </div>

                <div className="w-28 shrink-0">
                  <p className="text-xs text-[var(--suave)]">Presenta</p>
                  <p className={`tabular text-2xl font-semibold leading-tight ${color}`}>
                    {faltan === null ? '—' : faltan === 0 ? 'Hoy' : faltan}
                    {faltan !== null && faltan > 0 && <span className="ml-1 text-sm font-medium text-[var(--suave)]">{faltan === 1 ? 'día' : 'días'}</span>}
                  </p>
                  <p className="text-xs text-[var(--suave)]">{o.presentacion ? fechaCorta(o.presentacion) : 'Por confirmar'}</p>
                </div>
                <div className="w-40 shrink-0">
                  <p className="text-xs text-[var(--suave)]">Valor referencial</p>
                  <p className="tabular text-xl font-semibold leading-tight text-[var(--marino)]">
                    {o.valor_referencial ? soles(o.valor_referencial, o.moneda) : <span className="text-sm font-normal text-[var(--suave)]">Sin valor publicado</span>}
                  </p>
                </div>

                {o.estado === 'NUEVA' && (
                  <FormAccion accion={llevarACartera} className="relative z-10 ml-auto shrink-0">
                    <input type="hidden" name="id" value={o.id} />
                    <BotonEnvio enCurso="Llevando…" className="rounded-lg border border-[var(--borde)] bg-white px-4 py-2 text-sm font-medium text-[var(--marino)] shadow-sm hover:bg-[var(--acento-suave)]">
                      Llevar a la cartera
                    </BotonEnvio>
                  </FormAccion>
                )}
                {o.proceso_id && (
                  <Link
                    href={`/convocatorias/${o.proceso_id}`}
                    className="relative z-10 ml-auto shrink-0 rounded-lg border border-[var(--borde)] px-4 py-2 text-sm transition hover:bg-[var(--acento-suave)]"
                  >
                    Ver en la cartera
                  </Link>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {paginas > 1 && (
        <nav aria-label="Páginas" className="flex items-center justify-center gap-3 text-sm">
          {pagina > 1 ? (
            <Link href={qs({ pagina: pagina === 2 ? undefined : String(pagina - 1) })} className="rounded-lg border border-[var(--borde)] bg-white px-4 py-2 hover:bg-[var(--acento-suave)]">
              ← Anteriores
            </Link>
          ) : <span />}
          <span className="text-[var(--suave)]">Página {pagina} de {paginas}</span>
          {pagina < paginas && (
            <Link href={qs({ pagina: String(pagina + 1) })} className="rounded-lg border border-[var(--borde)] bg-white px-4 py-2 hover:bg-[var(--acento-suave)]">
              Siguientes →
            </Link>
          )}
        </nav>
      )}

      {sp.id && <FichaOportunidad id={sp.id} cerrarHref={qs({ id: undefined })} />}

      <p className="text-center text-xs text-[var(--gris)]">
        El sistema revisa el SEACE todos los días con los criterios de GBO. Las convocatorias aparecen de 1 a 2 días después de publicadas.
      </p>
    </div>
  );
}
