import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { cargos } from '@/core/plantel/cargos';
import { candidatos, filas, NOMBRE_ESTADO, sugeridosParaCargo, type Plantel } from '@/core/plantel/repo';
import { listarVerificaciones } from '@/core/repositorio/verificaciones';
import { fechaLarga } from '@/components/repositorio/Reportes';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { BotonEnlace, Chip } from '@/components/ui/Boton';
import { BotonEnvio } from '@/components/BotonEnvio';
import { BotonConfirmar } from '@/components/BotonConfirmar';
import { FormAccion, MensajeAccion } from '@/components/FormAccion';
import { SelectAuto } from '@/components/postulaciones/SelectAuto';
import { Plegable } from '@/components/repositorio/ui';
import { avance, contrastes, porTipologia, tipologiaComparable, type Contraste } from '@/core/repositorio/contrasteCertificados';
import { Avance, ListaContraste } from '@/components/repositorio/Contraste';
import { NOMBRE_SECTOR } from '@/core/cartera/clasificacion';
import {
  agregarCargo,
  archivarVerificacionEquipo,
  asignarPersona,
  editarContacto,
  estadoFila,
  guardarPlantilla,
  nuevaPersonaEnFila,
  pegarRequisitos,
  quitarPuesto,
} from '../acciones';

export const dynamic = 'force-dynamic';

const campo = 'rounded-lg border border-[var(--borde)] bg-white px-3 py-1.5 text-sm';
const boton = 'rounded-lg bg-[var(--marino)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--marino-2)]';

export default async function PantallaPlantel({ params }: { params: Promise<{ id: string }> }) {
  const s = await requerirSesion();
  if (!s) notFound();
  const { id } = await params;
  const base = db();
  const p = base.prepare('SELECT * FROM planteles WHERE id = ?').get(id) as Plantel | undefined;
  if (!p) notFound();

  const proceso = p.proceso_id
    ? (base.prepare('SELECT id, nomenclatura, objeto, entidad, sector FROM procesos WHERE id = ?').get(p.proceso_id) as
        | { id: string; nomenclatura: string | null; objeto: string | null; entidad: string | null; sector: string | null }
        | undefined)
    : undefined;
  const fs = filas(base, id);
  const lista = cargos(base);
  const porCubrir = fs.filter((f) => !f.persona).length;
  const conReparos = fs.filter((f) => f.persona && f.reparos.length > 0).length;

  // Los certificados de cada persona, una sola vez por pantalla: sirven para elegir —cuántos tiene
  // confirmados contra el registro oficial— y para revisar a los ya elegidos.
  const sector = proceso?.sector ?? null;
  // Los certificados se ordenan por la tipología de la obra; los candidatos, por el sector del profesional.
  const tipologia = tipologiaComparable(sector);
  const certificadosDe = new Map<string, Contraste[]>();
  const deQuien = (pid: string) => {
    if (!certificadosDe.has(pid)) certificadosDe.set(pid, contrastes(base, { profesional: pid }));
    return certificadosDe.get(pid)!;
  };
  const elegidos = [...new Set(fs.map((f) => f.profesional_id).filter((x): x is string => Boolean(x)))];
  const delEquipo = elegidos.flatMap((pid) => deQuien(pid));
  const { propios, otros } = porTipologia(delEquipo, tipologia);
  const certEquipo = avance(propios);
  const ultimoReporte = new Map(elegidos.map((pid) => [pid, listarVerificaciones(base, pid)[0] ?? null]));
  const conReporte = elegidos.filter((pid) => ultimoReporte.get(pid)).length;
  const volver = `?volver=${encodeURIComponent(`/plantel/${id}`)}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/plantel" className="text-xs text-[var(--acento)] hover:underline">
            ← Planteles
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-[var(--marino)]">{p.nombre}</h1>
          <p className="mt-1 text-sm text-[var(--suave)]">
            {proceso ? (
              <>
                <Link href={`/convocatorias?id=${proceso.id}`} className="text-[var(--acento)] hover:underline">
                  {proceso.nomenclatura ?? proceso.id}
                </Link>
                {proceso.entidad ? ` · ${proceso.entidad}` : ''}
                {proceso.objeto ? ` · ${tituloConvocatoria(proceso.objeto) ?? proceso.objeto}` : ''}
              </>
            ) : (
              'Sin convocatoria asociada'
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <BotonEnlace href={`/api/plantel/${id}/excel`} tono="primario">
            Descargar en Excel
          </BotonEnlace>
        </div>
      </div>

      {/* El camino de una propuesta, en orden. Cada paso se guarda al hacerlo: no hay un «guardar» final. */}
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Paso n={1} titulo="Cargos" hecho={fs.length > 0} texto={fs.length > 0 ? `${fs.length} puestos${p.plantilla_id ? ', del plantel tipo' : ''}` : 'Pegue los requisitos de las bases o agregue cargos'} href="#puestos" />
        <Paso n={2} titulo="Personas" hecho={fs.length > 0 && porCubrir === 0} texto={`${fs.length - porCubrir} de ${fs.length} puestos cubiertos · se guarda al elegir`} href="#puestos" />
        <Paso n={3} titulo="Certificados" hecho={certEquipo.total > 0 && certEquipo.confirmados === certEquipo.total} texto={elegidos.length ? `${certEquipo.confirmados} de ${certEquipo.total} confirmados contra el registro oficial` : 'Primero asigne personas'} href="#certificados" />
        <Paso n={4} titulo="Reporte" hecho={elegidos.length > 0 && conReporte === elegidos.length} texto={elegidos.length ? `${conReporte} de ${elegidos.length} personas con verificación archivada` : 'Al final, archive la verificación con fecha'} href="#reportes" />
      </ol>

      {/* La pregunta que trajo a esta pantalla: ¿tenemos al equipo o falta alguien? */}
      <section className="panel flex flex-wrap items-center gap-x-10 gap-y-4 p-5">
        <Cifra n={fs.length} texto={fs.length === 1 ? 'puesto que exigen las bases' : 'puestos que exigen las bases'} color="var(--marino)" />
        <Cifra n={fs.length - porCubrir} texto="con persona asignada" color="var(--verde)" />
        <Cifra n={porCubrir} texto={porCubrir === 1 ? 'por cubrir' : 'por cubrir'} color="var(--rojo)" />
        {conReparos > 0 && <Cifra n={conReparos} texto="con observaciones" color="var(--ambar)" />}
        <p className="ml-auto max-w-sm text-sm text-[var(--suave)]">
          {fs.length === 0
            ? 'Pegue el apartado de personal de las bases, o agregue los cargos manualmente.'
            : porCubrir > 0
              ? `${porCubrir === 1 ? 'Falta 1 persona' : `Faltan ${porCubrir} personas`} para presentarse a este concurso.`
              : conReparos > 0
                ? 'El equipo está completo, pero hay observaciones por revisar.'
                : 'El equipo está completo.'}
        </p>
      </section>

      {fs.length > 0 && (
        <section id="puestos" className="panel scroll-mt-6 overflow-x-auto">
          <table className="w-full min-w-[60rem] border-collapse text-sm">
            <thead className="border-b border-[var(--borde)] text-left text-xs text-[var(--suave)]">
              <tr>
                <th className="px-5 py-3 font-medium">Cargo</th>
                <th className="px-3 py-3 font-medium">Perfil exigido</th>
                <th className="px-3 py-3 font-medium">Persona <span className="font-normal">· se guarda al elegir</span></th>
                <th className="px-3 py-3 font-medium">Certificados</th>
                <th className="px-3 py-3 font-medium">Contacto</th>
                <th className="px-3 py-3 font-medium">Observaciones</th>
                <th className="px-5 py-3 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)]">
              {fs.map((f) => {
                const sugeridos = sugeridosParaCargo(base, f.cargo, sector);
                const asignado = f.profesional_id && !sugeridos.some((c) => c.id === f.profesional_id) ? f.persona : null;
                const opciones = asignado ? [asignado, ...sugeridos] : sugeridos;
                const todos = candidatos(base, f.cargo, '', sector);
                const cert = f.profesional_id ? avance(deQuien(f.profesional_id)) : null;
                return (
                  <tr key={f.id} className={`align-top ${f.persona ? '' : 'bg-[var(--rojo-suave)]/40'}`}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-[var(--marino)]">{f.cargo}</p>
                      <p className="mt-0.5 text-xs text-[var(--suave)]">
                        {f.origen === 'requisitos' ? 'de las bases' : f.origen === 'plantilla' ? 'de la plantilla' : 'agregado manualmente'}
                        {f.anios_min != null && ` · ${f.anios_min.toLocaleString('es-PE')} años`}
                      </p>
                    </td>
                    <td className="max-w-xs px-3 py-3 text-xs text-[var(--suave)]">{f.perfil ?? '—'}</td>
                    <td className="px-3 py-3">
                      <FormAccion accion={asignarPersona} silencioso>
                        <input type="hidden" name="fila" value={f.id} />
                        <SelectAuto name="profesional" defaultValue={f.profesional_id ?? ''} label={`Persona asignada a ${f.cargo}`} className={`${campo} w-56`}>
                          <option value="">{sugeridos.length ? 'Sin asignar' : 'Nadie del repositorio ocupó este cargo'}</option>
                          {opciones.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nombres}
                              {c.anios ? ` · ${c.anios.toLocaleString('es-PE')} años` : ''}
                              {(() => {
                                const a = avance(deQuien(c.id));
                                return a.total ? ` · ${a.confirmados}/${a.total} certificados confirmados` : '';
                              })()}
                            </option>
                          ))}
                        </SelectAuto>
                      </FormAccion>
                      {f.persona && <p className="mt-1 text-xs text-[var(--suave)]">{[f.persona.profesion, f.persona.colegiatura].filter(Boolean).join(' · ') || 'Sin profesión registrada'}</p>}
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-[var(--acento)]">Elegir a otra persona del repositorio</summary>
                        <FormAccion accion={asignarPersona} silencioso className="mt-1">
                          <input type="hidden" name="fila" value={f.id} />
                          <SelectAuto name="profesional" defaultValue="" label={`Otra persona para ${f.cargo}`} className={`${campo} w-56 text-xs`}>
                            <option value="">Elegir…</option>
                            {todos.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.nombres}
                                {c.cargo_habitual ? ` · ${c.cargo_habitual}` : ''}
                              </option>
                            ))}
                          </SelectAuto>
                        </FormAccion>
                      </details>
                    </td>
                    <td className="px-3 py-3 text-xs">
                      {f.persona && cert ? (
                        <>
                          <p className="tabular-nums">
                            <span className="font-semibold text-[var(--marino)]">{cert.confirmados}</span> de {cert.total} confirmados
                          </p>
                          <Link href={`/repositorio/profesionales/${f.persona.id}${volver}`} className="text-[var(--acento)] hover:underline">
                            Verificar
                          </Link>
                          <p className="text-[var(--suave)]">
                            {ultimoReporte.get(f.persona.id) ? `Archivada el ${fechaLarga(ultimoReporte.get(f.persona.id)!.generado_en)}` : 'Sin verificación archivada'}
                          </p>
                        </>
                      ) : (
                        <span className="text-[var(--suave)]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {f.persona ? (
                        <FormAccion accion={editarContacto} className="flex flex-col gap-1" silencioso>
                          <input type="hidden" name="profesional" value={f.persona.id} />
                          <input name="correo" defaultValue={f.persona.correo ?? ''} placeholder="correo" className={`${campo} w-52 py-1`} />
                          <div className="flex gap-1">
                            <input name="telefono" defaultValue={f.persona.telefono ?? ''} placeholder="teléfono" className={`${campo} w-28 py-1`} />
                            <input name="dni" defaultValue={f.persona.dni ?? ''} placeholder="DNI" className={`${campo} w-24 py-1`} />
                          </div>
                          <div className="flex items-center gap-2">
                            <BotonEnvio enCurso="…" className="rounded-md border border-[var(--borde)] px-2 py-0.5 text-xs text-[var(--acento)] hover:bg-[var(--fondo)]">
                              Guardar
                            </BotonEnvio>
                            <MensajeAccion />
                          </div>
                        </FormAccion>
                      ) : (
                        <span className="text-xs text-[var(--suave)]">—</span>
                      )}
                    </td>
                    <td className="max-w-xs px-3 py-3 text-xs">
                      {!f.persona ? (
                        <Chip tono="rojo">Puesto por cubrir</Chip>
                      ) : f.reparos.length === 0 ? (
                        <Chip tono="verde">Sin observaciones</Chip>
                      ) : (
                        <span className="text-[var(--ambar)]">{f.reparos.join(' · ')}</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs">
                      {f.persona && (
                        <FormAccion accion={estadoFila} className="mb-1" silencioso>
                          <input type="hidden" name="fila" value={f.id} />
                          <SelectAuto name="estado" defaultValue={f.estado} label={`Estado de ${f.cargo}`} className={`${campo} py-1 text-xs`}>
                            {Object.entries(NOMBRE_ESTADO).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </SelectAuto>
                        </FormAccion>
                      )}
                      <FormAccion accion={quitarPuesto} silencioso>
                        <input type="hidden" name="fila" value={f.id} />
                        <BotonConfirmar mensaje={`¿Quitar el puesto de ${f.cargo} del plantel?`} className="text-[var(--rojo)] hover:underline">
                          Quitar
                        </BotonConfirmar>
                      </FormAccion>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {elegidos.length > 0 && (
        <section id="certificados" className="scroll-mt-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--marino)]">Certificados del equipo frente al registro oficial</h2>
            <p className="text-sm text-[var(--suave)]">
              {tipologia
                ? `Primero los de ${NOMBRE_SECTOR[tipologia] ?? tipologia}, que es la tipología de esta obra. Lo que se confirme aquí cuenta también en el perfil de cada persona.`
                : 'Lo que se confirme aquí cuenta también en el perfil de cada persona.'}
            </p>
          </div>
          <Avance lista={propios} />
          <ListaContraste lista={propios} />
          {otros.length > 0 && (
            <Plegable titulo={`Otros certificados del equipo, de otras tipologías · ${otros.length}`}>
              <ListaContraste lista={otros} />
            </Plegable>
          )}
        </section>
      )}

      {elegidos.length > 0 && (
        <section id="reportes" className="scroll-mt-6 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[var(--marino)]">Verificación del equipo, con fecha</h2>
              <p className="text-sm text-[var(--suave)]">
                Archiva el reporte de cada persona tal como está hoy. Queda en su perfil y ya no cambia aunque después se corrijan los datos.
              </p>
            </div>
            <FormAccion accion={archivarVerificacionEquipo}>
              <input type="hidden" name="plantel" value={id} />
              <BotonEnvio enCurso="Archivando…" className={boton}>
                Archivar la verificación del equipo
              </BotonEnvio>
            </FormAccion>
          </div>
          <ul className="panel divide-y divide-[var(--borde)]">
            {elegidos.map((pid) => {
              const persona = fs.find((f) => f.profesional_id === pid)?.persona;
              const r = ultimoReporte.get(pid);
              return (
                <li key={pid} className="flex flex-wrap items-baseline justify-between gap-3 px-5 py-2.5 text-sm">
                  <Link href={`/repositorio/profesionales/${pid}${volver}`} className="font-medium text-[var(--marino)] hover:underline">
                    {persona?.nombres ?? pid}
                  </Link>
                  {r ? (
                    <Link href={`/repositorio/profesionales/${pid}/verificacion/${r.id}`} className="text-xs text-[var(--acento)] hover:underline">
                      Última archivada el {fechaLarga(r.generado_en)}
                    </Link>
                  ) : (
                    <span className="text-xs text-[var(--suave)]">Sin verificación archivada</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Plegable titulo="Pegar los requisitos de personal de las bases" abierto={fs.length === 0}>
          <FormAccion accion={pegarRequisitos} className="space-y-2">
            <input type="hidden" name="plantel" value={id} />
            <p className="text-xs text-[var(--suave)]">
              Solo el apartado de personal clave, no las bases completas. Se crea una fila por puesto, con los años exigidos.
            </p>
            <textarea
              name="texto"
              rows={8}
              defaultValue={p.requisitos ?? ''}
              placeholder={'PERSONAL CLAVE\n1. Jefe de supervisión: ingeniero civil colegiado, 10 años de experiencia…'}
              className={`${campo} w-full font-mono text-xs`}
            />
            <BotonEnvio enCurso="Leyendo…" className={boton}>
              Leer los puestos
            </BotonEnvio>
          </FormAccion>
        </Plegable>

        <div className="space-y-4">
          <Plegable titulo="Agregar un cargo manualmente">
            <FormAccion accion={agregarCargo} className="space-y-2">
              <input type="hidden" name="plantel" value={id} />
              <div className="flex flex-wrap gap-2">
                <input name="cargo" list="cargos-conocidos" required placeholder="Cargo" className={`${campo} min-w-56 flex-1`} />
                <datalist id="cargos-conocidos">
                  {lista.map((c) => (
                    <option key={c.id} value={c.nombre} />
                  ))}
                </datalist>
                <input name="anios_min" inputMode="decimal" placeholder="Años" className={`${campo} w-24`} />
              </div>
              <input name="perfil" placeholder="Perfil exigido además del cargo" className={`${campo} w-full`} />
              <BotonEnvio enCurso="…" className={boton}>
                Agregar
              </BotonEnvio>
            </FormAccion>
          </Plegable>

          <Plegable titulo="Registrar a alguien que no está en el repositorio">
            <FormAccion accion={nuevaPersonaEnFila} className="space-y-2">
              <input name="nombres" required placeholder="Nombres y apellidos" className={`${campo} w-full`} />
              <div className="flex flex-wrap gap-2">
                <input name="profesion" placeholder="Profesión" className={`${campo} min-w-44 flex-1`} />
                <input name="colegiatura" placeholder="Colegiatura" className={`${campo} w-36`} />
              </div>
              <div className="flex flex-wrap gap-2">
                <input name="correo" placeholder="Correo" className={`${campo} min-w-48 flex-1`} />
                <input name="telefono" placeholder="Teléfono" className={`${campo} w-32`} />
                <input name="dni" placeholder="DNI" className={`${campo} w-28`} />
              </div>
              <input name="cargo_habitual" list="cargos-conocidos" placeholder="Cargo que suele ocupar" className={`${campo} w-full`} />
              <BotonEnvio enCurso="…" className={boton}>
                Registrar
              </BotonEnvio>
            </FormAccion>
          </Plegable>

          {fs.length > 0 && (
            <Plegable titulo="Guardar este plantel como plantilla">
              <FormAccion accion={guardarPlantilla} className="space-y-2">
                <input type="hidden" name="plantel" value={id} />
                <p className="text-xs text-[var(--suave)]">
                  Para el próximo concurso del mismo tipo: se copian estos cargos con la persona que los ocupa, y solo se agregan los especialistas
                  que cambien.
                </p>
                <input name="nombre" required placeholder="Supervisión de obra vial" className={`${campo} w-full`} />
                <BotonEnvio enCurso="…" className={boton}>
                  Guardar como plantilla
                </BotonEnvio>
              </FormAccion>
            </Plegable>
          )}
        </div>
      </div>
    </div>
  );
}

function Cifra({ n, texto, color }: { n: number; texto: string; color: string }) {
  return (
    <div>
      <p className="text-3xl font-semibold leading-none tabular-nums" style={{ color: n === 0 ? 'var(--suave)' : color }}>
        {n}
      </p>
      <p className="mt-1 text-xs text-[var(--suave)]">{texto}</p>
    </div>
  );
}

function Paso({ n, titulo, texto, hecho, href }: { n: number; titulo: string; texto: string; hecho: boolean; href: string }) {
  return (
    <li>
      <a href={href} className={`panel block h-full px-4 py-3 hover:shadow-md ${hecho ? 'border-l-[3px] border-l-[var(--verde)]' : ''}`}>
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--suave)]">
          Paso {n} · {hecho ? 'listo' : 'pendiente'}
        </p>
        <p className="mt-0.5 font-semibold text-[var(--marino)]">{titulo}</p>
        <p className="mt-0.5 text-xs text-[var(--suave)]">{texto}</p>
      </a>
    </li>
  );
}
