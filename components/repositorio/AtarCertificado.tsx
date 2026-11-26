import { FormAccion } from '@/components/FormAccion';
import { BotonEnvio } from '@/components/BotonEnvio';
import { atarCertificado } from '@/app/(plataforma)/repositorio/acciones';
import { campo, etiqueta } from './ui';

/**
 * Ata un certificado a la obra que acredita y anota el periodo que dice el papel.
 *
 * El periodo se pide aparte del cargo a propósito: cuando el certificado dice otras fechas que
 * las registradas, esa diferencia es justamente lo que hay que revisar antes de presentar, no
 * algo que convenga tapar copiando una fecha sobre la otra.
 */
export function AtarCertificado({
  documento,
  experienciaId,
  desde,
  hasta,
  cargos,
}: {
  documento: string;
  experienciaId: string | null;
  desde: string | null;
  hasta: string | null;
  cargos: { id: string; objeto: string; contratante: string | null }[];
}) {
  return (
    <FormAccion accion={atarCertificado} className="grid gap-3 sm:grid-cols-4" confirmacion="Certificado atado a su obra">
      <input type="hidden" name="documento" value={documento} />
      <label className={`${etiqueta} sm:col-span-2`}>
        Obra que acredita
        <select name="experiencia" defaultValue={experienciaId ?? ''} className={campo}>
          <option value="">Sin identificar</option>
          {cargos.map((c) => (
            <option key={c.id} value={c.id}>
              {c.objeto.length > 70 ? `${c.objeto.slice(0, 70)}…` : c.objeto}
              {c.contratante ? ` · ${c.contratante}` : ''}
            </option>
          ))}
        </select>
      </label>
      <label className={etiqueta}>
        Certifica desde
        <input type="date" name="periodo_desde" defaultValue={desde ?? ''} className={campo} />
      </label>
      <label className={etiqueta}>
        Certifica hasta
        <input type="date" name="periodo_hasta" defaultValue={hasta ?? ''} className={campo} />
      </label>
      <div className="sm:col-span-4">
        <BotonEnvio enCurso="Guardando…">Guardar</BotonEnvio>
      </div>
    </FormAccion>
  );
}
