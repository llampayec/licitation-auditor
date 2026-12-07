/**
 * El monto leído de las bases.
 *
 * Los datos abiertos del OECE no publican el monto en los Concursos Públicos Abreviados: de
 * 440 convocatorias detectadas el 2026-12-03, 280 llegan sin monto y 214 de esas son
 * abreviados. Sin monto no se puede aplicar el umbral, y sin umbral el criterio de GBO no
 * puede decidir si la convocatoria le interesa: el proceso queda sin resolver para siempre.
 *
 * El monto sí está en las bases, que se publican el mismo día de la convocatoria y se
 * descargan sin código de verificación. Y las bases mandan: la nota al pie del punto de la
 * cuantía dice que si la cuantía de las bases contradice a la de la ficha del SEACE, prima la
 * de las bases.
 *
 * Dos vocabularios conviven. Bajo la Ley 32069 y el DS 009-2025-EF el campo se llama «cuantía
 * de la contratación». Los procedimientos del régimen anterior dicen «valor referencial». Un
 * lector que reconozca uno solo pierde en silencio la mitad de los documentos.
 *
 * Lo que sale de acá es un dato EXTRAÍDO, no publicado. Viaja con su página y su frase para
 * que una persona lo confirme, y no entra al mismo nivel que un dato de la fuente.
 */

export type Ancla = 'CUANTIA DE LA CONTRATACION' | 'VALOR REFERENCIAL';

export interface MontoLeido {
  monto: number;
  moneda: 'PEN' | 'USD';
  ancla: Ancla;
  /** La frase donde apareció, para que una persona lo confirme sin abrir el PDF. */
  contexto: string;
  /**
   * Firme cuando la frase declara el monto («asciende a la suma de»). Cuando el ancla es un
   * título de tabla, la primera cifra que sigue puede ser un componente y no el total: ahí el
   * dato se marca como no firme y pide confirmación antes que nada.
   */
  firme: boolean;
  pagina?: number;
  via?: 'TEXTO' | 'OCR';
}

const ANCLAS: Ancla[] = ['CUANTIA DE LA CONTRATACION', 'VALOR REFERENCIAL'];

/** Frases que declaran el monto. Su presencia distingue una declaración de un título de tabla. */
const DECLARA = ['ASCIENDE A LA SUMA DE', 'ASCIENDE A', 'ES DE', 'ASCENDENTE A'];

const normalizar = (t: string) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ');

/**
 * Convierte «111,145.08» a 111145.08. El formato peruano usa coma para miles y punto para
 * decimales. Devuelve null ante cualquier forma que no sea inequívoca, porque un monto mal
 * leído es peor que un monto ausente.
 */
export function aNumero(crudo: string): number | null {
  const t = crudo.trim().replace(/\s/g, '');
  if (!/^\d{1,3}(,\d{3})*(\.\d{1,2})?$|^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t.replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Busca el monto en el texto de una página. Función pura: se prueba sin PDF ni OCR.
 */
export function montoEnTexto(texto: string | null): MontoLeido | null {
  if (!texto) return null;
  const d = normalizar(texto);

  for (const ancla of ANCLAS) {
    let desde = 0;
    for (;;) {
      const i = d.indexOf(ancla, desde);
      if (i < 0) break;
      desde = i + ancla.length;

      // La cifra vive cerca del ancla. Más allá de esto ya es otra parte del documento.
      const ventana = d.slice(i, i + 400);
      const m = /S\/\.?\s*([\d.,]+)/.exec(ventana);
      if (!m) continue;

      const monto = aNumero(m[1] ?? '');
      if (monto === null) continue;

      const firme = DECLARA.some((f) => ventana.slice(0, m.index).includes(f));
      const inicio = Math.max(0, i - 40);
      return {
        monto,
        moneda: 'PEN',
        ancla,
        contexto: texto.replace(/\s+/g, ' ').slice(inicio, inicio + 240).trim(),
        firme,
      };
    }
  }
  return null;
}

/**
 * Recorre las páginas que le den y devuelve la primera lectura. Prefiere una lectura firme:
 * si encuentra una no firme sigue buscando, y se queda con la no firme solo si no aparece
 * nada mejor. El monto vive en el Capítulo I, así que en la práctica aparece temprano y no
 * hay que recorrer el documento entero.
 */
export function montoEnPaginas(
  paginas: Iterable<{ numero: number; texto: string | null; via: 'TEXTO' | 'OCR' }>,
): MontoLeido | null {
  let flojo: MontoLeido | null = null;
  for (const p of paginas) {
    const hallado = montoEnTexto(p.texto);
    if (!hallado) continue;
    const conPagina = { ...hallado, pagina: p.numero, via: p.via };
    if (hallado.firme) return conPagina;
    flojo ??= conPagina;
  }
  return flojo;
}
