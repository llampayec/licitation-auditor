import Link from 'next/link';
import type { Instrumentos, TareaDeHoy } from '@/core/centro/hoy';
import type { Faltante } from '@/core/cartera/faltantes';
import { SelectorResponsable } from '@/components/centro/SelectorResponsable';
import { enlaceSeace, soles } from '@/components/cartera/ui';

/**
 * La cabina: los instrumentos arriba y la tabla de trabajo abajo.
 *
 * Está pensada como el tablero de quien pilotea, no como una página para leer. De ahí las tres
 * decisiones que la gobiernan. Los seis números de arriba ocupan siempre el mismo lugar, aunque la
 * lista de abajo cambie entera, para que el ojo aprenda dónde mirar y después solo verifique. Las
 * columnas están alineadas, que es lo único que permite barrer «responsable» hacia abajo y ver seis
 * «sin asignar» sin leer una sola convocatoria. Y lo que falta se muestra en fichas de una o dos
 * palabras, porque a esta velocidad no se lee: se reconoce. La frase entera vive en la página de la
 * convocatoria, que es donde alguien se sienta a trabajar.
 */

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

function fecha(f: string, hoy: string, vencida: boolean): { grande: string; chico: string } {
  const d = new Date(`${f}T00:00:00Z`);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  // Una fecha pasada necesita su mes, y su año si no es este: «jue 21» a secas hacía parecer de
  // esta semana algo que venció el año pasado.
  if (vencida) {
    const otroAnio = f.slice(0, 4) !== hoy.slice(0, 4);
    return { grande: `${dd} ${MES[d.getUTCMonth()] ?? ''}`, chico: otroAnio ? `venció en ${f.slice(0, 4)}` : 'venció' };
  }
  if (f === hoy) return { grande: 'HOY', chico: `${DIA[d.getUTCDay()]} ${dd}` };
  const mismoMes = f.slice(0, 7) === hoy.slice(0, 7);
  return { grande: `${DIA[d.getUTCDay()]} ${dd}`, chico: mismoMes ? '' : (MES[d.getUTCMonth()] ?? '') };
}

function Instrumento({ n, de, tono = 'normal', href }: { n: string; de: string; tono?: 'normal' | 'alerta' | 'aviso'; href?: string }) {
  const color = tono === 'alerta' ? 'text-[var(--rojo)]' : tono === 'aviso' ? 'text-[var(--ambar)]' : 'text-[var(--marino)]';
  const cuerpo = (
    <>
      <p className={`text-[23px] leading-none font-semibold tracking-tight tabular-nums ${color}`}>{n}</p>
      <p className="mt-1 text-[11.5px] leading-tight text-[var(--suave)]">{de}</p>
    </>
  );
  return (
    <div className="border-l border-[var(--borde)] px-4 py-2.5 first:border-l-0">
      {href ? (
        <Link href={href} className="block hover:opacity-70">
          {cuerpo}
        </Link>
      ) : (
        cuerpo
      )}
    </div>
  );
}

function Ficha({ f }: { f: Faltante }) {
  const tono = f.bloquea ? 'bg-[var(--ambar-suave)] text-[var(--ambar)]' : 'bg-[var(--fondo)] text-[var(--suave)]';
  return <span className={`mr-1.5 inline-block rounded-[5px] px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${tono}`}>{f.token}</span>;
}

export function Cabina({
  tareas,
  mas,
  instrumentos: i,
  dinero,
  oportunidades,
  hoy,
  personas,
}: {
  tareas: TareaDeHoy[];
  mas: number;
  instrumentos: Instrumentos;
  dinero: string;
  oportunidades: number;
  hoy: string;
  personas: { id: string; nombre: string }[];
}) {
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-[var(--borde)] bg-white sm:grid-cols-3 lg:grid-cols-6">
        <Instrumento n={String(i.presentanHoy)} de="se presenta hoy" tono={i.presentanHoy > 0 ? 'alerta' : 'normal'} />
        <Instrumento n={String(i.enSieteDias)} de="se presentan en 7 días" tono={i.enSieteDias > 0 ? 'aviso' : 'normal'} />
        <Instrumento n={String(i.sinRevisar)} de="sin revisar hoy en el SEACE" tono={i.sinRevisar > 0 ? 'alerta' : 'normal'} />
        <Instrumento n={String(i.sinResponsable)} de="sin responsable" tono={i.sinResponsable > 0 ? 'aviso' : 'normal'} />
        <Instrumento n={dinero} de="postulado, sin resolver" />
        <Instrumento n={String(oportunidades)} de="oportunidades sin decidir" href="/oportunidades" />
      </div>

      <section aria-labelledby="t-hacer" className="overflow-hidden rounded-xl border border-[var(--borde)] bg-white">
        <div className="flex flex-wrap items-baseline gap-x-3 border-b border-[var(--borde)] bg-[#FBFCFE] px-3.5 py-2">
          <h2 id="t-hacer" className="text-[12.5px] font-semibold text-[var(--marino)]">
            Qué hacer
          </h2>
          <p className="text-[11.5px] text-[var(--gris)]">
            {i.activas} {i.activas === 1 ? 'convocatoria activa' : 'convocatorias activas'}
          </p>
          <Link href="/convocatorias" className="ml-auto text-[11.5px] text-[var(--acento)] hover:underline">
            Ver la cartera
          </Link>
        </div>

        {tareas.length === 0 ? (
          <div className="px-3.5 py-10 text-center">
            <p className="font-semibold text-[var(--marino)]">Ninguna convocatoria pide nada ahora mismo.</p>
            <p className="mx-auto mt-1 max-w-[56ch] text-sm text-[var(--suave)]">
              {i.sinRevisar > 0
                ? `Lo que conviene adelantar: hay ${i.sinRevisar} ${i.sinRevisar === 1 ? 'ficha' : 'fichas'} sin revisar hoy en el SEACE.`
                : 'Todo lo activo está al día y con su cronograma verificado.'}
            </p>
          </div>
        ) : (
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-[var(--borde)] text-left text-[10.5px] font-semibold text-[var(--gris)]">
                <th className="px-3 py-1.5 whitespace-nowrap">Presenta</th>
                <th className="px-3 py-1.5">Convocatoria</th>
                <th className="w-28 px-3 py-1.5">Responsable</th>
                <th className="px-3 py-1.5">Qué le falta</th>
                <th className="px-3 py-1.5" />
              </tr>
            </thead>
            <tbody>
              {tareas.map((t) => {
                const urgente = t.vencida || t.presentacion === hoy;
                const cerca = !urgente && t.faltan !== null && t.faltan <= 3;
                const f = t.presentacion ? fecha(t.presentacion, hoy, t.vencida) : null;
                const v = t.veredicto;
                const externo = v.siguiente?.clave === 'REVISAR_SEACE' || v.siguiente?.clave === 'VERIFICAR_VENCIDA';
                return (
                  <tr key={t.proceso} className={`border-b border-[#F1F5FA] last:border-b-0 ${urgente ? 'bg-[#FFFBFA]' : ''}`}>
                    <td className="px-3 py-2 align-middle whitespace-nowrap">
                      <p className={`text-[13.5px] font-semibold ${urgente ? 'text-[var(--rojo)]' : cerca ? 'text-[var(--ambar)]' : 'text-[var(--marino)]'}`}>
                        {f?.grande ?? '—'}
                      </p>
                      <p className={`text-[11px] ${urgente ? 'text-[var(--rojo)]' : 'text-[var(--suave)]'}`}>
                        {t.vencida ? (f?.chico ?? 'venció') : t.faltan !== null ? `${t.faltan} ${t.faltan === 1 ? 'día' : 'días'}` : (f?.chico ?? '')}
                      </p>
                    </td>
                    <td className="min-w-0 px-3 py-2 align-middle">
                      <Link href={`/convocatorias/${t.proceso}`} className="block max-w-[34rem] truncate text-[13.5px] font-semibold text-[var(--marino)] hover:underline">
                        {t.titulo}
                      </Link>
                      <p className="max-w-[34rem] truncate text-[11px] text-[var(--gris)]">
                        {[t.nomenclatura, t.entidad, t.valorReferencial ? soles(t.valorReferencial, t.moneda) : null].filter(Boolean).join(' · ')}
                      </p>
                    </td>
                    <td className="px-3 py-2 align-middle">
                      <SelectorResponsable proceso={t.proceso} actual={t.responsableId} personas={personas} />
                    </td>
                    <td className="px-3 py-2 align-middle">
                      {v.enSuspenso ? (
                        <span className="rounded-[5px] bg-[var(--rojo-suave)] px-2 py-0.5 text-[11px] font-semibold text-[var(--rojo)]">En suspenso</span>
                      ) : v.listo ? (
                        <span className="rounded-[5px] bg-[var(--verde-suave)] px-2 py-0.5 text-[11px] font-semibold text-[var(--verde)]">Lista para presentar</span>
                      ) : (
                        v.faltantes.slice(0, 3).map((x) => <Ficha key={x.clave} f={x} />)
                      )}
                    </td>
                    <td className="px-3 py-2 text-right align-middle whitespace-nowrap">
                      {v.siguiente && !externo && (
                        <Link
                          href={`/convocatorias/${t.proceso}`}
                          className="inline-block rounded-md bg-[var(--marino)] px-3 py-1.5 text-[12px] font-medium text-white hover:opacity-90"
                        >
                          {v.siguiente.clave === 'DECIDIR' ? 'Decidir' : v.siguiente.clave === 'RESPONSABLE' ? 'Asignar' : 'Abrir'}
                        </Link>
                      )}
                      {(!v.siguiente || externo) && (
                        <a
                          href={externo ? enlaceSeace(t.nomenclatura) : `/convocatorias/${t.proceso}`}
                          target={externo ? '_blank' : undefined}
                          rel={externo ? 'noreferrer' : undefined}
                          className="inline-block rounded-md border border-[#D7DFEA] bg-white px-3 py-1.5 text-[12px] font-medium text-[var(--marino)] hover:bg-[var(--fondo)]"
                        >
                          {externo ? 'Revisar' : 'Abrir'}
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {mas > 0 && (
          <p className="border-t border-[var(--borde)] px-3.5 py-2 text-[11.5px] text-[var(--gris)]">
            Otras {mas} convocatorias activas piden algo.{' '}
            <Link href="/convocatorias" className="text-[var(--acento)] hover:underline">
              Verlas en la cartera
            </Link>
          </p>
        )}
      </section>
    </div>
  );
}
