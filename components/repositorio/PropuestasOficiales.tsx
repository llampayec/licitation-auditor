import { FormAccion } from '@/components/FormAccion';
import { confirmarCandidato, descartarCandidatos } from '@/app/(plataforma)/repositorio/acciones';
import type { Candidato } from '@/core/repositorio/candidatos';
import { enlacePortal } from '@/core/repositorio/portales';

/**
 * Las obras que el registro oficial propone, para confirmar en vez de buscar.
 *
 * Buscar una obra en Infobras cuesta decidir: el nombre del certificado casi nunca es el oficial y
 * el buscador devuelve como mucho cinco por término. Hacer eso cuarenta veces durante una revisión
 * es lo que hacía que el contraste no se hiciera nunca. El lote ya preguntó; acá solo se reconoce.
 *
 * Cada propuesta se muestra con lo que permite reconocerla sin salir de la página —el nombre
 * oficial, el CUI, el plazo registrado, quién la ejecutó y dónde queda— porque confirmar sin mirar
 * no acredita nada, y lo que el Acuerdo 004-2026 premia es poder decir quién miró qué.
 *
 * «Ninguna es» también es un resultado: «se buscó y no está» se sostiene delante de un comité;
 * «nadie buscó», no.
 */
export function PropuestasOficiales({
  experiencia,
  obra,
  candidatos,
}: {
  experiencia: string;
  obra: string;
  candidatos: Candidato[];
}) {
  if (candidatos.length === 0) return null;
  const f = (s: string | null) => (s ? s.split('-').reverse().join('/') : '—');

  return (
    <div data-no-imprimir className="mt-2 space-y-2">
      <p className="text-sm font-medium text-[var(--marino)]">
        ¿Cuál de estas es la obra que acredita el certificado?
      </p>
      {candidatos.map((c) => (
        <div key={c.id} className="rounded-xl border border-[var(--borde)] bg-[var(--fondo)]/60 p-3">
          <p className="text-sm font-medium leading-snug text-[var(--marino)]">{c.nombre}</p>
          <p className="mt-0.5 text-xs text-[var(--suave)]">
            {[
              c.cui ? `CUI ${c.cui}` : null,
              c.estado,
              c.fecha_inicio || c.fecha_fin ? `${f(c.fecha_inicio)} – ${f(c.fecha_fin)}` : 'sin plazo registrado',
              c.ubicacion,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {(c.entidad || c.contratista) && (
            <p className="mt-0.5 text-xs text-[var(--suave)]">
              {c.entidad ? `Entidad: ${c.entidad}. ` : ''}
              {c.contratista ? `Ejecutó: ${c.contratista}.` : ''}
            </p>
          )}
          <FormAccion accion={confirmarCandidato} className="mt-2" silencioso>
            <input type="hidden" name="experiencia" value={experiencia} />
            <input type="hidden" name="candidato" value={c.id} />
            <button
              type="submit"
              className="rounded-lg bg-[var(--marino)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--marino-2)]"
            >
              Es esta
            </button>
          </FormAccion>
        </div>
      ))}
      {/*
        El portal no tiene página por obra —el mapa es una sola aplicación y la dirección por
        código devuelve 404—, así que el enlace lleva al buscador con la obra en el fragmento, que
        es lo que la extensión sabe leer.
      */}
      <div className="flex flex-wrap items-center gap-4 pt-0.5">
        <FormAccion accion={descartarCandidatos} silencioso>
          <input type="hidden" name="experiencia" value={experiencia} />
          <input type="hidden" name="nota" value="Se revisaron las propuestas del registro y ninguna es la obra" />
          <button type="submit" className="text-xs text-[var(--acento)] hover:underline">
            Ninguna es
          </button>
        </FormAccion>
        <a
          href={enlacePortal('INFOBRAS', { id: experiencia, objeto: obra })}
          target="_blank"
          rel="noreferrer"
          className="text-xs text-[var(--suave)] hover:text-[var(--acento)] hover:underline"
        >
          Buscar en el portal
        </a>
      </div>
    </div>
  );
}
