import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { verificacionGuardada } from '@/core/repositorio/verificaciones';
import { HojaVerificacion } from '@/components/repositorio/HojaVerificacion';
import { BotonImprimir } from '@/components/repositorio/BotonImprimir';
import { Volver } from '@/components/repositorio/ui';

export const dynamic = 'force-dynamic';

/**
 * Una verificación guardada, tal como salió el día que se hizo.
 *
 * No se recalcula. Si el repositorio cambió desde entonces, esta hoja sigue diciendo lo de ese día,
 * que es lo que la vuelve un respaldo y no una foto del presente.
 */
export default async function VerificacionGuardada({ params }: { params: Promise<{ id: string; vid: string }> }) {
  const { id, vid } = await params;
  const v = verificacionGuardada(db(), vid);
  if (!v || v.profesional_id !== id) notFound();

  return (
    <HojaVerificacion
      r={v.reporte}
      generadoEn={v.generado_en}
      acciones={
        <div data-no-imprimir className="flex flex-wrap items-center justify-between gap-4">
          <Volver href={`/repositorio/profesionales/${id}`}>Ficha del profesional</Volver>
          <div className="flex items-center gap-3">
            <a
              href={`/repositorio/profesionales/${id}/verificacion`}
              className="text-sm text-[var(--acento)] hover:underline"
            >
              Ver cómo está ahora
            </a>
            <BotonImprimir />
          </div>
        </div>
      }
    />
  );
}
