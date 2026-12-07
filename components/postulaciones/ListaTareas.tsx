import { db } from '@/lib/db';
import { avanceDeLaLista, listaDeTareas } from '@/core/postulaciones/db/consultas';
import { Checklist } from './Checklist';

/**
 * La lista de tareas de la propuesta, en la ficha de la convocatoria.
 *
 * Reemplaza los doce pasos que había antes (Willy, 2026-12-06): de ellos, lo único que alguien usó
 * fue la lista; el resto eran marcas que ponía el sistema. Se guarda en tres partes, pero se dibuja
 * como una sola: el título de cada grupo (requisitos, armado, envío) ya dice de qué se trata.
 */
export function ListaTareas({ procesoId }: { procesoId: string }) {
  const base = db();
  const l = listaDeTareas(base, procesoId);
  if (!l) return null;
  const { total, hechas } = avanceDeLaLista(l.partes);
  const revisionQc = (
    base.prepare('SELECT id FROM qc_revisiones WHERE postulacion_id = ? ORDER BY creado_en DESC LIMIT 1').get(l.postulacion.id) as { id: string } | undefined
  )?.id;
  const conTareas = l.partes.filter((p) => p.items.length > 0);
  const ultima = l.partes[l.partes.length - 1]!.numero;

  return (
    <section className="panel space-y-4 p-6">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-semibold text-[var(--marino)]">Lista de tareas</h2>
        {total > 0 && (
          <span className={`text-sm tabular-nums ${hechas === total ? 'text-[var(--verde)]' : 'text-[var(--suave)]'}`}>
            {hechas} de {total} {hechas === total ? '· completa' : 'hechas'}
          </span>
        )}
        <a
          href={revisionQc ? `/control-calidad/${revisionQc}` : `/control-calidad/nueva?postulacion=${l.postulacion.id}`}
          className="ml-auto text-sm font-medium text-[var(--acento)] hover:underline"
        >
          {revisionQc ? 'Abrir el control de calidad' : 'Iniciar el control de calidad'}
        </a>
      </header>
      {total > 0 && (
        <span className="block h-[5px] overflow-hidden rounded-full bg-[var(--borde)]">
          <span
            className={`block h-full rounded-full ${hechas === total ? 'bg-[var(--verde)]' : 'bg-[var(--acento)]'}`}
            style={{ width: `${Math.round((hechas / total) * 100)}%` }}
          />
        </span>
      )}
      <div className="space-y-3">
        {conTareas.map((p) => (
          <Checklist key={p.numero} items={p.items} postulacion={l.postulacion.id} numero={p.numero} agregar={p.numero === ultima} />
        ))}
        {!conTareas.some((p) => p.numero === ultima) && <Checklist items={[]} postulacion={l.postulacion.id} numero={ultima} />}
      </div>
    </section>
  );
}
