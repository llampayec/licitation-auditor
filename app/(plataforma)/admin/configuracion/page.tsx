import { redirect } from 'next/navigation';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { catalogoPasos, criterios, responsablesActivos } from '@/core/postulaciones/db/repo';
import { NOMBRE_CATEGORIA, ORDEN_RECONOCIMIENTO, accionesSinReconocer, leerPalabras } from '@/core/cartera/acciones_seace';
import { BotonEnvio } from '@/components/BotonEnvio';
import { agregarResponsable, guardarCriterio, guardarPalabrasAcciones, quitarResponsable, guardarPostulacionConfig, guardarResponsablePaso, tiposDisponibles } from './acciones';
import { FormAccion } from '@/components/FormAccion';

export const dynamic = 'force-dynamic';

const campo = 'w-full rounded-lg border border-[var(--borde)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--acento)]';
const boton = 'rounded-lg bg-[var(--marino)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--marino-2)]';
const texto = (json: string) => (JSON.parse(json) as string[]).join('\n');

export default async function Configuracion() {
  const sesion = await requerirSesion();
  if (!sesion) redirect('/login');
  if (sesion.user.rol !== 'ADMIN') redirect('/cartera/plazos');
  const base = db();
  const cfg = Object.fromEntries(
    (base.prepare('SELECT clave, valor FROM configuracion').all() as { clave: string; valor: string }[]).map((f) => [
      f.clave,
      f.valor,
    ]),
  );
  const lista = criterios(base);
  const pasos = catalogoPasos(base).filter((p) => p.numero >= 3);
  const responsables = responsablesActivos(base);
  const tipos = await tiposDisponibles();
  const palabrasAcciones = leerPalabras(base);
  const sinReconocer = accionesSinReconocer(base);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--marino)]">Configuración</h1>
        <p className="mt-1 text-sm text-[var(--suave)]">Búsqueda de convocatorias, responsables de los pasos y medición de la consultoría.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start">
        {/* La página mide cuatro pantallas: el índice evita recorrerla entera para cambiar una cosa. */}
        <nav aria-label="Secciones" className="hidden text-sm lg:block lg:sticky lg:top-24">
          <ul className="space-y-0.5">
              <li>
                <a href="#medicion" className="block rounded-lg px-3 py-1.5 text-[var(--suave)] hover:bg-white hover:text-[var(--marino)]">
                  Medición de la consultoría
                </a>
              </li>
              <li>
                <a href="#criterios" className="block rounded-lg px-3 py-1.5 text-[var(--suave)] hover:bg-white hover:text-[var(--marino)]">
                  Criterios de la búsqueda diaria
                </a>
              </li>
              <li>
                <a href="#personas" className="block rounded-lg px-3 py-1.5 text-[var(--suave)] hover:bg-white hover:text-[var(--marino)]">
                  Personas responsables
                </a>
              </li>
              <li>
                <a href="#acciones-seace" className="block rounded-lg px-3 py-1.5 text-[var(--suave)] hover:bg-white hover:text-[var(--marino)]">
                  Acciones del SEACE
                </a>
              </li>
              <li>
                <a href="#pasos" className="block rounded-lg px-3 py-1.5 text-[var(--suave)] hover:bg-white hover:text-[var(--marino)]">
                  Responsable de cada paso
                </a>
              </li>
          </ul>
        </nav>

        <div className="space-y-6">

      <section id="medicion" className="panel scroll-mt-24 p-5">
        <h2 className="font-semibold">Medición de la consultoría</h2>
        <p className="mb-3 text-xs text-[var(--suave)]">
          Una postulación cuenta como «antes» si la decisión de postular es anterior a la fecha de corte.
        </p>
        <FormAccion accion={guardarPostulacionConfig} className="flex flex-wrap items-end gap-3">
          <label className="space-y-1">
            <span className="text-xs text-[var(--suave)]">Fecha de corte</span>
            <input type="date" name="fecha_corte" defaultValue={cfg.postulacion_fecha_corte ?? '2026-11-10'} className={campo} />
          </label>
          <label className="min-w-72 flex-1 space-y-1">
            <span className="text-xs text-[var(--suave)]">RUC de los clientes postores (para leer la buena pro)</span>
            <input
              name="rucs"
              defaultValue={(JSON.parse(cfg.postulacion_ruc_clientes ?? '[]') as string[]).join(', ')}
              placeholder="20123456789, 20987654321"
              className={campo}
            />
          </label>
          <button className={boton}>Guardar</button>
        </FormAccion>
      </section>

      <section id="criterios" className="panel scroll-mt-24 p-5">
        <h2 className="font-semibold">Criterios de la búsqueda diaria</h2>
        <p className="mb-3 text-xs text-[var(--suave)]">
          El sistema revisa cada día las convocatorias nuevas del OECE. Se incluye la que sea de uno de los tipos elegidos y
          contenga al menos una de las palabras del objeto. El valor mínimo se aplica solo cuando la fuente publica el valor.
        </p>
        <div className="space-y-4">
          {[...lista, null].map((c, i) => (
            <FormAccion key={c?.id ?? 'nuevo'} accion={guardarCriterio} className="grid gap-3 rounded-xl border border-[var(--borde)] p-4 md:grid-cols-2">
              {c && <input type="hidden" name="id" value={c.id} />}
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs text-[var(--suave)]">Nombre</span>
                  <input name="nombre" defaultValue={c?.nombre ?? ''} placeholder={i === lista.length ? 'Criterio nuevo' : ''} required className={campo} />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[var(--suave)]">Línea sugerida (si el objeto no la indica)</span>
                  <input name="linea" defaultValue={c?.linea ?? ''} className={campo} />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[var(--suave)]">Valor referencial mínimo (soles)</span>
                  <input name="valor_min" defaultValue={c?.valor_min ?? ''} inputMode="numeric" className={campo} />
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="activo" value="si" defaultChecked={c ? c.activo === 1 : true} /> Activo
                </label>
              </div>
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs text-[var(--suave)]">Tipos de procedimiento (uno por línea)</span>
                  <textarea name="tipos" rows={5} defaultValue={c ? texto(c.tipos) : ''} className={campo} />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[var(--suave)]">Palabras del objeto (basta con una)</span>
                  <textarea name="incluir" rows={7} defaultValue={c ? texto(c.incluir) : ''} className={campo} />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[var(--suave)]">Palabras que descartan</span>
                  <textarea name="excluir" rows={2} defaultValue={c ? texto(c.excluir) : ''} className={campo} />
                </label>
              </div>
              <div className="md:col-span-2 flex items-center justify-between">
                <span className="text-xs text-[var(--suave)]">Tipos que publica el OECE: {tipos.join(' · ')}</span>
                <button className={boton}>{c ? 'Guardar' : 'Agregar criterio'}</button>
              </div>
            </FormAccion>
          ))}
        </div>
      </section>

      <section id="personas" className="panel scroll-mt-24 p-5">
        <h2 className="font-semibold">Personas responsables</h2>
        <p className="mb-3 text-xs text-[var(--suave)]">
          Estos nombres aparecen en todos los menús de responsable. No necesitan cuenta en la plataforma.
        </p>
        <ul className="mb-3 flex flex-wrap gap-2">
          {responsables.map((r) => (
            <li key={r} className="flex items-center gap-1 rounded-lg bg-[var(--acento-suave)] py-1 pl-3 pr-1 text-sm text-[var(--acento)]">
              {r}
              <FormAccion accion={quitarResponsable}>
                <input type="hidden" name="nombre" value={r} />
                <button className="rounded-lg px-2 text-xs hover:bg-white" aria-label={`Quitar a ${r}`}>✕</button>
              </FormAccion>
            </li>
          ))}
        </ul>
        <FormAccion accion={agregarResponsable} className="flex gap-2">
          <input name="nombre" required maxLength={60} placeholder="Agregar un nombre…" className={`${campo} max-w-64`} />
          <button className={boton}>Agregar</button>
        </FormAccion>
      </section>

      <section id="acciones-seace" className="panel scroll-mt-24 p-5">
        <h2 className="font-semibold">Acciones del SEACE: cómo se reconocen</h2>
        <p className="mb-3 max-w-3xl text-xs text-[var(--suave)]">
          La extensión lee «Ver acciones generales al procedimiento». Cada acción se reconoce por estas palabras, primero en el nombre de la acción y, si no
          coincide ninguna, en el motivo. Una palabra por línea, sin importar tildes ni mayúsculas. Una línea con «excepto: palabra» descarta esa categoría
          cuando aparece la palabra. Gana la primera categoría de la lista que coincide. Al guardar, se vuelven a clasificar las acciones ya leídas.
        </p>
        {sinReconocer.length > 0 && (
          <div className="mb-4 rounded-lg bg-[var(--ambar-suave)] p-3 text-sm">
            <p className="font-semibold text-[var(--ambar)]">Acciones que ninguna palabra reconoce</p>
            <ul className="mt-1 space-y-0.5 text-xs text-[var(--marino)]">
              {sinReconocer.map((a) => (
                <li key={a.accion}>
                  «{a.accion}» {a.veces > 1 ? `(${a.veces} veces)` : ''} {a.motivo ? `· motivo: ${a.motivo.slice(0, 90)}` : ''} {a.nomenclatura ? `· ${a.nomenclatura}` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
        <FormAccion accion={guardarPalabrasAcciones} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ORDEN_RECONOCIMIENTO.map((c, i) => (
              <label key={c} className="block text-sm">
                <span className="font-medium">
                  {i + 1}. {NOMBRE_CATEGORIA[c]}
                </span>
                <textarea name={c} defaultValue={palabrasAcciones[c].join('\n')} rows={c === 'ELEVACION' || c === 'RUTINA' ? 6 : 3} className={`${campo} mt-1 font-mono text-xs`} />
              </label>
            ))}
          </div>
          <BotonEnvio enCurso="Guardando…" className={boton}>
            Guardar palabras
          </BotonEnvio>
        </FormAccion>
      </section>

      <section id="pasos" className="panel scroll-mt-24 p-5">
        <h2 className="font-semibold">Responsable propuesto de cada paso</h2>
        <p className="mb-3 text-xs text-[var(--suave)]">
          El responsable propuesto es el que aparece cuando nadie está asignado en esa postulación.
        </p>
        <ul className="divide-y divide-[var(--borde)]">
          {pasos.map((p) => (
            <li key={p.numero}>
              <FormAccion accion={guardarResponsablePaso} className="flex flex-wrap items-center gap-3 py-2">
                <input type="hidden" name="numero" value={p.numero} />
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--marino)] text-xs font-semibold text-white">
                  {p.numero}
                </span>
                <span className="min-w-56 flex-1 text-sm">{p.nombre}</span>
                <select name="responsable" defaultValue={p.responsable_propuesto ?? ''} className={`${campo} max-w-64`}>
                  <option value="">Por definir</option>
                  {[...new Set([...responsables, ...(p.responsable_propuesto && p.responsable_propuesto !== 'Por definir' ? [p.responsable_propuesto] : [])])].map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
                <button className="rounded-lg border border-[var(--borde)] px-3 py-2 text-sm hover:bg-[var(--acento-suave)]">Guardar</button>
              </FormAccion>
            </li>
          ))}
        </ul>
      </section>
        </div>
      </div>
    </div>
  );
}
