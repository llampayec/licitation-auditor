import { BotonEnvio } from '@/components/BotonEnvio';
import { SECTORES, leerSectores } from '@/core/cartera/clasificacion';
import { guardarEmpresa, guardarProfesional, nuevaExperiencia, subirDocumento } from '@/app/(plataforma)/repositorio/acciones';
import { NOMBRE_ROL, ROLES_EMPRESA, TIPOS_DOCUMENTO, type Empresa, type Fuente, type Profesional } from '@/core/repositorio/repo';
import { botonPrincipal, campo, etiqueta } from './ui';
import { CampoMonto } from '@/components/ui/CampoMonto';
import { FormAccion } from '@/components/FormAccion';

export function FormEmpresa({ e }: { e?: Empresa }) {
  return (
    <FormAccion accion={guardarEmpresa} className="grid gap-3 sm:grid-cols-2">
      {e && <input type="hidden" name="id" value={e.id} />}
      <label className={`${etiqueta} sm:col-span-2`}>
        Razón social
        <input name="nombre" required defaultValue={e?.nombre} className={campo} placeholder="Shanghai Tongji Project Management & Consulting Co., Ltd." />
      </label>
      <label className={etiqueta}>
        RUC o código de extranjero
        <input name="ruc" defaultValue={e?.ruc ?? ''} className={campo} inputMode="numeric" />
      </label>
      <label className={etiqueta}>
        Rol
        <select name="rol" defaultValue={e?.rol ?? 'CLIENTE'} className={campo}>
          {ROLES_EMPRESA.map((r) => (
            <option key={r} value={r}>
              {NOMBRE_ROL[r]}
            </option>
          ))}
        </select>
      </label>
      <label className={etiqueta}>
        País
        <input name="pais" defaultValue={e?.pais ?? ''} className={campo} placeholder="Perú" />
      </label>
      <label className={etiqueta}>
        Representante
        <input name="representante" defaultValue={e?.representante ?? ''} className={campo} />
      </label>
      <label className={`${etiqueta} sm:col-span-2`}>
        Domicilio
        <input name="domicilio" defaultValue={e?.domicilio ?? ''} className={campo} />
      </label>
      <label className={`${etiqueta} sm:col-span-2`}>
        Notas
        <textarea name="notas" rows={2} defaultValue={e?.notas ?? ''} className={campo} />
      </label>
      <div className="sm:col-span-2">
        <BotonEnvio enCurso="Guardando…" className={botonPrincipal}>
          {e ? 'Guardar cambios' : 'Añadir empresa'}
        </BotonEnvio>
      </div>
    </FormAccion>
  );
}

export function FormProfesional({ p }: { p?: Profesional }) {
  return (
    <FormAccion accion={guardarProfesional} className="grid gap-3 sm:grid-cols-2">
      {p && <input type="hidden" name="id" value={p.id} />}
      <label className={`${etiqueta} sm:col-span-2`}>
        Nombres y apellidos
        <input name="nombres" required defaultValue={p?.nombres} className={campo} />
      </label>
      <label className={etiqueta}>
        Profesión
        <input name="profesion" defaultValue={p?.profesion ?? ''} className={campo} placeholder="Ingeniero civil" />
      </label>
      <label className={etiqueta}>
        Colegiatura
        <input name="colegiatura" defaultValue={p?.colegiatura ?? ''} className={campo} placeholder="CIP 123456" />
      </label>
      <label className={etiqueta}>
        Fecha de colegiatura
        <input name="fecha_colegiatura" type="date" defaultValue={p?.fecha_colegiatura ?? ''} className={campo} />
      </label>
      <label className={etiqueta}>
        Cargo habitual
        <input name="especialidad" defaultValue={p?.especialidad ?? ''} className={campo} placeholder="Especialista en estructuras" />
      </label>
      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-xs text-[var(--suave)]">Tipo de obra en que ha trabajado</legend>
        <div className="flex flex-wrap gap-2">
          {SECTORES.map(([id, texto]) => (
            <label key={id} className="cursor-pointer">
              <input type="checkbox" name="sectores" value={id} defaultChecked={leerSectores(p?.sectores ?? null).includes(id)} className="peer sr-only" />
              <span className="block rounded-full border border-[var(--borde)] bg-white px-4 py-1.5 text-sm text-[var(--marino)] peer-checked:border-[var(--marino)] peer-checked:bg-[var(--marino)] peer-checked:text-white hover:bg-[var(--fondo)] peer-checked:hover:bg-[var(--marino)]">
                {texto}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className={`${etiqueta} sm:col-span-2`}>
        Notas
        <textarea name="notas" rows={2} defaultValue={p?.notas ?? ''} className={campo} />
      </label>
      <div className="sm:col-span-2">
        <BotonEnvio enCurso="Guardando…" className={botonPrincipal}>
          {p ? 'Guardar cambios' : 'Añadir profesional'}
        </BotonEnvio>
      </div>
    </FormAccion>
  );
}

export function FormExperiencia({ empresaId, profesionalId }: { empresaId?: string; profesionalId?: string }) {
  const deEmpresa = !!empresaId;
  return (
    <FormAccion accion={nuevaExperiencia} className="grid gap-3 sm:grid-cols-4">
      {empresaId && <input type="hidden" name="empresa_id" value={empresaId} />}
      {profesionalId && <input type="hidden" name="profesional_id" value={profesionalId} />}
      <label className={`${etiqueta} sm:col-span-4`}>
        {deEmpresa ? 'Objeto del contrato' : 'Obra o servicio'}
        <input name="objeto" required className={campo} placeholder="Supervisión de la obra…" />
      </label>
      <label className={`${etiqueta} sm:col-span-2`}>
        {deEmpresa ? 'Contratante' : 'Empleador'}
        <input name="contratante" className={campo} />
      </label>
      <label className={`${etiqueta} sm:col-span-2`}>
        Cargo
        <input name="cargo" className={campo} placeholder={deEmpresa ? 'Supervisor' : 'Jefe de supervisión'} />
      </label>
      {deEmpresa && (
        <>
          <label className={etiqueta}>
            Monto facturado
            <CampoMonto name="monto" className={campo} moneda="" placeholder="5,704,106.39" />
          </label>
          <label className={etiqueta}>
            Moneda
            <select name="moneda" className={campo} defaultValue="PEN">
              <option value="PEN">Soles</option>
              <option value="USD">Dólares</option>
              <option value="CNY">Yuanes</option>
            </select>
          </label>
          <label className={etiqueta}>
            Participación %
            <input name="participacion_pct" inputMode="decimal" className={campo} placeholder="100" />
          </label>
          <label className={etiqueta}>
            Sustento
            <input name="sustento" className={campo} placeholder="Contrato y conformidad" />
          </label>
        </>
      )}
      <label className={etiqueta}>
        Desde
        <input name="fecha_inicio" type="date" className={campo} />
      </label>
      <label className={etiqueta}>
        Hasta
        <input name="fecha_fin" type="date" className={campo} />
      </label>
      {!deEmpresa && (
        <label className={`${etiqueta} sm:col-span-2`}>
          Sustento
          <input name="sustento" className={campo} placeholder="Certificado de trabajo" defaultValue="Certificado de trabajo" />
        </label>
      )}
      <label className={`${etiqueta} ${deEmpresa ? 'sm:col-span-2' : 'sm:col-span-4'}`}>
        Notas
        <input name="notas" className={campo} />
      </label>
      <div className="sm:col-span-4">
        <BotonEnvio enCurso="Guardando…" className={botonPrincipal}>
          Añadir experiencia
        </BotonEnvio>
        {deEmpresa && <p className="mt-2 text-xs text-[var(--suave)]">Solo los montos en soles suman a la facturación acreditable. Convierta los montos en otra moneda con el tipo de cambio que se usó en el Anexo 10.</p>}
      </div>
    </FormAccion>
  );
}

export function FormDocumento({
  empresaId,
  profesionalId,
  empresas,
  profesionales,
  fuentes,
}: {
  empresaId?: string;
  profesionalId?: string;
  empresas?: { id: string; nombre: string }[];
  profesionales?: { id: string; nombres: string }[];
  fuentes: Fuente[];
}) {
  return (
    <FormAccion accion={subirDocumento} className="grid gap-3 sm:grid-cols-4">
      {empresaId && <input type="hidden" name="empresa_id" value={empresaId} />}
      {profesionalId && <input type="hidden" name="profesional_id" value={profesionalId} />}
      <label className={etiqueta}>
        Tipo
        <select name="tipo" required className={campo} defaultValue="">
          <option value="" disabled>
            Elija…
          </option>
          {TIPOS_DOCUMENTO.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label className={`${etiqueta} sm:col-span-3`}>
        Título
        <input name="titulo" required className={campo} placeholder="Constancia RNP vigente" />
      </label>
      {!empresaId && !profesionalId && (
        <>
          <label className={`${etiqueta} sm:col-span-2`}>
            Empresa
            <select name="empresa_id" className={campo} defaultValue="">
              <option value="">—</option>
              {empresas?.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className={`${etiqueta} sm:col-span-2`}>
            Profesional
            <select name="profesional_id" className={campo} defaultValue="">
              <option value="">—</option>
              {profesionales?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombres}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <label className={`${etiqueta} sm:col-span-2`}>
        Archivo nuevo
        <input name="archivo" type="file" accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx" className={`${campo} file:mr-3 file:rounded-md file:border-0 file:bg-[var(--acento-suave)] file:px-3 file:py-1 file:text-[var(--acento)]`} />
      </label>
      <label className={`${etiqueta} sm:col-span-2`}>
        …o dentro de una oferta ya cargada
        <select name="fuente_id" className={campo} defaultValue="">
          <option value="">—</option>
          {fuentes.map((f) => (
            <option key={f.id} value={f.id}>
              {f.nombre}
            </option>
          ))}
        </select>
      </label>
      <label className={etiqueta}>
        Página desde
        <input name="pagina_desde" inputMode="numeric" className={campo} />
      </label>
      <label className={etiqueta}>
        Página hasta
        <input name="pagina_hasta" inputMode="numeric" className={campo} />
      </label>
      <label className={`${etiqueta} sm:col-span-2`}>
        Vigente hasta
        <input name="vigencia_hasta" type="date" className={campo} />
      </label>
      <div className="sm:col-span-4">
        <BotonEnvio enCurso="Guardando…" className={botonPrincipal}>
          Guardar documento
        </BotonEnvio>
      </div>
    </FormAccion>
  );
}
