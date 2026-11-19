import Link from 'next/link';
import { db } from '@/lib/db';
import { obtenerProceso } from '@/core/cartera/db/repo';
import { historialProceso, usuariosActivos } from '@/core/cartera/db/consultas';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { diasHabiles, hoyLima } from '@/core/cartera/engine/deadlines';
import { DECISIONES } from '@/core/cartera/db/schema';
import { FECHAS_FICHA } from '@/core/cartera/ficha';
import { estadoRevision } from '@/core/centro/plan';
import { NOMBRE_CATEGORIA, accionesDe, estadoSeace, type CategoriaAccion } from '@/core/cartera/acciones_seace';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { postulacionDe } from '@/core/postulaciones/db/repo';
import { listarEmpresas, resumenPostor } from '@/core/repositorio/repo';
import { BotonEnvio } from '@/components/BotonEnvio';
import { BotonEnlace, Chip } from '@/components/ui/Boton';
import { filas as filasDelPlantel } from '@/core/plantel/repo';
import { PasosPostulacion } from '@/components/postulaciones/FichaPostulacion';
import { decidir, guardarDatos } from '@/app/(plataforma)/convocatorias/acciones';
import { BloquePostor } from './BloquePostor';
import { describirCambio } from './FichaLateral';
import { NOMBRE_DECISION, enlaceSeace, faltanTexto, fechaCorta, fechaHora, soles } from './ui';
import { CampoMonto } from '@/components/ui/CampoMonto';
import { FormAccion, MensajeAccion } from '@/components/FormAccion';

/**
 * Ficha de una convocatoria, en dos pestañas: sus datos (lo que era la fila del Excel de cartera, editable y con
 * historial de quién cambió qué) y los pasos de la propuesta hasta el cierre del contrato.
 */

const NOMBRE_CAMPO: Record<string, string> = {
  nomenclatura: 'Nomenclatura',
  entidad: 'Entidad',
  objeto: 'Objeto',
  linea: 'Línea',
  valor_referencial: 'Valor referencial',
  experiencia_exigida: 'Experiencia exigida',
  comite: 'Comité',
  cliente: 'Cliente o socio',
  decision: 'Estado',
  responsable_id: 'Responsable',
  observaciones: 'Observaciones',
  postor: 'Postor',
  accion_seace: 'SEACE',
};

const NOMBRE_FECHA: Record<string, string> = { CONSULTAS: 'Consultas', INTEGRACION: 'Integración de bases', PRESENTACION: 'Presentación', BUENA_PRO: 'Buena pro' };

const TONO_ACCION: Partial<Record<CategoriaAccion, string>> = {
  ELEVACION: 'bg-[var(--ambar-suave)] text-[var(--ambar)]',
  PRONUNCIAMIENTO: 'bg-[var(--verde-suave)] text-[var(--verde)]',
  INTEGRACION: 'bg-[var(--acento-suave)] text-[var(--acento)]',
  POSTERGACION: 'bg-[var(--ambar-suave)] text-[var(--ambar)]',
  SUSPENSION: 'bg-[var(--rojo-suave)] text-[var(--rojo)]',
  NULIDAD: 'bg-[var(--rojo-suave)] text-[var(--rojo)]',
  CANCELACION: 'bg-[var(--rojo-suave)] text-[var(--rojo)]',
  DESIERTO: 'bg-[var(--rojo-suave)] text-[var(--rojo)]',
  RETROTRAER: 'bg-[var(--rojo-suave)] text-[var(--rojo)]',
  OTRA: 'bg-[var(--rojo-suave)] text-[var(--rojo)]',
};

const diaAccion = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : 'sin fecha');

const MONTOS = new Set(['valor_referencial', 'experiencia_exigida']);

function valorLegible(campo: string, v: string | null, usuarios: Map<string, string>): string {
  if (v === null || v === '') return 'vacío';
  if (campo === 'decision') return NOMBRE_DECISION[v] ?? v;
  if (campo === 'responsable_id') return usuarios.get(v) ?? v;
  if (MONTOS.has(campo) && Number.isFinite(Number(v))) return soles(Number(v), 'PEN');
  if (campo === 'objeto' || campo === 'observaciones') return v.length > 70 ? `${v.slice(0, 70)}…` : v;
  return v;
}

const caja = 'w-full rounded-lg border border-[var(--borde)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--acento)]';

function Campo({ etiqueta, children, ancho }: { etiqueta: string; children: React.ReactNode; ancho?: boolean }) {
  return (
    <label className={`block ${ancho ? 'col-span-2' : ''}`}>
      <span className="text-xs text-[var(--suave)]">{etiqueta}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

export async function FichaProceso({ id, cerrarHref, pestanaHref, pestana }: { id: string; cerrarHref: string; pestanaHref: (t: string) => string; pestana: string }) {
  const base = db();
  const p = obtenerProceso(base, id);
  if (!p) return null;
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const revision = estadoRevision(base, id, hoy, cfg.feriadosSet);
  const hitos = new Map((base.prepare('SELECT tipo, fecha FROM hitos WHERE proceso_id = ?').all(id) as { tipo: string; fecha: string | null }[]).map((h) => [h.tipo, h.fecha]));
  const presentacion = hitos.get('PRESENTACION') ?? null;
  const faltan = presentacion && presentacion >= hoy ? diasHabiles(hoy, presentacion, cfg.feriadosSet) : null;
  const post = postulacionDe(base, id);
  const usuarios = usuariosActivos(base);
  const nombres = new Map((base.prepare('SELECT id, nombre FROM users').all() as { id: string; nombre: string }[]).map((u) => [u.id, u.nombre]));
  const lineas = (base.prepare(`SELECT DISTINCT linea FROM procesos WHERE linea IS NOT NULL AND linea <> '' ORDER BY linea`).all() as { linea: string }[]).map((r) => r.linea);
  const enDatos = pestana !== 'pasos';
  const plantelDelProceso = db().prepare('SELECT id FROM planteles WHERE proceso_id = ? ORDER BY creado_en DESC LIMIT 1').get(id) as { id: string } | undefined;
  const plantel = plantelDelProceso
    ? (() => {
        const fs = filasDelPlantel(db(), plantelDelProceso.id);
        return { id: plantelDelProceso.id, puestos: fs.length, faltan: fs.filter((f) => !f.persona).length };
      })()
    : null;

  return (
    <>
      <Link href={cerrarHref} scroll={false} aria-label="Cerrar" className="fixed inset-0 z-30 bg-[var(--marino)]/25 backdrop-blur-[2px]" />
      <aside aria-label="Ficha de la convocatoria" className="fixed inset-y-0 right-0 z-40 flex w-full max-w-3xl flex-col bg-[var(--fondo)] shadow-2xl">
        <header className="border-b border-[var(--borde)] bg-white px-6 pt-5">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="line-clamp-2 text-xl font-bold leading-snug text-[var(--marino)]">{tituloConvocatoria(p.objeto) ?? p.nomenclatura ?? p.id}</h2>
              <p className="mt-0.5 truncate text-sm text-[var(--suave)]">
                {p.nomenclatura ?? 'Sin nomenclatura'} · {p.entidad ?? 'Entidad sin dato'}
              </p>
              <p className="mt-1 text-xs text-[var(--suave)]">
                <span className="rounded-md bg-[var(--acento-suave)] px-2 py-0.5 text-[var(--acento)]">{NOMBRE_DECISION[p.decision] ?? p.decision}</span>
                {presentacion && (
                  <span className="ml-2">
                    Presentación {fechaCorta(presentacion)}
                    {faltan !== null ? `, ${faltanTexto(faltan)}` : ''}
                  </span>
                )}
                {/* Queda a la vista hasta que alguien confirme las fechas contra el SEACE. */}
                {p.cambio_cronograma_en && (
                  <span className="ml-2">
                    <Chip tono="ambar">Cronograma cambiado</Chip>
                  </span>
                )}
              </p>
            </div>
            <div className="shrink-0 text-right">
              {/* El botón es la acción, siempre con el mismo peso; el estado de la revisión va al lado, no en el color del botón. */}
              <BotonEnlace href={enlaceSeace(p.nomenclatura)} externo tono="primario" tamano="compacto">
                Revisar en el SEACE
              </BotonEnlace>
              <p className="mt-1.5 text-xs">
                {revision.ultima ? (
                  <span className="text-[var(--suave)]">
                    Revisada {fechaHora(revision.ultima)}
                    {revision.quien ? ` · ${revision.quien}` : ''}
                  </span>
                ) : (
                  <Chip tono="ambar">Nunca revisada</Chip>
                )}
              </p>
            </div>
            <Link href={cerrarHref} scroll={false} className="rounded-lg px-3 py-1.5 text-sm text-[var(--suave)] hover:bg-stone-100" aria-label="Cerrar">
              Cerrar ✕
            </Link>
          </div>
          {/* El plantel se arma en su propia pantalla: es una tabla de diez filas y no cabe en el cajón. */}
          <p className="mt-3 text-xs">
            {plantel ? (
              <Link href={`/plantel/${plantel.id}`} className="font-medium text-[var(--acento)] hover:underline">
                Plantel: {plantel.puestos} {plantel.puestos === 1 ? 'puesto' : 'puestos'}
                {plantel.faltan > 0 ? `, ${plantel.faltan} por cubrir` : ', completo'} →
              </Link>
            ) : (
              <Link href={`/plantel?proceso=${p.id}`} className="text-[var(--acento)] hover:underline">
                Armar el plantel de este concurso →
              </Link>
            )}
          </p>
          <nav className="mt-4 flex gap-6 text-sm" aria-label="Pestañas de la ficha">
            {[
              ['datos', 'Datos'],
              ['pasos', 'Pasos hasta el cumplimiento'],
            ].map(([t, nombre]) => {
              const activa = (t === 'datos') === enDatos;
              return (
                <Link
                  key={t}
                  href={pestanaHref(t!)}
                  scroll={false}
                  aria-current={activa ? 'page' : undefined}
                  className={`-mb-px border-b-2 pb-2.5 ${activa ? 'border-[var(--marino)] font-semibold text-[var(--marino)]' : 'border-transparent text-[var(--suave)] hover:text-[var(--marino)]'}`}
                >
                  {nombre}
                </Link>
              );
            })}
          </nav>
        </header>

        <div key={enDatos ? 'datos' : 'pasos'} className="flex-1 overflow-y-auto px-6 py-5 text-sm">
          {enDatos ? (
            <Datos id={id} hitos={hitos} usuarios={usuarios} lineas={lineas} nombres={nombres} />
          ) : post ? (
            <PasosPostulacion procesoId={id} mostrarSiSeGana />
          ) : (
            <div className="panel space-y-3 p-5">
              <p className="font-semibold text-[var(--marino)]">Todavía no se decide si se postula.</p>
              <p className="text-[var(--suave)]">
                Al decidir postular se abren los pasos: coordinación con el postor, propuesta técnica, económica, control de calidad y envío, y después la buena pro y el
                contrato.
              </p>
              <FormAccion accion={decidir} className="flex gap-2">
                <input type="hidden" name="id" value={id} />
                <BotonEnvio name="decision" value="PARTICIPAR" enCurso="Guardando…" className="rounded-lg bg-[var(--marino)] px-4 py-2 font-medium text-white hover:bg-[var(--marino-2)]">
                  Postular
                </BotonEnvio>
                <BotonEnvio name="decision" value="DESCARTADO" enCurso="Guardando…" className="rounded-lg border border-[var(--borde)] px-4 py-2 text-[var(--suave)] hover:bg-stone-100">
                  Descartar
                </BotonEnvio>
              </FormAccion>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

function Datos({
  id,
  hitos,
  usuarios,
  lineas,
  nombres,
}: {
  id: string;
  hitos: Map<string, string | null>;
  usuarios: { id: string; nombre: string }[];
  lineas: string[];
  nombres: Map<string, string>;
}) {
  const base = db();
  const p = obtenerProceso(base, id)!;
  const postor = resumenPostor(base, id);
  const empresas = listarEmpresas(base).map((e) => ({ id: e.id, nombre: e.nombre }));
  const pasos = new Map((base.prepare('SELECT numero, nombre FROM pasos_catalogo').all() as { numero: number; nombre: string }[]).map((x) => [x.numero, x.nombre]));
  const acciones = accionesDe(base, id);
  const seace = estadoSeace(base, id);
  const historial = historialProceso(base, id, 80).filter((h) => h.autor !== 'sistema' || h.tipo === 'MIGRACION' || h.tipo === 'ALTA');

  return (
    <div className="space-y-6">
      <FormAccion accion={guardarDatos} silencioso className="space-y-4">
        <input type="hidden" name="id" value={id} />
        {/* Lo que la ficha tenía al dibujarse. Guardar escribe solo lo que la persona cambió, así una
            pestaña abierta desde antes no pisa lo que la extensión acaba de leer del SEACE. */}
        <input
          type="hidden"
          name="previo"
          value={JSON.stringify({
            nomenclatura: p.nomenclatura ?? '',
            entidad: p.entidad ?? '',
            objeto: p.objeto ?? '',
            linea: p.linea ?? '',
            valor_referencial: p.valor_referencial ?? null,
            comite: p.comite ?? '',
            cliente: p.cliente ?? '',
            decision: p.decision,
            responsable_id: p.responsable_id ?? '',
            observaciones: p.observaciones ?? '',
            CONSULTAS: hitos.get('CONSULTAS') ?? '',
            INTEGRACION: hitos.get('INTEGRACION') ?? '',
            PRESENTACION: hitos.get('PRESENTACION') ?? '',
            BUENA_PRO: hitos.get('BUENA_PRO') ?? '',
          })}
        />
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Nomenclatura">
            <input name="nomenclatura" defaultValue={p.nomenclatura ?? ''} className={caja} />
          </Campo>
          <Campo etiqueta="Línea">
            <input name="linea" defaultValue={p.linea ?? ''} list="lineas-ficha" className={caja} />
            <datalist id="lineas-ficha">
              {lineas.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </Campo>
          <Campo etiqueta="Entidad" ancho>
            <input name="entidad" defaultValue={p.entidad ?? ''} className={caja} />
          </Campo>
          <Campo etiqueta="Objeto" ancho>
            <textarea name="objeto" defaultValue={p.objeto ?? ''} rows={3} className={caja} />
          </Campo>
          <Campo etiqueta="Valor referencial (S/)">
            <CampoMonto name="valor_referencial" defaultValue={p.valor_referencial} className={caja} />
          </Campo>
          <Campo etiqueta="Comité">
            <input name="comite" defaultValue={p.comite ?? ''} className={caja} />
          </Campo>
        </div>

        <fieldset>
          <legend className="mb-1 text-xs text-[var(--suave)]">Cronograma</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {FECHAS_FICHA.map((t) => (
              <label key={t} className="block">
                <span className="text-xs text-[var(--suave)]">{NOMBRE_FECHA[t]}</span>
                <input type="date" name={t} defaultValue={hitos.get(t) ?? ''} className={`${caja} mt-1 tabular-nums`} />
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Campo etiqueta="Estado">
            <select name="decision" defaultValue={p.decision} className={caja}>
              {DECISIONES.map((d) => (
                <option key={d} value={d}>
                  {NOMBRE_DECISION[d]}
                </option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Responsable">
            <select name="responsable_id" defaultValue={p.responsable_id ?? ''} className={caja}>
              <option value="">Sin asignar</option>
              {usuarios.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre}
                </option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Cliente o socio">
            <input name="cliente" defaultValue={p.cliente ?? ''} className={caja} />
          </Campo>
        </div>

        <Campo etiqueta="Incidencias y observaciones" ancho>
          <textarea name="observaciones" defaultValue={p.observaciones ?? ''} rows={3} className={caja} />
        </Campo>

        {/* Barra fija: la ficha mide más de dos pantallas, así que el botón de guardar y lo que responde
            el servidor acompañan al formulario en vez de quedar al final. */}
        <div className="sticky bottom-0 -mx-6 flex items-center justify-end gap-4 border-t border-[var(--borde)] bg-white/95 px-6 py-3 backdrop-blur">
          <MensajeAccion className="text-right" />
          <BotonEnvio enCurso="Guardando…" className="shrink-0 rounded-lg bg-[var(--marino)] px-5 py-2 font-medium text-white hover:bg-[var(--marino-2)]">
            Guardar cambios
          </BotonEnvio>
        </div>
      </FormAccion>

      {postor && (
        <section>
          <h3 className="mb-2 font-semibold text-[var(--marino)]">Postor</h3>
          <div className="panel overflow-hidden">
            <BloquePostor proceso={id} p={postor} empresas={empresas} editable />
          </div>
        </section>
      )}

      <section>
        <h3 className="mb-2 flex items-baseline gap-2 font-semibold text-[var(--marino)]">
          Acciones en el SEACE
          {seace.leidasEn && <span className="text-xs font-normal text-[var(--suave)]">leídas {fechaHora(seace.leidasEn)}</span>}
        </h3>
        {(seace.elevado || seace.alerta) && (
          <p className="mb-2 rounded-lg bg-[var(--ambar-suave)] px-3 py-2 text-[var(--ambar)]">
            {seace.alerta
              ? `${NOMBRE_CATEGORIA[seace.alerta.categoria]} el ${diaAccion(seace.alerta.fecha)}${seace.alerta.motivo ? `: ${seace.alerta.motivo}` : ''}`
              : `Elevado al OECE el ${diaAccion(seace.elevado!.fecha)}. Las fechas siguientes dependen del pronunciamiento.`}
          </p>
        )}
        {acciones.length === 0 ? (
          <p className="text-[var(--suave)]">
            Aún no se leen. Use «Revisar en el SEACE»: la extensión lee la ficha y abre automáticamente «Ver acciones generales al procedimiento».
          </p>
        ) : (
          <ol className="divide-y divide-[var(--borde)] rounded-xl border border-[var(--borde)] bg-white">
            {acciones
              .filter((a) => a.categoria !== 'RUTINA')
              .reverse()
              .map((a, i) => (
                <li key={i} className="flex items-baseline gap-3 px-4 py-2">
                  <span className="w-20 shrink-0 text-xs tabular-nums text-[var(--suave)]">{diaAccion(a.fecha)}</span>
                  <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${TONO_ACCION[a.categoria] ?? 'bg-[var(--fondo)] text-[var(--marino)]'}`}>
                    {NOMBRE_CATEGORIA[a.categoria]}
                  </span>
                  <span className="min-w-0 flex-1">{a.motivo && a.motivo !== a.accion && !/^Motivo /i.test(a.motivo) ? a.motivo : a.accion}</span>
                </li>
              ))}
            {acciones.some((a) => a.categoria === 'RUTINA') && (
              <li className="px-4 py-2 text-xs text-[var(--suave)]">
                y {acciones.filter((a) => a.categoria === 'RUTINA').length} publicaciones de rutina (convocatoria, presupuesto, documentos)
              </li>
            )}
          </ol>
        )}
      </section>

      <section>
        <h3 className="mb-2 font-semibold text-[var(--marino)]">Cambios</h3>
        {historial.length === 0 ? (
          <p className="text-[var(--suave)]">Nadie ha cambiado esta convocatoria todavía.</p>
        ) : (
          <ol className="divide-y divide-[var(--borde)] rounded-xl border border-[var(--borde)] bg-white">
            {historial.map((h) => {
              const campo = h.campo ?? '';
              const etiqueta = NOMBRE_CAMPO[campo];
              const texto = etiqueta
                ? campo === 'postor' || campo === 'accion_seace'
                  ? `${etiqueta}: ${h.valor_nuevo}`
                  : `${etiqueta}: ${valorLegible(campo, h.valor_anterior, nombres)} → ${valorLegible(campo, h.valor_nuevo, nombres)}`
                : campo.startsWith('hito.')
                  ? `${NOMBRE_FECHA[campo.slice(5)] ?? campo.slice(5)}: ${h.valor_anterior ? fechaCorta(h.valor_anterior) : 'sin fecha'} → ${h.valor_nuevo ? fechaCorta(h.valor_nuevo) : 'sin fecha'}`
                  : describirCambio(h, pasos);
              return (
                <li key={h.id} className="flex items-baseline gap-3 px-4 py-2">
                  <span className="min-w-0 flex-1">{texto}</span>
                  <span className="shrink-0 text-xs text-[var(--suave)]">
                    {h.autor === 'sistema' ? 'Sistema' : (h.autor_nombre ?? h.autor)}, {fechaHora(h.fecha)}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
