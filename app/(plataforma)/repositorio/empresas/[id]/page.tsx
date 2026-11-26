import { notFound } from 'next/navigation';
import Link from 'next/link';
import { db } from '@/lib/db';
import { NOMBRE_ROL, empresa, facturacionDe, listarDocumentos, listarExperiencias, listarFuentes } from '@/core/repositorio/repo';
import { FormDocumento, FormEmpresa, FormExperiencia } from '@/components/repositorio/formularios';
import { EnlacePdf, Plegable, Volver, millones, soles } from '@/components/repositorio/ui';
import { BotonConfirmar } from '@/components/BotonConfirmar';
import { borrar } from '../../acciones';
import { FormAccion } from '@/components/FormAccion';

export const dynamic = 'force-dynamic';

export default async function FichaEmpresa({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const base = db();
  const e = empresa(base, id);
  if (!e) notFound();
  const contratos = listarExperiencias(base, { empresa: id });
  const docs = listarDocumentos(base, { empresa: id });
  const total = facturacionDe(base, id);
  const postulaciones = base
    .prepare(
      `SELECT c.proceso_id, c.participacion_pct, c.estado, p.nomenclatura, p.entidad FROM candidatos_postor c JOIN procesos p ON p.id = c.proceso_id WHERE c.empresa_id = ? ORDER BY p.id DESC`,
    )
    .all(id) as { proceso_id: string; participacion_pct: number | null; estado: string; nomenclatura: string | null; entidad: string | null }[];

  return (
    <div className="space-y-6">
      <Volver href="/repositorio#empresas">Empresas</Volver>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-[var(--suave)]">{NOMBRE_ROL[e.rol]}{e.ruc ? ` · RUC ${e.ruc}` : ''}{e.pais ? ` · ${e.pais}` : ''}</p>
          <h1 className="mt-1 text-2xl font-semibold leading-tight text-[var(--marino)]">{e.nombre}</h1>
          {e.representante && <p className="mt-1 text-sm text-[var(--suave)]">Representante: {e.representante}</p>}
        </div>
        <div className="text-right">
          <p className="text-3xl font-bold tabular-nums text-[var(--marino)]">{millones(total)}</p>
          <p className="text-xs text-[var(--suave)]">facturación acreditable en soles</p>
        </div>
      </header>
      {(e.domicilio || e.notas) && (
        <div className="panel space-y-1 px-5 py-4 text-sm">
          {e.domicilio && <p><span className="text-[var(--suave)]">Domicilio:</span> {e.domicilio}</p>}
          {e.notas && <p className="text-[var(--suave)]">{e.notas}</p>}
        </div>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold text-[var(--marino)]">Contratos <span className="font-normal text-[var(--suave)]">{contratos.length}</span></h2>
        <ul className="panel divide-y divide-[var(--borde)]">
          {contratos.length === 0 && <li className="px-5 py-4 text-sm text-[var(--suave)]">Aún no hay contratos. Sin ellos, el Centro de control no puede calcular si la empresa cubre la experiencia exigida.</li>}
          {contratos.map((x) => (
            <li key={x.id} className="flex flex-wrap items-start gap-x-6 gap-y-1 px-5 py-3.5 text-sm">
              <div className="min-w-0 flex-1 basis-80">
                <p className="font-medium text-[var(--marino)]">{x.objeto}</p>
                <p className="text-xs text-[var(--suave)]">
                  {[x.contratante, x.sustento, x.fecha_inicio ? `desde ${x.fecha_inicio.split('-').reverse().join('/')}` : null].filter(Boolean).join(' · ')}
                </p>
                {x.notas && <p className="mt-1 text-xs text-[var(--suave)]">{x.notas}</p>}
              </div>
              <div className="text-right">
                <p className="font-semibold tabular-nums">{soles(x.acreditable, x.moneda ?? 'PEN')}</p>
                {x.participacion_pct != null && x.participacion_pct !== 100 && <p className="text-xs text-[var(--suave)]">{x.participacion_pct} % de {soles(x.monto, x.moneda ?? 'PEN')}</p>}
              </div>
              <FormAccion accion={borrar} className="self-center">
                <input type="hidden" name="tabla" value="rep_experiencias" />
                <input type="hidden" name="id" value={x.id} />
                <BotonConfirmar mensaje="¿Quitar este contrato del repositorio?" className="text-xs text-[var(--suave)] hover:text-[var(--rojo)]">Quitar</BotonConfirmar>
              </FormAccion>
            </li>
          ))}
        </ul>
        <div className="mt-3">
          <Plegable titulo="Añadir contrato">
            <FormExperiencia empresaId={id} />
          </Plegable>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-[var(--marino)]">Documentos <span className="font-normal text-[var(--suave)]">{docs.length}</span></h2>
        <ul className="panel divide-y divide-[var(--borde)]">
          {docs.length === 0 && <li className="px-5 py-4 text-sm text-[var(--suave)]">Sin documentos.</li>}
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-baseline gap-x-4 px-5 py-2.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="text-[var(--marino)]">{d.titulo}</span>
                <span className="text-xs text-[var(--suave)]"> · {d.tipo}{d.vigencia_hasta ? ` · vigente hasta ${d.vigencia_hasta.split('-').reverse().join('/')}` : ''}</span>
              </span>
              <span className="text-xs"><EnlacePdf fuente={d.fuente_id} desde={d.pagina_desde} hasta={d.pagina_hasta} /></span>
            </li>
          ))}
        </ul>
        <div className="mt-3">
          <Plegable titulo="Añadir documento">
            <FormDocumento empresaId={id} fuentes={listarFuentes(base)} />
          </Plegable>
        </div>
      </section>

      {postulaciones.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-[var(--marino)]">Candidata a postor en</h2>
          <ul className="panel divide-y divide-[var(--borde)]">
            {postulaciones.map((p) => (
              <li key={p.proceso_id} className="flex items-baseline gap-4 px-5 py-2.5 text-sm">
                <Link href={`/convocatorias/${p.proceso_id}`} className="min-w-0 flex-1 truncate text-[var(--marino)] hover:underline">{p.nomenclatura ?? p.entidad}</Link>
                <span className="text-xs text-[var(--suave)]">{p.participacion_pct != null ? `${p.participacion_pct} %` : ''} · {p.estado === 'CONFIRMADO' ? 'confirmada' : p.estado === 'DESCARTADO' ? 'descartada' : 'por confirmar'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Plegable titulo="Editar datos de la empresa">
        <FormEmpresa e={e} />
        <FormAccion accion={borrar} className="mt-4 border-t border-[var(--borde)] pt-4">
          <input type="hidden" name="tabla" value="rep_empresas" />
          <input type="hidden" name="id" value={e.id} />
          <input type="hidden" name="volver" value="/repositorio#empresas" />
          <BotonConfirmar mensaje="¿Eliminar la empresa con todos sus contratos? Los documentos quedan sin titular." className="text-sm text-[var(--rojo)] hover:underline">Eliminar empresa</BotonConfirmar>
        </FormAccion>
      </Plegable>
    </div>
  );
}
