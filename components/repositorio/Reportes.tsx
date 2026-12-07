import Link from 'next/link';
import type { VerificacionGuardada } from '@/core/repositorio/verificaciones';

/**
 * Los reportes de verificación archivados de una persona, con su fecha.
 *
 * Un reporte archivado es una copia congelada: lo que estaba confirmado ese día, con quién lo
 * confirmó. Es lo que se puede mostrar después para decir qué se revisó antes de presentar.
 */

export const fechaLarga = (iso: string) => new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: 'long', year: 'numeric' });

export function ReportesGuardados({ profesionalId, lista }: { profesionalId: string; lista: VerificacionGuardada[] }) {
  return (
    <ul className="panel divide-y divide-[var(--borde)]">
      {lista.length === 0 && (
        <li className="px-5 py-4 text-sm text-[var(--suave)]">
          Aún ninguno. «Archivar verificación con fecha» guarda el estado de sus certificados ese día, y lo archivado ya no cambia.
        </li>
      )}
      {lista.map((v) => (
        <li key={v.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-2.5 text-sm">
          <Link href={`/repositorio/profesionales/${profesionalId}/verificacion/${v.id}`} className="font-medium text-[var(--marino)] hover:underline">
            {fechaLarga(v.generado_en)}
          </Link>
          {v.documento_id && <span className="text-xs text-[var(--suave)]">de un certificado</span>}
          <span className="ml-auto flex gap-3 text-xs tabular-nums">
            {v.bloquean > 0 && <span className="text-[var(--rojo)]">{v.bloquean} con riesgo de descalificación</span>}
            {v.restan > 0 && <span className="text-[var(--ambar)]">{v.restan} {v.restan === 1 ? 'acredita' : 'acreditan'} menos años</span>}
            {v.faltan > 0 && <span className="text-[var(--suave)]">{v.faltan} por confirmar</span>}
            {v.bloquean + v.restan + v.faltan === 0 && <span className="text-[var(--verde)]">sin reparos</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
