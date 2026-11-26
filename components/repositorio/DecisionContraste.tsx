import { FormAccion } from '@/components/FormAccion';
import { decidirContraste } from '@/app/(plataforma)/repositorio/acciones';
import type { Confirmado, Decision, Resultado } from '@/core/repositorio/contrasteCertificados';

/**
 * Donde una persona dice qué es el certificado frente al registro.
 *
 * La revisión deja una sugerencia —el botón resaltado— y la nota que la explica, para que confirmar
 * sea un clic cuando se está de acuerdo. Pero la decisión es de quien firma: puede elegir otra, y lo
 * que queda guardado es lo que eligió, con su nombre y el día.
 */

const TEXTO: Record<Decision, string> = {
  CORRESPONDE: 'Corresponde',
  OBSERVACION: 'Corresponde, con observación',
  OTRA_OBRA: 'Es otra obra',
};

const TONO: Record<Decision, string> = {
  CORRESPONDE: 'text-[var(--verde)]',
  OBSERVACION: 'text-[var(--ambar)]',
  OTRA_OBRA: 'text-[var(--acento)]',
};

export function DecisionContraste({
  experiencia,
  candidato,
  sugerido,
  nota,
  confirmado,
  hayRegistro,
}: {
  experiencia: string;
  candidato: string | null;
  sugerido: Resultado | null;
  nota: string;
  confirmado: Confirmado | null;
  hayRegistro: boolean;
}) {
  if (confirmado) {
    const dia = confirmado.fecha.slice(0, 10).split('-').reverse().join('/');
    return (
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm">
          <span className={`font-medium ${TONO[confirmado.decision]}`}>{TEXTO[confirmado.decision]}</span>
          <span className="text-[var(--suave)]">
            {' · '}confirmado por {confirmado.autor ?? 'sin autor'} el {dia}
          </span>
        </p>
        <Boton experiencia={experiencia} candidato={null} decision="DESHACER" nota="" texto="Deshacer" discreto />
      </div>
    );
  }

  // Sin registro al lado no hay nada que confirmar: primero hay que encontrar la obra.
  if (!hayRegistro || !candidato) return null;
  const sugerida = sugerido;
  return (
    <div data-no-imprimir className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-[var(--suave)]">Confirmar:</span>
      {(['CORRESPONDE', 'OBSERVACION', 'OTRA_OBRA'] as const).map((d) => (
        <Boton
          key={d}
          experiencia={experiencia}
          candidato={candidato}
          decision={d}
          nota={d === 'CORRESPONDE' ? '' : nota}
          texto={TEXTO[d]}
          resaltado={d === sugerida}
        />
      ))}
    </div>
  );
}

function Boton({
  experiencia,
  candidato,
  decision,
  nota,
  texto,
  resaltado,
  discreto,
}: {
  experiencia: string;
  candidato: string | null;
  decision: Decision | 'DESHACER';
  nota: string;
  texto: string;
  resaltado?: boolean;
  discreto?: boolean;
}) {
  const estilo = discreto
    ? 'text-xs text-[var(--acento)] hover:underline'
    : resaltado
      ? 'rounded-lg bg-[var(--marino)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--marino-2)]'
      : 'rounded-lg border border-[var(--borde)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--marino)] hover:bg-[var(--fondo)]';
  return (
    <FormAccion accion={decidirContraste}>
      <input type="hidden" name="experiencia" value={experiencia} />
      {candidato && <input type="hidden" name="candidato" value={candidato} />}
      <input type="hidden" name="decision" value={decision} />
      {nota && <input type="hidden" name="nota" value={nota} />}
      <button type="submit" className={estilo}>
        {texto}
      </button>
    </FormAccion>
  );
}
