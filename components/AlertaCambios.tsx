import Link from 'next/link';
import { BotonEnvio } from '@/components/BotonEnvio';
import { FormAccion } from '@/components/FormAccion';
import { SonidoAlerta } from '@/components/SonidoAlerta';
import { CajaAlerta } from '@/components/CajaAlerta';
import { cerrarAlertaCambios } from '@/app/(plataforma)/acciones-centro';
import type { AlertaConvocatoria, CambioFecha } from '@/core/centro/alertas';

/**
 * El aviso de que una fecha se movió, delante de todo y en todas las pantallas.
 *
 * No se cierra tocando afuera, y la única salida que escribe el acuse es «Cerrar el aviso». Es a
 * propósito: el caso que lo originó —una presentación que se corrió del 20 al 24 y nadie se enteró
 * en cinco semanas— no se arregla con un aviso que se puede ignorar sin querer.
 *
 * La X aparta la tanda sin acusarla, para cuando son dieciocho de golpe y no es momento. No pierde
 * nada: la convocatoria sigue marcada, sigue en «Cronograma movido» del centro de control, y el
 * cartel vuelve en cuanto el SEACE mueva una fecha más. El marco y esa salida están en CajaAlerta.
 *
 * El dato es el movimiento, así que el movimiento es lo que se ve: la fecha vieja apagada, la nueva
 * entera, y debajo cuántos días se corrió. Todo lo demás —nombre, entidad, botones— va en voz baja.
 */

const ES_FECHA = /^\d{4}-\d{2}-\d{2}/;
const dia = (f: string | null): string => (!f ? '—' : ES_FECHA.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : f);

function corrimientoEnPalabras(c: CambioFecha): string | null {
  if (c.corrimiento === null || c.corrimiento === 0) return null;
  const n = Math.abs(c.corrimiento);
  return `${n} ${n === 1 ? 'día' : 'días'} ${c.corrimiento > 0 ? 'más tarde' : 'antes'}`;
}

function Movimiento({ c }: { c: CambioFecha }) {
  const corrimiento = corrimientoEnPalabras(c);
  return (
    <div>
      {/* El hito que mueve el plan se lee primero: no lleva insignia, lleva más peso. */}
      <p className={`text-[11px] tracking-wide ${c.critico ? 'font-medium text-[var(--marino)]' : 'text-[var(--suave)]'}`}>{c.nombre}</p>
      <p className="mt-1 flex items-baseline gap-2.5 text-[27px] leading-none font-light tabular-nums text-[var(--marino)]">
        <span className="text-[var(--suave)] line-through decoration-1">{dia(c.antes)}</span>
        <span aria-hidden className="text-base font-normal text-[var(--suave)]">→</span>
        <span className="font-medium">{dia(c.ahora)}</span>
      </p>
      {corrimiento && (
        <p className={`mt-1.5 text-xs ${c.critico ? 'text-[var(--ambar)]' : 'text-[var(--suave)]'}`}>{corrimiento}</p>
      )}
    </div>
  );
}

export function AlertaCambios({ alertas }: { alertas: AlertaConvocatoria[] }) {
  if (alertas.length === 0) return null;
  const ids = alertas.flatMap((a) => a.cambios.map((c) => c.historialId));
  const firma = [...ids].sort((a, b) => a - b).join('-');
  // El título cuenta fechas cuando es una sola convocatoria, y convocatorias cuando son varias:
  // «cambió una fecha» con dos fechas movidas a la vista es decirle a alguien algo que no es.
  const titulo =
    alertas.length > 1
      ? `Cambiaron fechas en ${alertas.length} convocatorias`
      : ids.length === 1
        ? 'Cambió una fecha'
        : `Cambiaron ${ids.length} fechas`;

  return (
    <CajaAlerta firma={firma}>
        <div className="flex items-baseline gap-3 px-8 pt-7 pr-20">
          <h2 id="t-alerta" className="text-[15px] font-medium text-[var(--marino)]">
            {titulo}
          </h2>
          <span className="ml-auto">
            <SonidoAlerta firma={firma} />
          </span>
        </div>

        {/* El degradado del final avisa que la lista sigue, en vez de cortar un botón contra la línea del pie.
            Sin desborde cae sobre el relleno vacío y no se ve. */}
        <ul className="max-h-[62vh] overflow-y-auto px-8 pt-6 pb-7 [mask-image:linear-gradient(to_bottom,black_calc(100%-32px),transparent)]">
          {alertas.map((a, i) => (
            <li key={a.proceso} className={i > 0 ? 'mt-7 border-t border-[var(--borde)] pt-7' : ''}>
              <p className="text-sm leading-snug font-medium text-[var(--marino)]">{a.titulo}</p>
              <p className="mt-1 truncate text-xs text-[var(--suave)]">{a.nomenclatura}</p>

              <div className="mt-5 space-y-5">
                {a.cambios.map((c) => (
                  <Movimiento key={c.historialId} c={c} />
                ))}
              </div>

              <div className="mt-6 flex items-center gap-5">
                <FormAccion accion={cerrarAlertaCambios} silencioso>
                  <input type="hidden" name="ids" value={a.cambios.map((c) => c.historialId).join(',')} />
                  <BotonEnvio
                    enCurso="…"
                    className="rounded-full border border-[var(--borde)] px-6 py-2 text-sm font-medium text-[var(--marino)] transition hover:border-[var(--marino)] hover:bg-[var(--marino)] hover:text-white"
                  >
                    Cerrar el aviso
                  </BotonEnvio>
                </FormAccion>
                <Link href={`/convocatorias/${a.proceso}`} className="text-sm text-[var(--acento)] hover:underline">
                  Abrir
                </Link>
              </div>
            </li>
          ))}
        </ul>

        <p className="border-t border-[var(--borde)] px-8 py-5 text-[11px] leading-relaxed text-[var(--suave)]">
          Queda marcada hasta que alguien confirme las fechas en el SEACE. Si lo aparta con la X sigue
          ahí, en «Cronograma movido».
        </p>
    </CajaAlerta>
  );
}
