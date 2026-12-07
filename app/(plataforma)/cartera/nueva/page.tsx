import Link from 'next/link';
import { CANALES, SECTORES, TIPOS_TRABAJO } from '@/core/cartera/clasificacion';
import { NOMBRE_ESTADO } from '@/core/cartera/estado';
import { claseBoton } from '@/components/ui/estilos';
import { registrarProceso } from './acciones';
import { CampoMonto } from '@/components/ui/CampoMonto';
import { FormAccion } from '@/components/FormAccion';

export const dynamic = 'force-dynamic';

const campo = 'w-full rounded-lg border border-[var(--borde)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--acento)]';
const etiqueta = 'block space-y-1';
const titulo = 'text-xs font-medium text-[var(--suave)]';

export default async function Nueva({ searchParams }: { searchParams: Promise<{ desde?: string }> }) {
  const sp = await searchParams;
  const volver = sp.desde === 'oportunidades' ? '/oportunidades' : '/convocatorias';

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--marino)]">Registrar una licitación</h1>
        <p className="text-sm text-[var(--suave)]">
          Para lo que el equipo encuentra por su cuenta. Lo que trae la búsqueda diaria ya entra solo a la cartera.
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
            {/* Los tres ejes con que GBO reparte la cartera, los mismos de sus pestañas y filtros. */}
            <label className={etiqueta}>
              <span className={titulo}>Tipo de trabajo</span>
              <select name="familia" required defaultValue="" className={campo}>
                <option value="" disabled>
                  Elegir tipo de trabajo
                </option>
                {TIPOS_TRABAJO.map(([k, nombre]) => (
                  <option key={k} value={k}>
                    {nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className={etiqueta}>
              <span className={titulo}>Sector</span>
              {/* «Por confirmar» deja que el radar o el Excel lo digan después; «Ninguno de estos» es una
                  respuesta de la persona y nadie la vuelve a deducir. */}
              <select name="sector" defaultValue="" className={campo}>
                <option value="">Por confirmar</option>
                {SECTORES.map(([k, nombre]) => (
                  <option key={k} value={k}>
                    {nombre}
                  </option>
                ))}
                <option value="ninguno">Ninguno de estos</option>
              </select>
            </label>
            <label className={etiqueta}>
              <span className={titulo}>Canal</span>
              <select name="canal" defaultValue="NACIONAL" className={campo}>
                {CANALES.map(([k, nombre]) => (
                  <option key={k} value={k}>
                    {nombre}
                  </option>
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
            La ficha del SEACE reemplaza estas fechas en cuanto alguien la revise.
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
          <div className="grid gap-4 md:grid-cols-2">
            <label className={etiqueta}>
              <span className={titulo}>Estado</span>
              <select name="decision" defaultValue="POR_REVISAR" className={campo}>
                <option value="POR_REVISAR">{NOMBRE_ESTADO.POR_REVISAR}</option>
                <option value="PARTICIPAR">{NOMBRE_ESTADO.PREPARANDO}</option>
                <option value="PRESENTADO">{NOMBRE_ESTADO.PRESENTADA}, para cargar una propuesta ya entregada</option>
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
          <button className={claseBoton('primario')}>Registrar</button>
        </div>
      </FormAccion>
    </div>
  );
}
