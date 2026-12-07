import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { aniosDe, listarDocumentos, listarExperiencias, listarFuentes, profesional } from '@/core/repositorio/repo';
import { FormDocumento, FormExperiencia, FormProfesional } from '@/components/repositorio/formularios';
import { EnlacePdf, Plegable, Volver } from '@/components/repositorio/ui';
import { BotonConfirmar } from '@/components/BotonConfirmar';
import { borrar } from '../../acciones';
import { FormAccion } from '@/components/FormAccion';
import { AtarCertificado } from '@/components/repositorio/AtarCertificado';
import { Pestanas } from '@/components/repositorio/Pestanas';
import { HojaVerificacion } from '@/components/repositorio/HojaVerificacion';
import { BotonImprimir } from '@/components/repositorio/BotonImprimir';
import { reporteDe } from '@/core/repositorio/reporte';
import { listarVerificaciones } from '@/core/repositorio/verificaciones';
import { ejecutarVerificacionProfesional } from '../../acciones';
import { BotonEnvio } from '@/components/BotonEnvio';
import { ACREDITAN, reparosDe } from '@/core/repositorio/verificacion';
import { avance, contrastes } from '@/core/repositorio/contrasteCertificados';
import { Avance, ListaContraste } from '@/components/repositorio/Contraste';
import { AnalizarCertificado } from '@/components/repositorio/AnalizarCertificado';
import { ReportesGuardados } from '@/components/repositorio/Reportes';

export const dynamic = 'force-dynamic';

const f = (s: string | null) => (s ? s.split('-').reverse().join('/') : '…');

export default async function FichaProfesional({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string; volver?: string }>;
}) {
  const { id } = await params;
  const { t, volver } = await searchParams;
  // Se vuelve solo a un plantel: la dirección viene de un enlace propio, pero no se confía en ella.
  const alPlantel = volver && /^\/plantel\/PLA-\d{4,}$/.test(volver) ? volver : null;
  const pestana = t === 'verificacion' ? 'verificacion' : t === 'datos' ? 'datos' : 'certificados';
  const base = db();
  const p = profesional(base, id);
  if (!p) notFound();
  const cargos = listarExperiencias(base, { profesional: id });
  const docs = listarDocumentos(base, { profesional: id });
  const anios = aniosDe(base, id);
  const incompletos = cargos.filter((c) => !c.fecha_inicio || !c.fecha_fin).length;
  const reparos = reparosDe(base, id);
  const verificaciones = listarVerificaciones(base, id);
  const bloquean = reparos.filter((r) => r.gravedad === 'BLOQUEA').length;
  const reporte = pestana === 'verificacion' ? reporteDe(base, id) : null;
  const certificados = contrastes(base, { profesional: id });
  const { confirmados, total } = avance(certificados);

  const barra = (
    <Pestanas
      base={`/repositorio/profesionales/${id}`}
      actual={pestana}
      pestanas={[
        { id: 'certificados', texto: `Certificados ${confirmados}/${total}` },
        { id: 'datos', texto: 'Datos y documentos' },
        { id: 'verificacion', texto: 'Verificación', aviso: bloquean },
      ]}
    />
  );

  if (pestana === 'certificados') {
    return (
      <div className="space-y-6">
        <div data-no-imprimir className="flex flex-wrap items-center justify-between gap-4">
          {alPlantel ? <Volver href={alPlantel}>Volver al plantel</Volver> : <Volver href="/repositorio#personal">Profesionales</Volver>}
          <FormAccion accion={ejecutarVerificacionProfesional}>
            <input type="hidden" name="profesional" value={id} />
            <BotonEnvio enCurso="Archivando…">Archivar verificación con fecha</BotonEnvio>
          </FormAccion>
        </div>
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold text-[var(--marino)]">{p!.nombres}</h1>
          <p className="text-sm text-[var(--suave)]">
            {[p!.cargo_habitual, p!.colegiatura].filter(Boolean).join(' · ')}
            {verificaciones[0] && ` · última verificación archivada el ${new Date(verificaciones[0].generado_en).toLocaleDateString('es-PE', { day: '2-digit', month: 'long', year: 'numeric' })}`}
          </p>
        </header>
        {barra}
        <Avance lista={certificados} />
        <Plegable titulo="Subir un certificado nuevo">
          <AnalizarCertificado profesional={{ id, nombres: p!.nombres }} />
        </Plegable>
        <ListaContraste lista={certificados} conPersona={false} />
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-[var(--marino)]">
            Verificaciones archivadas <span className="font-normal text-[var(--suave)]">· {verificaciones.length}</span>
          </h2>
          <ReportesGuardados profesionalId={id} lista={verificaciones} />
        </section>
      </div>
    );
  }

  if (pestana === 'verificacion' && reporte) {
    return (
      <div className="space-y-6">
        <div data-no-imprimir className="flex flex-wrap items-center justify-between gap-4">
          <Volver href="/repositorio#personal">Profesionales</Volver>
          <div className="flex items-center gap-3">
            <FormAccion accion={ejecutarVerificacionProfesional}>
              <input type="hidden" name="profesional" value={id} />
              <BotonEnvio enCurso="Verificando…">Archivar con fecha</BotonEnvio>
            </FormAccion>
            <BotonImprimir />
          </div>
        </div>
        {barra}
        <HojaVerificacion r={reporte} />
      <section>
        <h2 className="mb-2 text-sm font-semibold text-[var(--marino)]">
          Verificaciones guardadas <span className="font-normal text-[var(--suave)]">{verificaciones.length}</span>
        </h2>
        <ul className="panel divide-y divide-[var(--borde)]">
          {verificaciones.length === 0 && (
            <li className="px-5 py-4 text-sm text-[var(--suave)]">
              Aún ninguna. «Ejecutar verificación» guarda el reporte con su fecha, y lo guardado ya no cambia aunque después se corrijan los datos.
            </li>
          )}
          {verificaciones.map((v) => (
            <li key={v.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-2.5 text-sm">
              <Link href={`/repositorio/profesionales/${id}/verificacion/${v.id}`} className="font-medium text-[var(--marino)] hover:underline">
                {new Date(v.generado_en).toLocaleDateString('es-PE', { day: '2-digit', month: 'long', year: 'numeric' })}
              </Link>
              {v.documento_id && <span className="text-xs text-[var(--suave)]">de un certificado</span>}
              <span className="ml-auto flex gap-3 text-xs tabular-nums">
                {v.bloquean > 0 && <span className="text-[var(--rojo)]">{v.bloquean} con riesgo de descalificación</span>}
                {v.restan > 0 && <span className="text-[var(--ambar)]">{v.restan} {v.restan === 1 ? 'acredita' : 'acreditan'} menos años</span>}
                {v.faltan > 0 && <span className="text-[var(--suave)]">{v.faltan} por confirmar</span>}
                {v.bloquean + v.restan + v.faltan === 0 && <span className="text-[var(--verde)]">sin reparos</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Volver href="/repositorio#personal">Profesionales</Volver>
        <Link
          href={`/repositorio/profesionales/${id}?t=verificacion`}
          className="rounded-lg border border-[var(--borde)] bg-white px-4 py-2 text-sm font-medium text-[var(--marino)] hover:bg-[var(--fondo)]"
        >
          Ver la verificación
        </Link>
      </div>
      {barra}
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
          {docs.map((d) => {
            const obra = d.experiencia_id ? cargos.find((c) => c.id === d.experiencia_id) : undefined;
            const acredita = ACREDITAN.test(`${d.tipo} ${d.titulo}`);
            return (
              <li key={d.id} className="px-5 py-2.5 text-sm">
                <div className="flex flex-wrap items-baseline gap-x-4">
                  <span className="min-w-0 flex-1"><span className="text-[var(--marino)]">{d.titulo}</span><span className="text-xs text-[var(--suave)]"> · {d.tipo}</span></span>
                  <span className="text-xs"><EnlacePdf fuente={d.fuente_id} desde={d.pagina_desde} hasta={d.pagina_hasta} /></span>
                </div>
                {acredita && (
                  <>
                    <p className="mt-0.5 text-xs">
                      {obra ? (
                        <span className="text-[var(--suave)]">
                          Acredita: <span className="text-[var(--marino)]">{obra.objeto}</span>
                          {d.periodo_desde || d.periodo_hasta ? ` · certifica ${f(d.periodo_desde)} – ${f(d.periodo_hasta)}` : ' · sin periodo anotado'}
                        </span>
                      ) : (
                        <span className="text-[var(--ambar)]">Sin obra identificada: no acredita nada hasta atarlo</span>
                      )}
                    </p>
                    <FormAccion accion={ejecutarVerificacionProfesional} className="mt-1">
                      <input type="hidden" name="profesional" value={id} />
                      <input type="hidden" name="documento" value={d.id} />
                      <button type="submit" className="text-xs text-[var(--acento)] hover:underline">
                        Verificar este certificado
                      </button>
                    </FormAccion>
                    <details className="group mt-1.5">
                      <summary className="cursor-pointer list-none text-xs text-[var(--acento)] marker:hidden hover:underline">
                        {obra ? 'Corregir' : 'Atar a su obra'}
                      </summary>
                      <div className="mt-2 rounded-xl border border-[var(--borde)] bg-[var(--fondo)]/50 p-4">
                        <AtarCertificado
                          documento={d.id}
                          experienciaId={d.experiencia_id}
                          desde={d.periodo_desde}
                          hasta={d.periodo_hasta}
                          cargos={cargos}
                        />
                      </div>
                    </details>
                  </>
                )}
              </li>
            );
          })}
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
