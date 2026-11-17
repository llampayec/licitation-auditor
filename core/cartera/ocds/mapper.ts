import type { OcdsCompiledRelease, OcdsDocument } from './client';
import type { DatosFuente, HitoFuente } from '../engine/diff';
import type { SenalesFuente } from '../engine/lifecycle';
import type { TipoHito } from '../engine/deadlines';

const soloFecha = (iso?: string | null): string | null => (iso ? iso.slice(0, 10) : null);

/**
 * Extrae todos los documentos asociados al proceso (tanto de tender como de awards y contracts).
 */
export function recolectarDocumentos(c: OcdsCompiledRelease): OcdsDocument[] {
  const tenderDocs = c.tender?.documents ?? [];
  const awardDocs = (c.awards ?? []).flatMap((a) => a.documents ?? []);
  const contractDocs = (c.contracts ?? []).flatMap((ct) => ct.documents ?? []);
  return [...tenderDocs, ...awardDocs, ...contractDocs];
}

/**
 * Mapea una entrega compilada de OCDS a los tipos del sistema:
 * - `datos`: DatosFuente (campos seace + hitos de hechos ocurridos) para aplicar con `aplicarFuente()`.
 * - `senales`: SenalesFuente para evaluar el ciclo de vida y estado con `cicloDeVida()`.
 */
export function mapearOcds(c: OcdsCompiledRelease): {
  datos: DatosFuente;
  senales: SenalesFuente;
} {
  const t = c.tender ?? {};
  const docs = recolectarDocumentos(c);
  const items = t.items ?? [];
  const estados = items
    .map((i) => i.statusDetails)
    .filter((s): s is string => Boolean(s));

  // 1. Estado principal para el campo 'estado'
  // Si no hay items, se usa 'CONVOCADO' o null
  const estado = estados[0] ?? null;

  // 2. Senales para el motor de ciclo de vida
  const senales: SenalesFuente = {
    estados,
    documentos: docs.map((d) => ({
      tipo: d.documentType ?? '',
      titulo: d.title ?? '',
      fecha: soloFecha(d.datePublished),
    })),
    consultas_fin: soloFecha(t.enquiryPeriod?.endDate),
  };

  // 3. Hitos publicados en OCDS
  const hitos: HitoFuente[] = [];

  // Convocatoria
  const fechaConvocatoria = soloFecha(t.datePublished);
  if (fechaConvocatoria) {
    hitos.push({
      tipo: 'CONVOCATORIA',
      fecha: fechaConvocatoria,
    });
  }

  // Consultas y observaciones: NO se publica como hito. `enquiryPeriod` conserva la fecha original
  // aunque la entidad prorrogue (comprobado en la Etapa 0); usarla reemplazaría a diario las prórrogas
  // registradas desde la ficha o la migración. Solo se usa como señal del ciclo de vida (decisión 29).

  // Integración de bases (documento Bases Integradas o clarifications)
  const docBasesIntegradas = docs.find((d) => /bases\s+integradas/i.test(d.title ?? ''));
  if (docBasesIntegradas && docBasesIntegradas.datePublished) {
    hitos.push({
      tipo: 'INTEGRACION',
      fecha: soloFecha(docBasesIntegradas.datePublished),
    });
  }

  // Buena pro otorgada (documento awardNotice o en awards)
  const docBuenaPro = docs.find(
    (d) => d.documentType === 'awardNotice' || /otorgamiento\s+de\s+buena\s+pro/i.test(d.title ?? ''),
  );
  if (docBuenaPro && docBuenaPro.datePublished) {
    hitos.push({
      tipo: 'BUENA_PRO',
      fecha: soloFecha(docBuenaPro.datePublished),
    });
  }

  // 4. DatosFuente para el diff
  const datos: DatosFuente = {
    fuente: 'SEACE',
    campos: {
      entidad: t.procuringEntity?.name ?? null,
      objeto: t.description ?? null,
      tipo: t.procurementMethodDetails ?? null,
      valor_referencial: t.value?.amount ?? null,
      moneda: t.value?.currency ?? null,
      estado,
      ocid: c.ocid,
    },
    hitos,
  };

  return { datos, senales };
}
