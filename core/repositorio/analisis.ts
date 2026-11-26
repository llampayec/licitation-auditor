import type { DB } from '@/lib/db';
import { sinTildes } from '@/core/qc/texto';
import type { Gravedad } from './verificacion';
import type { LecturaCertificado } from './lecturaCertificado';

/**
 * Qué dice un certificado suelto y a quién del repositorio corresponde.
 *
 * Sirve para el papel que llegó por correo y nadie sabe si vale. El análisis hace dos cosas
 * distintas y conviene no mezclarlas: juzga el papel por sí mismo —si está completo, si las fechas
 * tienen sentido, si se pudo leer— y lo busca en el repositorio, para comparar lo que dice contra lo
 * registrado cuando reconoce a la persona y la obra.
 *
 * Nunca decide por su cuenta a quién pertenece: propone candidatos con su parecido y una persona
 * confirma. Un certificado archivado en el profesional equivocado es peor que uno sin archivar.
 */

export type ClaveHallazgo =
  | 'NO_ES_CERTIFICADO'
  | 'ILEGIBLE'
  | 'OCR_DUDOSO'
  | 'SIN_PERIODO'
  | 'PERIODO_INVERTIDO'
  | 'PERSONA_NO_LEIDA'
  | 'PERSONA_DESCONOCIDA'
  | 'PERSONA_AMBIGUA'
  | 'OBRA_NO_LEIDA'
  | 'OBRA_DESCONOCIDA'
  | 'FECHAS_NO_COINCIDEN'
  | 'SIN_COLEGIATURA'
  | 'ANTES_DE_COLEGIATURA';

export interface Hallazgo {
  clave: ClaveHallazgo;
  gravedad: Gravedad;
  que: string;
}

export interface Candidato<T> {
  valor: T;
  /** Cuánto se parece, de 0 a 1. Se muestra para que quien confirma sepa cuánto se está fiando. */
  parecido: number;
}

export interface PersonaRepo {
  id: string;
  nombres: string;
  fecha_colegiatura: string | null;
}

export interface ObraRepo {
  id: string;
  objeto: string;
  contratante: string | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
}

const PALABRAS_VACIAS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'y', 'en', 'para', 'por', 'con', 'al', 'tramo', 'obra',
  'proyecto', 'servicio', 'servicios', 'supervision', 'consorcio', 'empresa', 'sac', 'sa', 'srl',
]);

/** Las palabras que discriminan: sin tildes, en minúsculas y sin las que aparecen en todos los nombres. */
export function fichas(t: string | null): Set<string> {
  if (!t) return new Set();
  return new Set(
    sinTildes(t)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length > 2 && !PALABRAS_VACIAS.has(p)),
  );
}

/**
 * Cuánto se parecen dos textos, midiendo contra el más corto.
 *
 * Medir contra el más corto es a propósito: el nombre oficial de una obra es largo y el del
 * certificado es un resumen, de modo que medir contra el largo castigaría al resumen por ser breve.
 */
export function parecido(a: string | null, b: string | null): number {
  const x = fichas(a);
  const y = fichas(b);
  if (x.size === 0 || y.size === 0) return 0;
  let comunes = 0;
  for (const p of x) if (y.has(p)) comunes++;
  return comunes / Math.min(x.size, y.size);
}

/** Los profesionales que podrían ser, de más parecido a menos. Vacío si ninguno llega al mínimo. */
export function candidatosPersona(nombreLeido: string | null, gente: PersonaRepo[], minimo = 0.5): Candidato<PersonaRepo>[] {
  if (!nombreLeido) return [];
  return gente
    .map((p) => ({ valor: p, parecido: parecido(nombreLeido, p.nombres) }))
    .filter((c) => c.parecido >= minimo)
    .sort((a, b) => b.parecido - a.parecido)
    .slice(0, 5);
}

/**
 * Las obras que podrían ser. El contratante cuenta como media coincidencia más.
 *
 * Que el empleador del papel sea el contratante registrado es la señal más fuerte que hay, porque
 * los nombres de obra se parecen entre sí y los de los consorcios no.
 */
export function candidatosObra(l: LecturaCertificado, obras: ObraRepo[], minimo = 0.34): Candidato<ObraRepo>[] {
  return obras
    .map((o) => {
      const porObra = parecido(l.obra?.valor ?? null, o.objeto);
      const porContratante = parecido(l.empleador?.valor ?? null, o.contratante);
      return { valor: o, parecido: Math.min(1, porObra + porContratante * 0.5) };
    })
    .filter((c) => c.parecido >= minimo)
    .sort((a, b) => b.parecido - a.parecido)
    .slice(0, 5);
}

export interface Legibilidad {
  paginas: number;
  porOcr: number;
  confianza: number | null;
  /** Páginas de las que no se sacó texto útil, por capa de texto ni por reconocimiento. */
  ilegibles?: number;
}

/**
 * Cuándo un candidato es *el* candidato.
 *
 * Comparar conjuntos de palabras no distingue el orden, de modo que dos personas con los mismos
 * apellidos invertidos empatan en 1.00. Ante un empate no se elige: elegir en silencio entre dos
 * personas reales es exactamente el error que archiva un certificado en la ficha equivocada.
 */
export function unico<T>(c: Candidato<T>[], margen = 0.08): T | null {
  if (c.length === 0) return null;
  if (c.length === 1) return c[0]!.valor;
  return c[0]!.parecido - c[1]!.parecido >= margen ? c[0]!.valor : null;
}

/**
 * Qué pasa cuando dos obras del mismo profesional se llaman igual.
 *
 * Ocurre de verdad y no es un error de los datos: un especialista hace dos tramos seguidos de la
 * misma supervisión, y en el repositorio quedan dos obras con el nombre idéntico y periodos
 * distintos. Comparar nombres no puede separarlas, y hace bien en no intentarlo.
 *
 * Lo que sí las separa es el periodo, y el papel lo trae. Solo se mira una fecha exacta —el
 * inicio o el fin—, nunca un parecido: una tolerancia inventada aquí volvería a ser una
 * adivinanza, que es lo que el empate existe para evitar.
 *
 * Y hay un desenlace que no es elegir: cuando una obra coincide por el inicio y otra distinta por
 * el fin, el certificado cubre a las dos. Decirlo vale más que escoger una.
 */
export type Desempate<T> = { tipo: 'gana'; valor: T } | { tipo: 'cubre_varias'; valores: T[] } | null;

export function desempatarPorPeriodo(
  empatados: ObraRepo[],
  desde: string | null,
  hasta: string | null,
): Desempate<ObraRepo> {
  if (!desde && !hasta) return null;
  const porInicio = empatados.filter((o) => desde && o.fecha_inicio === desde);
  const porFin = empatados.filter((o) => hasta && o.fecha_fin === hasta);
  const tocados = [...new Set([...porInicio, ...porFin])];
  if (tocados.length === 0) return null;
  if (tocados.length === 1) return { tipo: 'gana', valor: tocados[0]! };
  return { tipo: 'cubre_varias', valores: tocados };
}

/** Los reparos del papel y del cruce. Ordenados por gravedad, como en la verificación. */
export function hallazgos(
  l: LecturaCertificado,
  leg: Legibilidad,
  persona: PersonaRepo | null,
  obra: ObraRepo | null,
  personasEmpatadas = 0,
): Hallazgo[] {
  const h: Hallazgo[] = [];

  if (!l.esCertificado) {
    h.push({
      clave: 'NO_ES_CERTIFICADO',
      gravedad: 'FALTA_DATO',
      que: 'El texto no se presenta como certificado de trabajo ni como constancia: puede ser otro documento o no haberse leído bien',
    });
  }
  if (leg.ilegibles && leg.ilegibles >= leg.paginas && leg.paginas > 0) {
    h.push({
      clave: 'ILEGIBLE',
      gravedad: 'BLOQUEA',
      que: 'No se pudo sacar texto del archivo: ni tiene capa de texto ni el reconocimiento de imagen devolvió nada, de modo que nada de lo de arriba se leyó del papel',
    });
  } else if (leg.ilegibles) {
    h.push({
      clave: 'ILEGIBLE',
      gravedad: 'FALTA_DATO',
      que: `${leg.ilegibles} de ${leg.paginas} páginas no se pudieron leer: lo que digan esas páginas no está en este análisis`,
    });
  } else if (leg.paginas > 0 && leg.porOcr === leg.paginas) {
    h.push({
      clave: 'ILEGIBLE',
      gravedad: 'FALTA_DATO',
      que: 'El archivo no tiene texto: todo se leyó por reconocimiento de imagen, de modo que conviene comprobar cada dato contra el papel',
    });
  }
  if (leg.confianza !== null && leg.confianza < 75) {
    h.push({
      clave: 'OCR_DUDOSO',
      gravedad: 'FALTA_DATO',
      que: `El reconocimiento de imagen quedó en ${Math.round(leg.confianza)} % de confianza: los datos leídos no se pueden dar por buenos sin mirar el papel`,
    });
  }

  if (!l.persona) h.push({ clave: 'PERSONA_NO_LEIDA', gravedad: 'FALTA_DATO', que: 'No se pudo leer de quién es el certificado' });
  else if (personasEmpatadas > 1) {
    h.push({
      clave: 'PERSONA_AMBIGUA',
      gravedad: 'FALTA_DATO',
      que: `«${l.persona.valor}» se parece igual a ${personasEmpatadas} personas del repositorio: hay que elegir a mano de quién es`,
    });
  } else if (!persona) h.push({ clave: 'PERSONA_DESCONOCIDA', gravedad: 'FALTA_DATO', que: `«${l.persona.valor}» no está en el repositorio: habría que crearlo antes de archivar el certificado` });

  if (!l.obra) h.push({ clave: 'OBRA_NO_LEIDA', gravedad: 'FALTA_DATO', que: 'No se pudo leer en qué obra trabajó' });
  else if (!obra) h.push({ clave: 'OBRA_DESCONOCIDA', gravedad: 'FALTA_DATO', que: 'La obra del certificado no coincide con ninguna experiencia registrada de esa persona' });

  if (!l.desde || !l.hasta) {
    h.push({ clave: 'SIN_PERIODO', gravedad: 'BLOQUEA', que: 'El certificado no dice un periodo completo: sin fechas no acredita tiempo de experiencia' });
  } else if (l.hasta.valor < l.desde.valor) {
    h.push({ clave: 'PERIODO_INVERTIDO', gravedad: 'BLOQUEA', que: `El periodo termina antes de empezar (${l.desde.valor} a ${l.hasta.valor}): hay un error en el papel o en la lectura` });
  }

  if (obra && l.desde && l.hasta) {
    const desdeMal = obra.fecha_inicio && l.desde.valor !== obra.fecha_inicio;
    const hastaMal = obra.fecha_fin && l.hasta.valor !== obra.fecha_fin;
    if (desdeMal || hastaMal) {
      h.push({
        clave: 'FECHAS_NO_COINCIDEN',
        gravedad: 'BLOQUEA',
        que: `El certificado dice ${l.desde.valor} a ${l.hasta.valor} y la experiencia registrada dice ${obra.fecha_inicio ?? '—'} a ${obra.fecha_fin ?? '—'}`,
      });
    }
  }

  if (persona && !persona.fecha_colegiatura) {
    h.push({ clave: 'SIN_COLEGIATURA', gravedad: 'FALTA_DATO', que: 'Esa persona no tiene fecha de colegiatura registrada: sin ella la experiencia no se puede computar' });
  } else if (persona?.fecha_colegiatura && l.desde && l.desde.valor < persona.fecha_colegiatura) {
    h.push({ clave: 'ANTES_DE_COLEGIATURA', gravedad: 'RESTA', que: `El certificado empieza el ${l.desde.valor}, antes de la colegiatura del ${persona.fecha_colegiatura}` });
  }

  const orden: Gravedad[] = ['BLOQUEA', 'RESTA', 'FALTA_DATO'];
  return h.sort((a, b) => orden.indexOf(a.gravedad) - orden.indexOf(b.gravedad));
}

export interface Analisis {
  lectura: LecturaCertificado;
  legibilidad: Legibilidad;
  personas: Candidato<PersonaRepo>[];
  obras: Candidato<ObraRepo>[];
  hallazgos: Hallazgo[];
}

/** El análisis completo: lee el repositorio, propone y reporta. */
export function analizar(db: DB, lectura: LecturaCertificado, legibilidad: Legibilidad): Analisis {
  const gente = db.prepare('SELECT id, nombres, fecha_colegiatura FROM rep_profesionales').all() as PersonaRepo[];
  const personas = candidatosPersona(lectura.persona?.valor ?? null, gente);
  const elegida = unico(personas);
  const empatadas = elegida ? 0 : personas.filter((c) => c.parecido === personas[0]?.parecido).length;

  const obrasDe = elegida
    ? (db
        .prepare('SELECT id, objeto, contratante, fecha_inicio, fecha_fin FROM rep_experiencias WHERE profesional_id = ?')
        .all(elegida.id) as ObraRepo[])
    : [];
  const obras = candidatosObra(lectura, obrasDe);

  return {
    lectura,
    legibilidad,
    personas,
    obras,
    hallazgos: hallazgos(lectura, legibilidad, elegida, unico(obras), empatadas),
  };
}
