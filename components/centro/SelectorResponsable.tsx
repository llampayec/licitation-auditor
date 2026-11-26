'use client';

import { FormAccion } from '@/components/FormAccion';
import { responsableConvocatoria } from '@/app/(plataforma)/acciones-centro';

/**
 * Quién lleva la convocatoria, elegido en el renglón mismo.
 *
 * Hoy hay dieciocho convocatorias sin responsable y arreglarlas costaba dieciocho viajes a la ficha.
 * Acá se elige y se guarda sin salir de la tabla: el desplegable envía solo al cambiar.
 */
export function SelectorResponsable({
  proceso,
  actual,
  personas,
}: {
  proceso: string;
  actual: string | null;
  personas: { id: string; nombre: string }[];
}) {
  return (
    <FormAccion accion={responsableConvocatoria} silencioso>
      <input type="hidden" name="id" value={proceso} />
      <select
        name="responsable"
        defaultValue={actual ?? ''}
        aria-label="Responsable"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className={`-mx-1 w-full cursor-pointer rounded border-0 bg-transparent px-1 py-0.5 text-[12.5px] hover:bg-[var(--fondo)] focus:ring-1 focus:ring-[var(--acento)] focus:outline-none ${
          actual ? 'text-[var(--marino)]' : 'text-[var(--ambar)]'
        }`}
      >
        <option value="">sin asignar</option>
        {personas.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nombre}
          </option>
        ))}
      </select>
    </FormAccion>
  );
}
