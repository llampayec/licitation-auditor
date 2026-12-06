import type { OcdsCompiledRelease } from '@/core/cartera/ocds/client';

/**
 * Las fechas del cronograma que el registro OCDS publica, para lo detectado.
 *
 * Contrastadas con la ficha del SEACE el 2026-12-05 (evidencia §8):
 *
 *   convocatoria      tender.tenderPeriod.startDate                    9 de 9 iguales
 *   fin de consultas  tender.enquiryPeriod.endDate                      8 de 9
 *   absolución        publicación del pliego de absolución              6 de 9
 *   integración       publicación de las bases integradas               6 de 9
 *
 * Las tres que fallan son procesos reintegrados o con elevación: el registro se queda con la
 * primera fecha y la ficha muestra la vigente. Por eso estas fechas se guardan como lo que son —lo
 * que dicen los datos abiertos— y la ficha, cuando se lee, manda.
 *
 * Lo que no está acá, a propósito:
 *
 *   presentación      `tenderPeriod.endDate` repite la convocatoria; la presentación sólo la trae
 *                     la ficha. Ni las bases: remiten a la ficha.
 *
 * Las horas del OECE llegan con su zona (-05:00), así que los diez primeros caracteres ya son la
 * fecha de Lima.
 */
export interface FechasDelRegistro {
  convocatoria: string | null;
  consultas_fin: string | null;
  absolucion: string | null;
  integracion: string | null;
}

const dia = (iso?: string | null) => (iso ? iso.slice(0, 10) : null);

/**
 * La publicación más reciente de un documento cuyo título lleva la palabra. La más reciente y no la
 * primera: si la entidad reintegra y el registro llega a publicar las bases nuevas, ésas mandan.
 */
function ultimaPublicacion(c: Pick<OcdsCompiledRelease, 'tender'>, palabra: string): string | null {
  const fechas = (c.tender?.documents ?? [])
    .filter((d) => (d.title ?? '').toLowerCase().includes(palabra))
    .map((d) => dia(d.datePublished))
    .filter((f): f is string => !!f)
    .sort();
  return fechas.at(-1) ?? null;
}

export function fechasDelRegistro(c: Pick<OcdsCompiledRelease, 'tender'>): FechasDelRegistro {
  const t = c.tender as (OcdsCompiledRelease['tender'] & { enquiryPeriod?: { endDate?: string }; tenderPeriod?: { startDate?: string } }) | undefined;
  return {
    convocatoria: dia(t?.tenderPeriod?.startDate ?? t?.datePublished),
    consultas_fin: dia(t?.enquiryPeriod?.endDate),
    absolucion: ultimaPublicacion(c, 'absoluci'),
    integracion: ultimaPublicacion(c, 'integrad'),
  };
}
