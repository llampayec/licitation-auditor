import type { ClienteOcds } from './client';

/**
 * Normaliza las partes comparables de una nomenclatura de proceso de contratación del Estado peruano:
 * tipo de procedimiento, número correlativo (sin ceros iniciales), año y sufijo institucional.
 *
 * Ejemplo:
 * "CP N° 04-2026-CS-GR CUSCO-1" y "CP CON-SM-4-2026-CS- GR CUSCO-1"
 * generan la misma clave: "CP|4|2026|CS-GRCUSCO-1".
 */
export function claveNomenclatura(texto: string): string {
  const t = texto.toUpperCase().replace(/N[°º]/g, ' ').replace(/\s+/g, ' ').trim();
  const tipo = (t.match(/^([A-Z]+)/) || [])[1] ?? '';
  const m = t.match(/(\d+)\s*-\s*((?:19|20)\d{2})\s*-\s*(.+)$/);
  if (!m || !m[1] || !m[2] || !m[3]) return t.replace(/\s/g, '');
  return `${tipo}|${parseInt(m[1], 10)}|${m[2]}|${m[3].replace(/\s/g, '')}`;
}

export interface ResultadoResolucion {
  ocid: string | null;
  metodo: 'EXACTO' | 'NORMALIZADO' | 'NO_ENCONTRADO';
  titulo?: string | null;
  candidatos?: string[];
}

/**
 * Resuelve una nomenclatura en la API OCDS:
 * 1. Busca el texto en la API de contrataciones abiertas.
 * 2. Compara coincidencia exacta contra `tender.title`.
 * 3. Si no hay coincidencia exacta, compara por clave normalizada (decisión n.º 2).
 * 4. Si ninguna coincide, devuelve NO_ENCONTRADO con los primeros candidatos sugeridos.
 */
export async function resolverNomenclatura(
  cliente: ClienteOcds,
  nomenclatura: string,
): Promise<ResultadoResolucion> {
  const nomLimpia = nomenclatura.trim();
  const claveBuscada = claveNomenclatura(nomLimpia);

  const evaluar = (
    resultados: Array<{
      compiledRelease?: {
        ocid: string;
        tender?: { title?: string };
      };
    }>,
  ) => {
    // 1. Coincidencia exacta
    const exacto = resultados.find(
      (r) => r.compiledRelease?.tender?.title?.trim().toUpperCase() === nomLimpia.toUpperCase(),
    );
    if (exacto?.compiledRelease) {
      return {
        ocid: exacto.compiledRelease.ocid,
        metodo: 'EXACTO' as const,
        titulo: exacto.compiledRelease.tender?.title ?? null,
      };
    }

    // 2. Coincidencia normalizada
    const normalizado = resultados.find(
      (r) => claveNomenclatura(r.compiledRelease?.tender?.title ?? '') === claveBuscada,
    );
    if (normalizado?.compiledRelease) {
      return {
        ocid: normalizado.compiledRelease.ocid,
        metodo: 'NORMALIZADO' as const,
        titulo: normalizado.compiledRelease.tender?.title ?? null,
      };
    }

    return null;
  };

  // Primer intento con la nomenclatura tal cual
  const busqueda = await cliente.buscar(nomLimpia);
  const res1 = busqueda.results ?? [];
  const encontrado1 = evaluar(res1);
  if (encontrado1) return encontrado1;

  // Si no se encontró y la nomenclatura tiene número y año, probar consulta simplificada
  // (e.g. "CP N° 04-2026-CS-GR CUSCO-1" -> "4-2026-CS-GR CUSCO-1")
  const m = nomLimpia.match(/(\d+)\s*-\s*((?:19|20)\d{2})\s*-\s*(.+)$/);
  if (m && m[1] && m[2] && m[3]) {
    const busquedaAlternativa = `${parseInt(m[1], 10)}-${m[2]}-${m[3]}`.replace(/N[°º]/g, ' ').replace(/\s+/g, ' ');
    if (busquedaAlternativa !== nomLimpia) {
      const busqueda2 = await cliente.buscar(busquedaAlternativa);
      const res2 = busqueda2.results ?? [];
      const encontrado2 = evaluar(res2);
      if (encontrado2) return encontrado2;
    }
  }

  // 3. No encontrado
  const candidatos = res1
    .slice(0, 3)
    .map((r) => r.compiledRelease?.tender?.title)
    .filter((t): t is string => Boolean(t));

  return {
    ocid: null,
    metodo: 'NO_ENCONTRADO',
    candidatos,
  };
}
