import { sinTildes } from '@/core/qc/texto';

/**
 * Lo que dice un certificado de trabajo, leído de su texto.
 *
 * Esto no juzga: extrae. El juicio lo hace la verificación, y para juzgar necesita cuatro datos que
 * el papel trae en prosa —quién, con quién, en qué obra y entre qué fechas— más el código de la
 * obra si lo trae.
 *
 * Cada dato viene con de dónde salió, y eso no es adorno: un periodo leído por OCR con confianza
 * baja no vale lo mismo que uno leído de la capa de texto, y quien revisa tiene derecho a saber
 * cuál está mirando antes de darlo por bueno. Un dato que no se encontró se devuelve nulo; nunca se
 * rellena con una conjetura.
 */

export interface DatoLeido<T> {
  valor: T;
  /** El fragmento del papel donde se encontró, para que quien revisa pueda ir a verlo. */
  donde: string;
}

export interface LecturaCertificado {
  persona: DatoLeido<string> | null;
  empleador: DatoLeido<string> | null;
  obra: DatoLeido<string> | null;
  desde: DatoLeido<string> | null;
  hasta: DatoLeido<string> | null;
  cui: DatoLeido<string> | null;
  snip: DatoLeido<string> | null;
  /**
   * El número de colegiatura, que los certificados traen casi siempre.
   *
   * No es la fecha de colegiatura, que es la que la norma exige para computar; pero es el dato con
   * el que se busca esa fecha en el colegio profesional, y hoy falta en todas las fichas.
   */
  colegiatura: DatoLeido<string> | null;
  /** Si el texto parece de un certificado de trabajo y no de otra cosa. */
  esCertificado: boolean;
}

const MESES: Record<string, string> = {
  enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06',
  julio: '07', agosto: '08', septiembre: '09', setiembre: '09', octubre: '10',
  noviembre: '11', diciembre: '12',
};

/**
 * Una fecha que puede existir.
 *
 * El OCR produce meses 71 y años 2081, y el extractor los aceptaba: el reporte terminaba señalando
 * discrepancias que eran errores de lectura, no del expediente. Un sistema que grita en falso se
 * deja de mirar, de modo que más vale no decir nada que decir cualquier cosa.
 */
function plausible(iso: string): boolean {
  const [a, m, d] = iso.split('-').map(Number);
  if (!a || !m || !d) return false;
  const ahora = new Date().getFullYear();
  if (a < 1950 || a > ahora + 1) return false;
  if (m < 1 || m > 12) return false;
  if (d < 1 || d > 31) return false;
  return true;
}

/** Una fecha en cualquiera de las formas en que los certificados peruanos la escriben. */
export function fechaDe(t: string): string | null {
  const limpio = sinTildes(t).toLowerCase();
  const letras = /(\d{1,2})\s+de\s+([a-z]+)\s+(?:de[l]?\s+)?(\d{4})/.exec(limpio);
  if (letras) {
    const mes = MESES[letras[2]!];
    if (mes) {
      const iso = `${letras[3]}-${mes}-${letras[1]!.padStart(2, '0')}`;
      if (plausible(iso)) return iso;
    }
  }
  const barras = /(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/.exec(limpio);
  if (barras) {
    const iso = `${barras[3]}-${barras[2]!.padStart(2, '0')}-${barras[1]!.padStart(2, '0')}`;
    if (plausible(iso)) return iso;
  }
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(limpio);
  if (iso && plausible(iso[0]!)) return iso[0]!;
  return null;
}

const recorte = (t: string, i: number, n = 150) => t.slice(Math.max(0, i - 20), i + n).replace(/\s+/g, ' ').trim();

/**
 * Lo que cierra un dato en la prosa de un certificado.
 *
 * Los certificados encadenan las ideas sin puntuación —«CONSORCIO SUPERVISOR CHOTA deja constancia
 * que el señor X, identificado con DNI…»—, de modo que cortar en el punto no alcanza: hay que
 * cortar donde empieza la idea siguiente.
 */
const CIERRES =
  /\s+(?:deja\s+constancia|hace\s+constar|certifica|declara|manifiesta|informa|prest[oó]|labor[oó]|trabaj[oó]|se\s+desempe[nñ][oó]|desempe[nñ]ando|identificad[oa]|con\s+DNI|quien|en\s+calidad|en\s+el\s+cargo|el\s+cargo\s+de|durante|desde\s+el|del\s+\d|en\s+el\s+periodo|periodo\s*:|c[oó]digo|CUI\b|SNIP\b|a\s+entera\s+satisfacci[oó]n)/i;

/** Las formas societarias llevan puntos que no terminan la frase: se protegen antes de cortar. */
const SOCIEDADES = /\b(S\.A\.C\.|S\.A\.|S\.R\.L\.|E\.I\.R\.L\.|S\.A\.A\.|Ltda\.)/gi;
const MARCA = '\u0001';

/**
 * Otro campo rotulado al principio de una línea: «Proyecto:», «Código SNIP:».
 *
 * Solo ahí se corta en un salto de línea simple. En un certificado en prosa el nombre de la obra
 * cruza saltos de línea todo el tiempo —el lector de PDF los pone en cada línea visible—, de modo
 * que cortar en cualquier salto dejaría la mitad de los nombres truncados.
 */
const OTRO_CAMPO = /\n\s*[A-ZÁÉÍÓÚÑ][^:\n]{2,40}:/;

/** El texto que sigue a una marca, cortado donde empieza la idea siguiente. */
function tras(texto: string, patron: RegExp, limite = 160, incluirMarca = false): DatoLeido<string> | null {
  const m = patron.exec(texto);
  if (!m) return null;
  const desde = incluirMarca ? m.index : m.index + m[0].length;
  let trozo = texto.slice(desde, desde + limite);

  // Un valor entre comillas ya viene delimitado por quien escribió el papel: se respeta tal cual.
  const citado = /^\s*["«“]([^"»”]{4,})["»”]?/.exec(trozo);
  let valor: string;
  if (citado) {
    valor = citado[1]!;
  } else {
    const guardadas: string[] = [];
    trozo = trozo.replace(SOCIEDADES, (x) => {
      guardadas.push(x);
      return MARCA;
    });
    // Si lo que sigue termina en comillas, eso cierra el dato. Manda sobre el corte por rótulo
    // porque el nombre de una obra lleva «Tramo:» adentro y lo partiría por la mitad.
    const cierra = /["»”]/.exec(trozo);
    valor = cierra
      ? trozo.slice(0, cierra.index)
      : trozo.split(/\n\s*\n/)[0]!.split(OTRO_CAMPO)[0]!.split(CIERRES)[0]!.split(/[.;:]/)[0]!;
    let i = 0;
    valor = valor.replace(new RegExp(MARCA, 'g'), () => guardadas[i++] ?? '');
  }

  valor = valor.replace(/\s+/g, ' ').trim().replace(/[,:\-\s]+$/, '');
  // «consorcio» a secas no es el nombre de nadie: en un certificado real el membrete trae el
  // nombre y el cuerpo dice solo «del consorcio». Devolver la palabra sería peor que no devolver nada.
  if (/^(consorcio|empresa|contratista|supervisor[a]?|proyecto|obra|entidad)$/i.test(valor)) return null;
  return valor.length >= 4 ? { valor: valor.slice(0, 200), donde: recorte(texto, m.index) } : null;
}

/**
 * El membrete: la primera línea con forma de razón social.
 *
 * Último recurso, y bueno: muchos certificados nombran a la empresa solo en el papel membretado y
 * en el cuerpo dicen «del consorcio» a secas. Se exige una forma societaria para no tomar por
 * empresa cualquier encabezado.
 */
function membrete(texto: string): DatoLeido<string> | null {
  for (const linea of texto.split('\n').slice(0, 6)) {
    const t = linea.replace(/^[^A-Za-zÁÉÍÓÚÑ]+/, '').trim();
    if (t.length >= 6 && t.length <= 90 && /\b(S\.?A\.?C?\.?|S\.?R\.?L\.?|E\.?I\.?R\.?L\.?|Ltda\.?)\s*$/i.test(t)) {
      return { valor: t, donde: t };
    }
  }
  return null;
}

export function leerCertificado(texto: string): LecturaCertificado {
  const plano = texto.replace(/ /g, ' ');
  const sinT = sinTildes(plano);

  // Dos certificados reales de GBO, dos formas distintas: uno se titula «Certificado de
  // servicios» y el otro solo «Certificado» y se apoya en el verbo. Pedir el título completo
  // dejaba fuera al segundo.
  const esCertificado =
    /certificad[oa]\s+de\s+(trabajo|servicios)|constancia\s+de\s+(trabajo|prestacion|servicios)/i.test(sinT) ||
    (/\bcertificad[oa]\b|\bconstancia\b/i.test(sinT) && /\bcertifica\b|\bdeja\s+constancia\b|\bhace\s+constar\b/i.test(sinT));

  // El periodo: «del X al Y» es la forma dominante; si no está, se toman las dos primeras fechas.
  let desde: DatoLeido<string> | null = null;
  let hasta: DatoLeido<string> | null = null;
  const rango =
    /desde\s+el\s+([^,;]{6,40}?)\s+(?:hasta|al)\s+(?:el\s+)?([^,;.]{6,40})/i.exec(sinT) ??
    /del\s+([^,;]{6,40}?)\s+al\s+([^,;.]{6,40})/i.exec(sinT);
  if (rango) {
    const a = fechaDe(rango[1]!);
    const b = fechaDe(rango[2]!);
    const donde = recorte(sinT, rango.index);
    // Las dos tienen que formar un periodo. Cuando el reconocimiento falla en una, suele devolver
    // la otra repetida, y un periodo de cero días entraba al reporte como si fuera un hallazgo.
    if (a && b && b > a) {
      desde = { valor: a, donde };
      hasta = { valor: b, donde };
    } else if (a && !b) {
      desde = { valor: a, donde };
    }
  }
  if (!desde || !hasta) {
    const todas = [...sinT.matchAll(/\d{1,2}\s+de\s+[a-z]+\s+(?:de[l]?\s+)?\d{4}|\d{1,2}[/\-.]\d{1,2}[/\-.]\d{4}/gi)];
    const fechas = todas.map((m) => ({ f: fechaDe(m[0]!), i: m.index! })).filter((x) => x.f);
    // Dos fechas sueltas solo son un periodo si avanzan: la misma fecha repetida, o una que
    // retrocede, es casi siempre el lector tropezando con la fecha de emisión del papel.
    if (!desde && fechas[0]) desde = { valor: fechas[0].f!, donde: recorte(sinT, fechas[0].i) };
    if (!hasta && fechas[1] && desde && fechas[1].f! > desde.valor) {
      hasta = { valor: fechas[1].f!, donde: recorte(sinT, fechas[1].i) };
    }
  }
  // Un periodo al revés no se corrige solo: se deja como está para que la verificación lo repare.

  // Los códigos se buscan por su etiqueta y no por su forma: CUI y SNIP son ambos numéricos.
  const codigo = (etiquetas: RegExp): DatoLeido<string> | null => {
    const m = etiquetas.exec(sinT);
    if (!m) return null;
    const num = /\d{4,12}/.exec(sinT.slice(m.index, m.index + 90));
    return num ? { valor: num[0], donde: recorte(sinT, m.index) } : null;
  };

  return {
    esCertificado,
    // «que el (la) Sr(a).», «que él: \n ing. Nombre», «que la señora». El tratamiento es opcional
    // y el nombre puede venir en la línea siguiente, de modo que el salto entra en la marca.
    persona: tras(
      plano,
      /\bque\s+(?:[eé]l|la|el\s*\(la\))\s*:?\s*(?:\(?la\)?\s*)?(?:se[nñ]or[a]?|sr[a]?\s*\(a\)\.?|sr[a]?\.?|ing(?:eniero|eniera)?\.?|arq(?:uitecto|uitecta)?\.?)?\s*:?\s*/i,
      90,
    ),
    empleador:
      // «en representación de JJC Contratistas Generales S.A.» es la forma más clara que hay.
      // La vocal admite el error del OCR: en el papel real salió «representacién».
      tras(plano, /en\s+representaci[oóéè]n\s+de\s+/i, 120) ??
      // Un consorcio lleva «Consorcio» en el nombre: la palabra es parte del dato, no su rótulo.
      tras(plano, /\bconsorcio\b/i, 120, true) ??
      // Con dos puntos obligatorios: en prosa «empresa» y «contratista» son palabras corrientes y
      // enganchaban en cualquier parte del texto («…y de la empresa, aplicando un…»).
      tras(plano, /(?:empresa|raz[oó]n\s+social|contratista|supervisora?)\s*:\s*/i, 120) ??
      membrete(plano),
    obra: tras(plano, /(?:en\s+la\s+obra|obra\s*:|proyecto\s*:|servicio\s+de\s+supervisi[oó]n\s+de\s+la\s+obra)\s*:?\s*/i, 220),
    desde,
    hasta,
    cui: codigo(/\b(?:cui|c[oó]digo\s+[uú]nico(?:\s+de\s+inversiones)?)\b/i),
    snip: codigo(/\b(?:snip|c[oó]digo\s+snip)\b/i),
    colegiatura: codigo(/\b(?:c\.?\s?i\.?\s?p\.?|cap|registro\s+(?:cip|cap))\b/i),
  };
}
