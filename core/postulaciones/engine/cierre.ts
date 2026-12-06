import type { OcdsCompiledRelease } from '@/core/cartera/ocds/client';

/**
 * Si el registro OCDS prueba que la fase de presentación de ofertas ya terminó.
 *
 * Es una prueba en un solo sentido. Con señal, la convocatoria cerró: es un hecho publicado, no
 * una estimación. Sin señal no se sabe —la buena pro se publica días o semanas después de la
 * presentación—, y por eso esto nunca devuelve «abierta».
 *
 * Dos candidatas obvias no sirven, y conviene que quede escrito:
 *
 *   tender.status            viene nulo en los 87 registros de prueba del OECE.
 *   tenderPeriod.endDate     repite la fecha de convocatoria.
 *   numberOfTenderers        TRAMPA. Son participantes registrados, no ofertas presentadas, y
 *                            aparecen antes del cierre: siete convocatorias con presentación entre
 *                            el 7 y el 17 de diciembre ya mostraban de 14 a 89. Usarlo escondería
 *                            justo lo que GBO pide no perderse.
 */
export type SenalDeCierre =
  | 'BUENA_PRO'
  | 'CONTRATO'
  | 'OTORGAMIENTO_PUBLICADO'
  | 'EVALUACION_O_DESIERTO'
  | 'PROPUESTAS_PRESENTADAS';

export const NOMBRE_SENAL: Record<SenalDeCierre, string> = {
  BUENA_PRO: 'buena pro',
  CONTRATO: 'contrato',
  OTORGAMIENTO_PUBLICADO: 'otorgamiento publicado',
  EVALUACION_O_DESIERTO: 'evaluación o desierto',
  PROPUESTAS_PRESENTADAS: 'propuestas presentadas',
};

type Registro = Pick<OcdsCompiledRelease, 'tender' | 'awards' | 'contracts'>;

export function senalDeCierre(r: Registro): SenalDeCierre | null {
  if ((r.awards ?? []).length > 0) return 'BUENA_PRO';
  if ((r.contracts ?? []).length > 0) return 'CONTRATO';
  for (const d of r.tender?.documents ?? []) {
    if (d.documentType === 'awardNotice') return 'OTORGAMIENTO_PUBLICADO';
    if (d.documentType === 'evaluationReports') return 'EVALUACION_O_DESIERTO';
    const t = (d.title ?? '').toLowerCase();
    if (t.includes('presentaci') && t.includes('propuesta')) return 'PROPUESTAS_PRESENTADAS';
  }
  return null;
}

/** La fecha más temprana en que el registro publica una de las señales, si la trae. */
export function fechaDeSenal(r: Registro): string | null {
  const fechas = [
    ...(r.awards ?? []).map((a) => a.date),
    ...(r.contracts ?? []).map((c) => c.dateSigned),
    ...(r.tender?.documents ?? [])
      .filter((d) => d.documentType === 'awardNotice' || d.documentType === 'evaluationReports')
      .map((d) => d.datePublished),
  ].filter((f): f is string => !!f);
  return fechas.length ? fechas.map((f) => f.slice(0, 10)).sort()[0]! : null;
}
