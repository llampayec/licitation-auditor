import { datosClave } from './texto';

/**
 * Compara un documento original con su traducción. Las traducciones defectuosas suelen fallar en cifras y fechas:
 * el código compara los números y las fechas de ambos textos y señala los que aparecen solo en uno.
 * No juzga la calidad del texto; solo marca diferencias para la revisión humana.
 */
export interface Discrepancias {
  solo_en_original: { numeros: string[]; fechas: string[] };
  solo_en_traduccion: { numeros: string[]; fechas: string[] };
  hay_diferencias: boolean;
}

export function compararTraduccion(original: string, traduccion: string): Discrepancias {
  const a = datosClave(original);
  const b = datosClave(traduccion);
  const resta = (x: Set<string>, y: Set<string>) => [...x].filter((v) => !y.has(v)).sort();
  const solo_en_original = { numeros: resta(a.numeros, b.numeros), fechas: resta(a.fechas, b.fechas) };
  const solo_en_traduccion = { numeros: resta(b.numeros, a.numeros), fechas: resta(b.fechas, a.fechas) };
  return {
    solo_en_original,
    solo_en_traduccion,
    hay_diferencias:
      solo_en_original.numeros.length + solo_en_original.fechas.length + solo_en_traduccion.numeros.length + solo_en_traduccion.fechas.length > 0,
  };
}
