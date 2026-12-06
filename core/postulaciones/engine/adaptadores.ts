import type { Convocatoria } from './fuentesWeb';

/**
 * Lectores de las fuentes que publican datos estructurados.
 *
 * Cuando un portal ofrece una interfaz de datos, se usa esa y no el navegador con el modelo.
 * Es más barato, no gasta llamadas, filtra por país en el servidor y da el mismo resultado dos
 * veces. El camino del navegador queda para los portales que solo publican páginas.
 *
 * Lo que sale de acá sigue siendo un hallazgo con su enlace, no un hecho confirmado.
 */

const MESES: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

/** Acepta «30-Nov-2026» y «2026-11-27 04:00:00». Lo que no reconoce va nulo, no inventado. */
export function fecha(v: unknown): string | null {
  const t = typeof v === 'string' ? v.trim() : '';
  if (!t) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{1,2})-([A-Za-z]{3})[a-z]*-(\d{4})$/.exec(t);
  if (dmy) {
    const m = MESES[dmy[2]!.toLowerCase()];
    if (m) return `${dmy[3]}-${m}-${String(dmy[1]).padStart(2, '0')}`;
  }
  return null;
}

const texto = (v: unknown): string | null => {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  return t || null;
};

/**
 * Banco Mundial. `https://search.worldbank.org/api/v2/procnotices?format=json&project_ctry_name=Peru`
 * El universo global son 429.000 avisos; con ese parámetro quedan los 3.224 de Perú.
 * Las adjudicaciones se descartan: ya tienen ganador, no son una oportunidad.
 */
export function delBancoMundial(json: unknown): Convocatoria[] {
  const avisos = (json as { procnotices?: unknown[] })?.procnotices;
  if (!Array.isArray(avisos)) return [];
  const salida: Convocatoria[] = [];
  for (const a of avisos as Record<string, unknown>[]) {
    const tipo = texto(a.notice_type) ?? '';
    if (/contract award/i.test(tipo)) continue;
    const objeto = texto(a.bid_description) ?? texto(a.project_name);
    const id = texto(a.id);
    if (!objeto || objeto.length < 10 || !id) continue;
    salida.push({
      codigo: texto(a.bid_reference_no) ?? id,
      entidad: texto(a.project_name),
      objeto,
      monto: null,
      moneda: null,
      publicada: fecha(a.noticedate),
      presentacion: fecha(a.submission_date),
      region: texto(a.project_ctry_name),
      enlace: `https://projects.worldbank.org/en/projects-operations/procurement-detail/${id}`,
    });
  }
  return salida;
}

/**
 * BID, por su almacén de datos abiertos. El portal de avisos lleva días devolviendo 503; este
 * camino publica los mismos avisos y se actualizó hoy. Se descartan las adjudicaciones.
 */
export function delBid(json: unknown): Convocatoria[] {
  const registros = (json as { result?: { records?: unknown[] } })?.result?.records;
  if (!Array.isArray(registros)) return [];
  const salida: Convocatoria[] = [];
  for (const r of registros as Record<string, unknown>[]) {
    const tipo = (texto(r.type) ?? '').toUpperCase();
    if (tipo === 'AWARD') continue;
    const objeto = texto(r.noticetitle);
    const enlace = texto(r.documenturl) ?? texto(r.proyecturl);
    if (!objeto || objeto.length < 10 || !enlace) continue;
    salida.push({
      codigo: texto(r.noticeid) ?? texto(r.projectnumber),
      entidad: texto(r.executingagency) ?? texto(r.projectname),
      objeto,
      monto: null,
      moneda: null,
      publicada: fecha(r.publicationdate),
      presentacion: fecha(r.deadline),
      region: texto(r.countryname),
      enlace,
    });
  }
  return salida;
}

export const ADAPTADORES: Record<string, (json: unknown) => Convocatoria[]> = {
  BANCO_MUNDIAL: delBancoMundial,
  BID: delBid,
};
