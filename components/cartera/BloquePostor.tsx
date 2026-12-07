import { BotonEnvio } from '@/components/BotonEnvio';
import { millones } from '@/components/repositorio/ui';
import type { ResumenPostor } from '@/core/repositorio/repo';
import { agregarCandidato, estadoCandidato, experienciaExigida } from '@/app/(plataforma)/convocatorias/acciones';
import { CampoMonto } from '@/components/ui/CampoMonto';
import { FormAccion } from '@/components/FormAccion';

/** Postor de una convocatoria: valor referencial, experiencia exigida y candidatos del repositorio que la cubren. */
export function BloquePostor({
  proceso,
  p,
  empresas,
  editable,
}: {
  proceso: string;
  p: ResumenPostor;
  empresas: { id: string; nombre: string }[];
  /** En el centro de control los importes solo se leen: se corrigen en la ficha, junto a los demás. */
  editable?: boolean;
}) {
  const usadas = new Set(p.candidatos.map((c) => c.empresa_id));
  const libres = empresas.filter((e) => !usadas.has(e.id));
  const estado =
    p.alcanza === null
      ? { texto: 'Falta el valor referencial', clase: 'text-[var(--suave)]' }
      : p.candidatos.length === 0
        ? { texto: 'Sin candidatos a postor', clase: 'text-[var(--ambar)]' }
        : p.alcanza
          ? { texto: 'Cumple la experiencia exigida', clase: 'text-[var(--verde)]' }
          : { texto: `Faltan ${millones(p.falta)}`, clase: 'text-[var(--rojo)]' };
  return (
    <div className="space-y-3 border-b border-[var(--borde)] bg-[var(--fondo)]/50 px-5 py-3.5">
      <dl className="flex flex-wrap items-baseline gap-x-8 gap-y-2 text-sm">
        <div>
          <dt className="text-xs text-[var(--suave)]">Valor referencial</dt>
          <dd className="font-semibold tabular-nums text-[var(--marino)]">{millones(p.valorReferencial)}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--suave)]">Oferta mínima (90 %)</dt>
          <dd className="font-semibold tabular-nums text-[var(--marino)]">{millones(p.piso)}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--suave)]">Experiencia exigida{p.exigidaPorDefecto && p.exigida ? ' (= VR)' : ''}</dt>
          <dd>
            {editable ? (
              <details className="group">
                <summary className="cursor-pointer list-none font-semibold tabular-nums text-[var(--marino)] marker:hidden">
                  {millones(p.exigida)} <span className="text-xs font-normal text-[var(--acento)] group-open:hidden">cambiar</span>
                </summary>
                <FormAccion accion={experienciaExigida} className="mt-1 flex gap-1.5">
                  <input type="hidden" name="proceso" value={proceso} />
                  <CampoMonto name="monto" placeholder="Monto de las bases" defaultValue={p.exigidaPorDefecto ? '' : (p.exigida ?? '')} className="w-40 rounded-md border border-[var(--borde)] bg-white py-1 pr-2 text-sm" />
                  <BotonEnvio enCurso="…" className="rounded-md bg-[var(--marino)] px-2.5 py-1 text-xs font-semibold text-white">
                    Guardar
                  </BotonEnvio>
                </FormAccion>
              </details>
            ) : (
              <span className="font-semibold tabular-nums text-[var(--marino)]">{millones(p.exigida)}</span>
            )}
          </dd>
        </div>
        <div className="ml-auto text-right">
          <dt className="text-xs text-[var(--suave)]">Suma de los candidatos</dt>
          <dd className="tabular-nums">
            <span className="font-semibold text-[var(--marino)]">{millones(p.suma)}</span> <span className={`text-xs font-semibold ${estado.clase}`}>· {estado.texto}</span>
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        {p.candidatos.map((c) => (
          <span
            key={c.empresa_id}
            className={`inline-flex items-center gap-2 rounded-full border bg-white py-1 pl-3 pr-1.5 text-xs ${
              c.estado === 'CONFIRMADO' ? 'border-[var(--marino)]/40' : c.estado === 'DESCARTADO' ? 'border-[var(--borde)] opacity-50' : 'border-dashed border-[var(--borde)]'
            }`}
          >
            <a href={`/repositorio/empresas/${c.empresa_id}`} className={`max-w-[14rem] truncate font-medium text-[var(--marino)] hover:underline ${c.estado === 'DESCARTADO' ? 'line-through' : ''}`}>
              {c.empresa}
            </a>
            {c.participacion_pct != null && <span className="text-[var(--suave)]">{c.participacion_pct} %</span>}
            <span className="tabular-nums text-[var(--suave)]">{millones(c.facturacion)}</span>
            <FormAccion accion={estadoCandidato} className="flex">
              <input type="hidden" name="proceso" value={proceso} />
              <input type="hidden" name="empresa" value={c.empresa_id} />
              <input type="hidden" name="pct" value={c.participacion_pct ?? ''} />
              {c.estado !== 'CONFIRMADO' && (
                <BotonEnvio name="estado" value="CONFIRMADO" enCurso="…" className="rounded-full px-1.5 text-[var(--verde)] hover:bg-[var(--verde-suave)]">
                  <span aria-hidden>✓</span>
                  <span className="sr-only">Confirmar a {c.empresa}</span>
                </BotonEnvio>
              )}
              <BotonEnvio name="estado" value="QUITAR" enCurso="…" className="rounded-full px-1.5 text-[var(--suave)] hover:bg-[var(--fondo)] hover:text-[var(--rojo)]">
                <span aria-hidden>×</span>
                <span className="sr-only">Quitar a {c.empresa}</span>
              </BotonEnvio>
            </FormAccion>
          </span>
        ))}
        {p.sugerida ? (
          <FormAccion accion={agregarCandidato} className="inline-flex items-center gap-1.5">
            <input type="hidden" name="proceso" value={proceso} />
            <input type="hidden" name="empresa" value={p.sugerida.id} />
            <BotonEnvio
              enCurso="…"
              className="rounded-full border border-dashed border-[var(--acento)] bg-[var(--acento-suave)] px-3 py-1 text-xs font-semibold text-[var(--acento)] hover:bg-white"
            >
              + {p.sugerida.nombre} <span className="font-normal">· cliente o socio de la ficha</span>
            </BotonEnvio>
          </FormAccion>
        ) : (
          p.cliente &&
          p.candidatos.length === 0 && (
            <span className="text-xs text-[var(--suave)]">
              En la ficha figura <span className="font-medium text-[var(--marino)]">{p.cliente}</span> como cliente o socio. Para medir la experiencia de esa empresa, se registra{' '}
              <a href="/repositorio#empresas" className="text-[var(--acento)] hover:underline">
                en el repositorio
              </a>
              .
            </span>
          )
        )}
        {libres.length > 0 ? (
          <FormAccion accion={agregarCandidato} className="inline-flex items-center gap-1.5">
            <input type="hidden" name="proceso" value={proceso} />
            <select name="empresa" required defaultValue="" aria-label="Empresa candidata" className="max-w-[13rem] rounded-full border border-[var(--borde)] bg-white px-3 py-1 text-xs text-[var(--texto)]">
              <option value="" disabled>
                + Candidato a postor
              </option>
              {libres.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
            <input name="pct" inputMode="decimal" placeholder="%" aria-label="Participación en el consorcio" className="w-12 rounded-full border border-[var(--borde)] bg-white px-2 py-1 text-center text-xs" />
            <BotonEnvio enCurso="…" className="rounded-full bg-[var(--marino)] px-3 py-1 text-xs font-semibold text-white hover:bg-[var(--marino-2)]">
              Añadir
            </BotonEnvio>
          </FormAccion>
        ) : (
          empresas.length === 0 && (
            <a href="/repositorio#empresas" className="text-xs text-[var(--acento)] hover:underline">
              Registrar empresas en el repositorio para proponer postores
            </a>
          )
        )}
      </div>
    </div>
  );
}
