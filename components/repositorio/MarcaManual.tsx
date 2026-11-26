import { FormAccion } from '@/components/FormAccion';
import { marcarComprobacion } from '@/app/(plataforma)/repositorio/acciones';
import type { ClaveManual, Comprobacion } from '@/core/repositorio/comprobaciones';

/**
 * El sello de que una persona ya revisó este punto.
 *
 * Marcar no es aprobar: «con observación» vale igual que «conforme». Quien revisa a veces encuentra
 * algo que ninguna regla sabe mirar, y eso tiene que entrar al reporte.
 *
 * Al imprimir desaparecen los botones y queda solo lo que dice la marca, que es lo que acredita:
 * quién lo revisó y qué día.
 */
export function MarcaManual({ experiencia, clave, marca }: { experiencia: string; clave: ClaveManual; marca?: Comprobacion }) {
  const dia = marca ? marca.fecha.slice(0, 10).split('-').reverse().join('/') : null;

  return (
    <div className="mt-1.5">
      {marca && (
        <p className={`text-xs ${marca.estado === 'CONFORME' ? 'text-[var(--verde)]' : 'text-[var(--ambar)]'}`}>
          {marca.estado === 'CONFORME' ? 'Revisado y conforme' : 'Revisado, con observación'}
          <span className="text-[var(--suave)]">
            {' · '}
            {marca.autor ?? 'sin autor'} el {dia}
          </span>
          {marca.nota && <span className="block text-[var(--suave)]">{marca.nota}</span>}
        </p>
      )}
      <div data-no-imprimir className="mt-1 flex flex-wrap items-center gap-2">
        {!marca && (
          <>
            <Boton experiencia={experiencia} clave={clave} estado="CONFORME" texto="Marcar conforme" />
            <Boton experiencia={experiencia} clave={clave} estado="OBSERVADA" texto="Con observación" conNota />
          </>
        )}
        {marca && <Boton experiencia={experiencia} clave={clave} estado="QUITAR" texto="Quitar la marca" />}
      </div>
    </div>
  );
}

function Boton({
  experiencia,
  clave,
  estado,
  texto,
  conNota,
}: {
  experiencia: string;
  clave: ClaveManual;
  estado: string;
  texto: string;
  conNota?: boolean;
}) {
  return (
    <FormAccion accion={marcarComprobacion} className="flex items-center gap-2" silencioso>
      <input type="hidden" name="experiencia" value={experiencia} />
      <input type="hidden" name="clave" value={clave} />
      <input type="hidden" name="estado" value={estado} />
      {conNota && (
        <input
          name="nota"
          placeholder="Qué observó"
          className="w-44 rounded-md border border-[var(--borde)] px-2 py-1 text-xs"
        />
      )}
      <button type="submit" className="whitespace-nowrap text-xs text-[var(--acento)] hover:underline">
        {texto}
      </button>
    </FormAccion>
  );
}
