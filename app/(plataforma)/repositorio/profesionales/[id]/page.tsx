import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { aniosDe, listarDocumentos, listarExperiencias, listarFuentes, profesional } from '@/core/repositorio/repo';
import { FormDocumento, FormExperiencia, FormProfesional } from '@/components/repositorio/formularios';
import { EnlacePdf, Plegable, Volver } from '@/components/repositorio/ui';
import { BotonConfirmar } from '@/components/BotonConfirmar';
import { borrar } from '../../acciones';
import { FormAccion } from '@/components/FormAccion';

export const dynamic = 'force-dynamic';

const f = (s: string | null) => (s ? s.split('-').reverse().join('/') : '…');

export default async function FichaProfesional({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const base = db();
  const p = profesional(base, id);
  if (!p) notFound();
  const cargos = listarExperiencias(base, { profesional: id });
  const docs = listarDocumentos(base, { profesional: id });
  const anios = aniosDe(base, id);
  const incompletos = cargos.filter((c) => !c.fecha_inicio || !c.fecha_fin).length;

  return (
    <div className="space-y-6">
      <Volver href="/repositorio#personal">Profesionales</Volver>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-[var(--suave)]">{[p.profesion, p.colegiatura].filter(Boolean).join(' · ') || 'Profesión por registrar'}</p>
          <h1 className="mt-1 text-2xl font-semibold leading-tight text-[var(--marino)]">{p.nombres}</h1>
          {p.especialidad && <p className="mt-1 text-sm text-[var(--suave)]">{p.especialidad}</p>}
        </div>
        <div className="text-right">
          {anios ? (
            <>
              <p className="text-3xl font-bold tabular-nums text-[var(--marino)]">
                {anios.toLocaleString('es-PE')} <span className="text-base font-semibold">años</span>
              </p>
              <p className="text-xs text-[var(--suave)]">sin contar dos veces los periodos que se cruzan</p>
            </>
          ) : (
            <p className="text-sm text-[var(--ambar)]">Faltan periodos completos para calcular los años</p>
          )}
        </div>
      </header>
      {p.notas && <p className="panel px-5 py-3 text-sm text-[var(--suave)]">{p.notas}</p>}

      <section>
        <h2 className="mb-2 flex flex-wrap items-baseline gap-2 text-sm font-semibold text-[var(--marino)]">
          Experiencia <span className="font-normal text-[var(--suave)]">{cargos.length}</span>
          {incompletos > 0 && <span className="text-xs font-normal text-[var(--ambar)]">{incompletos} sin periodo completo: no suman a los años</span>}
        </h2>
        <ol className="panel divide-y divide-[var(--borde)]">
          {cargos.length === 0 && <li className="px-5 py-4 text-sm text-[var(--suave)]">Aún no hay cargos registrados.</li>}
          {cargos.map((x) => (
            <li key={x.id} className="grid gap-x-6 gap-y-1 px-5 py-3.5 text-sm sm:grid-cols-[9.5rem_minmax(0,1fr)_auto]">
              <span className={`text-xs tabular-nums ${x.fecha_inicio && x.fecha_fin ? 'text-[var(--suave)]' : 'text-[var(--ambar)]'}`}>
                {x.fecha_inicio || x.fecha_fin ? `${f(x.fecha_inicio)} – ${f(x.fecha_fin)}` : 'Periodo por completar'}
              </span>
              <span className="min-w-0">
                <span className="block font-medium text-[var(--marino)]">{x.cargo ?? 'Cargo por registrar'}</span>
                <span className="text-xs text-[var(--suave)]">{x.objeto}{x.contratante ? ` · ${x.contratante}` : ''}</span>
                {x.notas && <span className="block text-xs text-[var(--suave)]">{x.notas}</span>}
              </span>
              <span className="flex items-start gap-3 text-xs">
                <DocDe id={x.documento_id} />
                <FormAccion accion={borrar}>
                  <input type="hidden" name="tabla" value="rep_experiencias" />
                  <input type="hidden" name="id" value={x.id} />
                  <BotonConfirmar mensaje="¿Quitar este cargo?" className="text-[var(--suave)] hover:text-[var(--rojo)]">Quitar</BotonConfirmar>
                </FormAccion>
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-3">
          <Plegable titulo="Añadir cargo">
            <FormExperiencia profesionalId={id} />
          </Plegable>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-[var(--marino)]">Documentos <span className="font-normal text-[var(--suave)]">{docs.length}</span></h2>
        <ul className="panel divide-y divide-[var(--borde)]">
          {docs.length === 0 && <li className="px-5 py-4 text-sm text-[var(--suave)]">Sin documentos.</li>}
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-baseline gap-x-4 px-5 py-2.5 text-sm">
              <span className="min-w-0 flex-1"><span className="text-[var(--marino)]">{d.titulo}</span><span className="text-xs text-[var(--suave)]"> · {d.tipo}</span></span>
              <span className="text-xs"><EnlacePdf fuente={d.fuente_id} desde={d.pagina_desde} hasta={d.pagina_hasta} /></span>
            </li>
          ))}
        </ul>
        <div className="mt-3">
          <Plegable titulo="Añadir documento">
            <FormDocumento profesionalId={id} fuentes={listarFuentes(base)} />
          </Plegable>
        </div>
      </section>

      <Plegable titulo="Editar datos del profesional">
        <FormProfesional p={p} />
        <FormAccion accion={borrar} className="mt-4 border-t border-[var(--borde)] pt-4">
          <input type="hidden" name="tabla" value="rep_profesionales" />
          <input type="hidden" name="id" value={p.id} />
          <input type="hidden" name="volver" value="/repositorio#personal" />
          <BotonConfirmar mensaje="¿Eliminar al profesional con toda su experiencia?" className="text-sm text-[var(--rojo)] hover:underline">Eliminar profesional</BotonConfirmar>
        </FormAccion>
      </Plegable>
    </div>
  );

  function DocDe({ id }: { id: string | null }) {
    if (!id) return null;
    const d = base.prepare('SELECT fuente_id, pagina_desde, pagina_hasta FROM rep_documentos WHERE id = ?').get(id) as { fuente_id: string | null; pagina_desde: number | null; pagina_hasta: number | null } | undefined;
    return d ? <EnlacePdf fuente={d.fuente_id} desde={d.pagina_desde} hasta={d.pagina_hasta} /> : null;
  }
}
