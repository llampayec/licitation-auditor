import Link from 'next/link';
import { db } from '@/lib/db';
import { hitosDe, obtenerProceso } from '@/core/cartera/db/repo';
import { historialProceso, usuariosActivos } from '@/core/cartera/db/consultas';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { calcularPlazo, hoyLima } from '@/core/cartera/engine/deadlines';
import { detallePostulacion } from '@/core/postulaciones/db/consultas';
import { DECISIONES } from '@/core/cartera/db/schema';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { guardarEquipo } from '@/app/(plataforma)/cartera/acciones';
import {
  BotonSeace, NOMBRE_DECISION, NOMBRE_ETAPA, NOMBRE_FUENTE, NOMBRE_HITO, Semaforo, diasTexto, fechaHora, fechaPeru, soles,
} from './ui';
import { FormAccion } from '@/components/FormAccion';

const ORDEN = ['CONVOCATORIA', 'CONSULTAS', 'INTEGRACION', 'PRESENTACION', 'BUENA_PRO', 'CONSENTIMIENTO'];

const fechasPeru = (t: string | null) => t?.replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3/$2/$1') ?? null;

/** Los pasos de la postulación se guardan como `paso.<n>.<parte>` (decisión 35). */
const PARTE_PASO: Record<string, string> = {
  inicio: 'empezó',
  fin: 'terminó',
  estado: 'cambió de estado',
  responsable: 'cambió de responsable',
};

function describirPaso(campo: string, valor: string | null, pasos: Map<number, string>): string | null {
  const [, n, parte, extra] = campo.split('.');
  const numero = Number(n);
  const nombre = pasos.get(numero) ?? `Paso ${n}`;
  if (parte === 'fecha') return `${nombre}: fecha objetivo ${valor && /^\d{4}-/.test(valor) ? fechasPeru(valor) : (valor ?? 'según el plan')}`;
  if (parte === 'punto') return `${nombre}: punto de control ${valor ?? extra} ${valor ? 'marcado' : 'desmarcado'}`;
  if (extra === 'correccion') return `${nombre}: fecha cambiada · ${fechasPeru(valor ?? '')}`;
  if (parte === 'inicio' || parte === 'fin') {
    return `${nombre} ${PARTE_PASO[parte]}${valor ? ` el ${fechaHora(valor)}` : ''}`;
  }
  return `${nombre} ${PARTE_PASO[parte ?? ''] ?? parte}${valor ? `: ${valor}` : ''}`;
}

export function describirCambio(
  h: { tipo: string; campo: string | null; valor_anterior: string | null; valor_nuevo: string | null },
  pasos: Map<number, string>,
): string {
  if (h.campo?.startsWith('paso.')) return describirPaso(h.campo, h.valor_nuevo, pasos) ?? h.campo;
  if (h.campo?.startsWith('oportunidad.')) return `Oportunidad de la bandeja: ${h.valor_nuevo}`;
  const campo = h.campo?.startsWith('hito.') ? NOMBRE_HITO[h.campo.slice(5)] ?? h.campo : h.campo;
  if (h.tipo === 'MIGRACION') return 'Proceso cargado desde el Excel anterior';
  if (h.tipo === 'ALTA') return 'Proceso registrado';
  if (h.campo === 'revision_pendiente') return h.valor_nuevo ?? 'Fechas revisadas en el SEACE';
  if (h.campo === 'captura_ficha') return h.valor_nuevo ?? 'Ficha del SEACE revisada';
  if (h.campo === 'reinicio') return h.valor_nuevo ?? 'Proceso reiniciado';
  if (h.tipo === 'AVISO') return `Marcado para revisar: ${h.valor_nuevo}`;
  if (h.valor_anterior && h.valor_nuevo) return `${campo}: ${fechasPeru(h.valor_anterior)} → ${fechasPeru(h.valor_nuevo)}`;
  if (h.valor_nuevo) return `${campo}: ${fechasPeru(h.valor_nuevo)}`;
  return campo ?? h.tipo;
}

export const ETIQUETA_TIPO: Record<string, string> = {
  CAMBIO: 'Cambio', EDICION: 'Edición', DIFERENCIA: 'Diferencia', MIGRACION: 'Carga inicial', ALTA: 'Alta',
  AVISO: 'Aviso', REACTIVACION: 'Reactivación', RECONVOCATORIA: 'Reconvocatoria',
};

export function FichaLateral({ id, cerrarHref }: { id: string; cerrarHref: string }) {
  const base = db();
  const p = obtenerProceso(base, id);
  if (!p) return null;
  const hitos = hitosDe(base, id).sort((a, b) => ORDEN.indexOf(a.tipo) - ORDEN.indexOf(b.tipo));
  const historial = historialProceso(base, id);
  const usuarios = usuariosActivos(base);
  const detalle = detallePostulacion(base, id, hoyLima(), leerConfiguracion(base).feriadosSet);
  const nombresPasos = new Map((detalle?.pasos ?? []).map((x) => [x.paso.numero, x.catalogo.nombre]));
  const enCurso = detalle?.pasos.filter((x) => x.paso.estado === 'EN_CURSO').sort((a, b) => (b.dias ?? 0) - (a.dias ?? 0)) ?? [];

  const COLOR: Record<string, string> = { ROJO: 'text-[var(--rojo)]', AMBAR: 'text-[var(--ambar)]', VERDE: 'text-[var(--verde)]' };
  // El plazo se calcula al abrir la ficha, con la fecha de hoy: el semáforo guardado puede ser de días atrás.
  const cfg = leerConfiguracion(base);
  const vivo = calcularPlazo(hitos, hoyLima(), cfg.feriadosSet, cfg.umbrales);
  const congelado = p.semaforo === 'SUSPENDIDO' || p.semaforo === 'GRIS';
  const plazo = congelado ? { proximo_plazo: p.proximo_plazo, proximo_hito: p.proximo_hito, dias_habiles: p.dias_habiles, semaforo: p.semaforo } : vivo;
  const dias = plazo.proximo_plazo ? plazo.dias_habiles : null;

  return (
    <>
    <Link href={cerrarHref} scroll={false} aria-label="Cerrar" className="fixed inset-0 z-30 bg-[var(--marino)]/25 backdrop-blur-[2px]" />
    <aside className="fixed inset-y-0 right-0 z-40 flex w-full max-w-2xl flex-col bg-[var(--fondo)] shadow-2xl" aria-label="Ficha del proceso">
      <header className="flex items-start gap-3 border-b border-[var(--borde)] bg-white px-6 py-5">
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-3 text-xl font-bold leading-snug text-[var(--marino)]">{tituloConvocatoria(p.objeto) ?? p.nomenclatura}</h2>
          <p className="mt-1 text-sm text-[var(--suave)]">{p.nomenclatura} · {p.entidad}</p>
          <p className="mt-0.5 text-xs text-[var(--suave)]">{p.id}{p.linea ? ` · ${p.linea}` : ''}</p>
        </div>
        <Link href={cerrarHref} scroll={false} className="rounded-lg px-3 py-1.5 text-sm text-[var(--suave)] hover:bg-stone-100" aria-label="Cerrar">Cerrar ✕</Link>
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-sm">
        <div className="grid grid-cols-2 gap-3">
          <div className="panel px-4 py-3">
            <p className="text-xs text-[var(--suave)]">Faltan</p>
            <p className={`tabular text-3xl font-bold leading-tight ${COLOR[plazo.semaforo ?? ''] ?? 'text-[var(--marino)]'}`}>
              {dias === null ? '—' : dias <= 0 ? 'Hoy' : `${dias} ${dias === 1 ? 'día' : 'días'}`}
            </p>
            <p className="text-xs text-[var(--suave)]">
              {plazo.proximo_plazo ? `${NOMBRE_HITO[plazo.proximo_hito ?? '']} · ${fechaPeru(plazo.proximo_plazo)}` : 'Sin plazo próximo: las fechas del cronograma ya pasaron'}
            </p>
          </div>
          <div className="panel px-4 py-3">
            <p className="text-xs text-[var(--suave)]">Valor referencial</p>
            <p className="tabular text-3xl font-bold leading-tight text-[var(--marino)]">
              {p.valor_referencial ? soles(p.valor_referencial, p.moneda) : '—'}
            </p>
            <p className="text-xs text-[var(--suave)]">{p.valor_referencial ? 'Publicado en el SEACE' : 'Sin valor publicado'}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Semaforo valor={plazo.semaforo} sinPlazo={!plazo.proximo_plazo} />
          <span className="rounded-md bg-stone-100 px-2 py-0.5 text-xs">{NOMBRE_ETAPA[p.etapa ?? ''] ?? p.etapa ?? 'Etapa sin dato'}</span>
          <span className="rounded-md bg-[var(--acento-suave)] px-2 py-0.5 text-xs text-[var(--acento)]">{NOMBRE_DECISION[p.decision]}</span>
        </div>

        {p.revision_pendiente && plazo.proximo_plazo ? (
          <div className="flex items-center gap-3 rounded-xl bg-[var(--ambar-suave)] p-3">
            <p className="flex-1 text-amber-900"><strong>Revisar en el SEACE.</strong> {p.motivo_revision}</p>
            <BotonSeace nomenclatura={p.nomenclatura} />
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-xl bg-[var(--acento-suave)] p-3">
            <p className="flex-1 text-[var(--suave)]">
              {p.ultima_revision_ficha ? `Ficha revisada el ${fechaHora(p.ultima_revision_ficha)}` : 'Sin revisión pendiente.'}
            </p>
            <BotonSeace nomenclatura={p.nomenclatura} compacto />
          </div>
        )}

        {detalle && (
          <section className="rounded-xl bg-[var(--acento-suave)]/60 px-4 py-3">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--suave)]">Preparación de la propuesta</h3>
            {enCurso.length ? (
              <p className="text-sm">
                {enCurso
                  .map((x) => `${x.catalogo.nombre} · ${x.responsable} · ${x.dias === 1 ? '1 día hábil' : `${x.dias ?? 0} días hábiles`}`)
                  .join(' | ')}
              </p>
            ) : (
              <p className="text-sm text-[var(--suave)]">Sin pasos en curso.</p>
            )}
            <Link href={`/postulaciones?id=${id}`} className="mt-1 inline-block text-xs text-[var(--acento)] underline">
              Ver los 12 pasos
            </Link>
          </section>
        )}

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--suave)]">Cronograma</h3>
          {hitos.length ? (
            <table className="w-full text-left">
              <thead className="text-xs text-[var(--suave)]">
                <tr><th className="pb-1 font-medium">Etapa</th><th className="pb-1 font-medium">Fecha</th><th className="pb-1 font-medium">Origen del dato</th></tr>
              </thead>
              <tbody className="tabular">
                {hitos.map((h) => (
                  <tr key={h.id} className={`border-t border-[var(--borde)] ${h.tipo === p.proximo_hito ? 'bg-amber-50/60' : ''}`}>
                    <td className="py-1.5 pr-2">{NOMBRE_HITO[h.tipo]}</td>
                    <td className="py-1.5 pr-2 whitespace-nowrap">{h.fecha ? fechaPeru(h.fecha) : h.valor_texto}{h.hora ? ` ${h.hora}` : ''}</td>
                    <td className="py-1.5 text-xs">
                      {NOMBRE_FUENTE[h.fuente]}
                      {h.estado_dato === 'CONFIRMAR_EN_SEACE' && <span className="ml-1 rounded bg-red-50 px-1 text-[var(--rojo)]">confirmar</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-[var(--suave)]">Sin cronograma registrado. Se toma de la ficha del SEACE en la próxima revisión.</p>
          )}
          {p.cambio_cronograma_en && <p className="mt-2 text-xs font-medium text-[var(--ambar)]">▲ El cronograma cambió el {fechaPeru(p.cambio_cronograma_en)}.</p>}
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--suave)]">Datos del SEACE <span className="font-normal normal-case">(solo lectura)</span></h3>
          <dl className="panel grid grid-cols-[9rem_1fr] gap-x-3 gap-y-2 p-4">
            <dt className="text-[var(--suave)]">Objeto</dt><dd>{p.objeto ?? '—'}</dd>
            <dt className="text-[var(--suave)]">Entidad</dt><dd>{p.entidad ?? '—'}</dd>
            <dt className="text-[var(--suave)]">Tipo</dt><dd>{p.tipo ?? '—'}</dd>
            <dt className="text-[var(--suave)]">Estado en el OECE</dt><dd>{p.estado ?? '—'}</dd>
            <dt className="text-[var(--suave)]">Comité</dt><dd>{p.comite ?? '—'}</dd>
            <dt className="text-[var(--suave)]">Portal</dt><dd>{p.portal ?? '—'}</dd>
            <dt className="text-[var(--suave)]">Código OCDS</dt><dd className="break-all text-xs">{p.ocid ?? '—'}</dd>
            <dt className="text-[var(--suave)]">Ficha del SEACE</dt>
            <dd>{p.ficha_url ? <a href={p.ficha_url} target="_blank" rel="noreferrer" className="text-[var(--acento)] underline">Abrir ficha</a> : '—'}</dd>
            <dt className="text-[var(--suave)]">Bases</dt>
            <dd>{p.enlace_bases ? <a href={p.enlace_bases} target="_blank" rel="noreferrer" className="text-[var(--acento)] underline">Abrir bases</a> : '—'}</dd>
            <dt className="text-[var(--suave)]">Experiencia requerida</dt><dd>{p.experiencia_requerida ?? '—'}</dd>
            <dt className="text-[var(--suave)]">Última verificación</dt><dd>{p.ultima_verificacion ? fechaHora(p.ultima_verificacion) : '—'}</dd>
            <dt className="text-[var(--suave)]">Origen</dt><dd>{p.origen === 'MANUAL' ? 'Registrado manualmente' : 'SEACE'}{p.origen_migracion ? ` · ${p.origen_migracion}` : ''}</dd>
            <dt className="text-[var(--suave)]">Registrado</dt><dd>{fechaHora(p.creado_en)}</dd>
          </dl>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--suave)]">Datos del equipo</h3>
          <FormAccion accion={guardarEquipo} className="space-y-3">
            <input type="hidden" name="id" value={p.id} />
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-[var(--suave)]">Decisión</span>
                <select name="decision" defaultValue={p.decision} className="mt-1 w-full rounded-lg border border-[var(--borde)] bg-white px-3 py-2">
                  {DECISIONES.map((d) => <option key={d} value={d}>{NOMBRE_DECISION[d]}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-[var(--suave)]">Responsable</span>
                <select name="responsable_id" defaultValue={p.responsable_id ?? ''} className="mt-1 w-full rounded-lg border border-[var(--borde)] bg-white px-3 py-2">
                  <option value="">Sin asignar</option>
                  {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
                </select>
              </label>
            </div>
            <label className="block">
              <span className="text-xs text-[var(--suave)]">Cliente o socio</span>
              <input name="cliente" defaultValue={p.cliente ?? ''} className="mt-1 w-full rounded-lg border border-[var(--borde)] px-3 py-2" />
            </label>
            <label className="block">
              <span className="text-xs text-[var(--suave)]">Observaciones</span>
              <textarea name="observaciones" defaultValue={p.observaciones ?? ''} rows={3} className="mt-1 w-full rounded-lg border border-[var(--borde)] px-3 py-2" />
            </label>
            <button className="rounded-lg bg-[var(--marino)] px-5 py-2 font-medium text-white hover:bg-[var(--marino-2)]">Guardar</button>
          </FormAccion>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--suave)]">Historial</h3>
          <ol className="space-y-2">
            {historial.map((h) => (
              <li key={h.id} className="border-l-2 border-[var(--acento)]/30 pl-3">
                <p className={h.tipo === 'DIFERENCIA' ? 'font-medium text-[var(--ambar)]' : ''}>{describirCambio(h, nombresPasos)}</p>
                <p className="text-xs text-[var(--suave)]">
                  {fechaHora(h.fecha)} · {h.autor === 'sistema' ? 'Sistema' : h.autor_nombre ?? h.autor} · {ETIQUETA_TIPO[h.tipo] ?? h.tipo}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </aside>
    </>
  );
}
