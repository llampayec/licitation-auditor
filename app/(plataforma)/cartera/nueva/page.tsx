import Link from 'next/link';
import { db } from '@/lib/db';
import { usuariosActivos, valoresFiltro } from '@/core/cartera/db/consultas';
import { DECISIONES } from '@/core/cartera/db/schema';
import { NOMBRE_DECISION } from '@/components/cartera/ui';
import { registrarProceso } from './acciones';
import { CampoMonto } from '@/components/ui/CampoMonto';
import { FormAccion } from '@/components/FormAccion';

export const dynamic = 'force-dynamic';

const campo = 'w-full rounded-lg border border-[var(--borde)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--acento)]';
const etiqueta = 'block space-y-1';
const titulo = 'text-xs font-medium text-[var(--suave)]';

const LINEAS_BASE = ['Hospitales', 'Carreteras', 'Colegios', 'Agua y saneamiento', 'Servicios de suelos y afines'];

export default async function Nueva({ searchParams }: { searchParams: Promise<{ desde?: string }> }) {
  const sp = await searchParams;
  const volver = sp.desde === 'oportunidades' ? '/oportunidades' : '/cartera/procesos';
  const base = db();
  const { lineas } = valoresFiltro(base);
  const usuarios = usuariosActivos(base);
  const todas = [...new Set([...LINEAS_BASE, ...lineas])].sort();

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--marino)]">Registrar una licitación</h1>
        <p className="text-sm text-[var(--suave)]">
          Para lo que el equipo encuentra por su cuenta. Lo que trae la búsqueda diaria se decide en{' '}
          <Link href="/oportunidades" className="text-[var(--acento)] underline">
            Oportunidades
          </Link>
          .
        </p>
      </div>

      <FormAccion accion={registrarProceso} className="space-y-5">
        <section className="panel space-y-4 p-5">
          <h2 className="font-semibold">Identificación</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <label className={etiqueta}>
              <span className={titulo}>Origen</span>
              <select name="origen" defaultValue="SEACE" className={campo}>
                <option value="SEACE">Está en el SEACE</option>
                <option value="MANUAL">Fuera del SEACE (invitación u otro)</option>
              </select>
            </label>
            <label className={etiqueta}>
              <span className={titulo}>Nomenclatura</span>
              <input name="nomenclatura" placeholder="CP CON-SM-25-2026-CS/GR PUNO-1" className={campo} />
              <span className="text-xs text-[var(--suave)]">
                Tal como figura en el SEACE. Con ella el sistema consulta los datos abiertos del OECE todos los días.
              </span>
            </label>
            <label className={etiqueta}>
              <span className={titulo}>Línea</span>
              <select name="linea" required defaultValue="" className={campo}>
                <option value="" disabled>
                  Elegir línea
                </option>
                {todas.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
            <label className={etiqueta}>
              <span className={titulo}>Tipo de procedimiento</span>
              <input name="tipo" placeholder="Concurso Público para Consultoría" className={campo} />
            </label>
          </div>
        </section>

        <section className="panel space-y-4 p-5">
          <h2 className="font-semibold">Datos del proceso</h2>
          <p className="-mt-3 text-xs text-[var(--suave)]">
            Para un proceso del SEACE basta con dejarlos en blanco: la consulta diaria los completa con los datos
            abiertos del OECE.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <label className={etiqueta}>
              <span className={titulo}>Entidad</span>
              <input name="entidad" className={campo} />
            </label>
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <label className={etiqueta}>
                <span className={titulo}>Valor referencial</span>
                <CampoMonto name="valor_referencial" className={campo} moneda="" />
              </label>
              <label className={etiqueta}>
                <span className={titulo}>Moneda</span>
                <select name="moneda" defaultValue="PEN" className={campo}>
                  <option value="PEN">S/</option>
                  <option value="USD">US$</option>
                </select>
              </label>
            </div>
          </div>
          <label className={etiqueta}>
            <span className={titulo}>Objeto</span>
            <textarea name="objeto" rows={3} className={campo} />
          </label>
          <label className={etiqueta}>
            <span className={titulo}>Enlace a las bases</span>
            <input name="enlace_bases" type="url" placeholder="https://…" className={campo} />
          </label>
        </section>

        <section className="panel space-y-4 p-5">
          <h2 className="font-semibold">Cronograma</h2>
          <p className="-mt-3 text-xs text-[var(--suave)]">
            Lo que se escriba aquí queda como dato cargado manualmente. La ficha del SEACE lo reemplaza en cuanto alguien la
            revise: esa fuente tiene prioridad sobre lo escrito aquí.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ['convocatoria', 'Convocatoria'],
              ['consultas', 'Consultas'],
              ['integracion', 'Integración'],
              ['presentacion', 'Presentación'],
              ['buena_pro', 'Buena pro'],
            ].map(([n, t]) => (
              <label key={n} className={etiqueta}>
                <span className={titulo}>{t}</span>
                <input type="date" name={n} className={campo} />
              </label>
            ))}
          </div>
        </section>

        <section className="panel space-y-4 p-5">
          <h2 className="font-semibold">Seguimiento del equipo</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <label className={etiqueta}>
              <span className={titulo}>Decisión</span>
              <select name="decision" defaultValue="OPORTUNIDADES" className={campo}>
                <option value="OPORTUNIDADES">Enviar a Oportunidades para decidir</option>
                {DECISIONES.map((d) => (
                  <option key={d} value={d}>
                    {NOMBRE_DECISION[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className={etiqueta}>
              <span className={titulo}>Responsable</span>
              <select name="responsable_id" defaultValue="" className={campo}>
                <option value="">Sin asignar</option>
                {usuarios.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className={etiqueta}>
              <span className={titulo}>Cliente o socio</span>
              <input name="cliente" className={campo} />
            </label>
          </div>
          <label className={etiqueta}>
            <span className={titulo}>Observaciones</span>
            <textarea name="observaciones" rows={2} className={campo} />
          </label>
        </section>

        <div className="flex items-center justify-end gap-3">
          <Link href={volver} className="text-sm text-[var(--suave)] underline">
            Cancelar
          </Link>
          <button className="rounded-lg bg-[var(--marino)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--marino-2)]">
            Registrar
          </button>
        </div>
      </FormAccion>
    </div>
  );
}
