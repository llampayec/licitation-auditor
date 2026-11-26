import type { DB } from '@/lib/db';
import type { CertificadoLeido } from './lecturaIA';
import { parecido } from './analisis';

/**
 * Lo que dice el papel.
 *
 * Una oferta presenta afirmaciones con cuatro campos —persona, obra, cargo y periodo— y el
 * certificado que la sostiene dice su propia versión de esos mismos cuatro. Comprobar es comparar
 * las dos versiones, y para eso la del papel tiene que existir como una sola cosa.
 *
 * Durante un tiempo no existió: el periodo se copiaba a tres columnas de `rep_documentos` y el
 * resto de la lectura se quedaba en `rep_lecturas`, donde ninguna regla la abría. La consecuencia
 * no fue que faltaran reglas; fue que el nombre y el cargo se leían en el cien por ciento de los
 * papeles y no se miraban nunca, porque no estaban donde las reglas miran.
 *
 * El periodo es el único campo con dos procedencias posibles, y ahí manda la persona: una lectura
 * automática no reemplaza a alguien que miró el papel.
 */
export interface LoQueDiceElPapel {
  persona: string | null;
  /** Quién emite el certificado: el consorcio, la constructora o la consultora que lo firma. */
  empleador: string | null;
  obra: string | null;
  cargo: string | null;
  desde: string | null;
  hasta: string | null;
  /**
   * De dónde salió el periodo, que son tres cosas y no dos.
   *
   * `PERSONA` es alguien que miró el papel y lo confirmó. `REGISTRADA` es el periodo que se anotó
   * al armar el repositorio, transcribiendo la oferta: nadie lo volvió a mirar contra el papel,
   * pero tampoco lo leyó una máquina. `AUTOMATICA` es una lectura del reconocimiento o del modelo,
   * y es la única que no puede bloquear una propuesta por sí sola.
   */
  periodoDe: 'PERSONA' | 'REGISTRADA' | 'AUTOMATICA' | null;
  /** La página de la que se tomó la lectura, cuando hubo una. */
  pagina: number | null;
  /** Páginas del documento que todavía nadie leyó. */
  sinLeer: number[];
}

export interface DocumentoDelPapel {
  fuente_id: string | null;
  pagina_desde: number | null;
  pagina_hasta: number | null;
  periodo_desde: string | null;
  periodo_hasta: string | null;
  periodo_origen: string | null;
}

/**
 * Entre las lecturas del documento, la que corresponde a quien lo presenta.
 *
 * Un documento ocupa un rango de páginas y no siempre una sola: un consorcio emite una constancia
 * que cubre a varios de su equipo, y la primera página puede ser la de otra persona. Elegir
 * siempre la primera fue lo que hizo que un certificado archivado bajo un ingeniero pareciera
 * nombrar a otro, cuando lo único que pasaba es que no se habían leído las demás páginas.
 */
export function loQueDiceElPapel(db: DB, doc: DocumentoDelPapel, instruccion: string, deQuien?: string | null): LoQueDiceElPapel {
  const desdePagina = doc.pagina_desde;
  const hastaPagina = doc.pagina_hasta ?? desdePagina;
  /** Qué procedencia tiene el periodo que quedó, según de dónde se haya tomado. */
  const procedencia = (desde: string | null, hasta: string | null, deLaLectura: boolean): LoQueDiceElPapel['periodoDe'] => {
    if (!desde && !hasta) return null;
    if (doc.periodo_origen === 'PERSONA') return 'PERSONA';
    if (deLaLectura || doc.periodo_origen === 'OCR') return 'AUTOMATICA';
    return 'REGISTRADA';
  };

  const vacio: LoQueDiceElPapel = {
    persona: null, empleador: null, obra: null, cargo: null,
    desde: doc.periodo_desde, hasta: doc.periodo_hasta,
    periodoDe: procedencia(doc.periodo_desde, doc.periodo_hasta, false),
    pagina: null, sinLeer: [],
  };
  if (!doc.fuente_id || desdePagina === null || hastaPagina === null) return vacio;

  const paginas: number[] = [];
  for (let p = desdePagina; p <= hastaPagina; p++) paginas.push(p);

  const filas = db
    .prepare(
      `SELECT pagina, datos FROM rep_lecturas
        WHERE fuente_id = ? AND instruccion = ? AND pagina BETWEEN ? AND ? ORDER BY pagina`,
    )
    .all(doc.fuente_id, instruccion, desdePagina, hastaPagina) as { pagina: number; datos: string }[];

  const leidas: { pagina: number; d: CertificadoLeido }[] = [];
  for (const f of filas) {
    try {
      leidas.push({ pagina: f.pagina, d: JSON.parse(f.datos) as CertificadoLeido });
    } catch {
      // una lectura ilegible en la base vale lo mismo que no tenerla
    }
  }
  const sinLeer = paginas.filter((p) => !leidas.some((l) => l.pagina === p));
  const certificados = leidas.filter((l) => l.d.es_certificado);
  if (certificados.length === 0) return { ...vacio, sinLeer };

  // Con varias páginas leídas, gana la que mejor nombra a quien presenta el documento.
  const elegida = deQuien
    ? certificados
        .map((l) => ({ l, p: parecido(l.d.persona, deQuien) }))
        .sort((a, b) => b.p - a.p)[0]!.l
    : certificados[0]!;

  const propio = Boolean(doc.periodo_desde || doc.periodo_hasta);
  const desde = doc.periodo_desde ?? elegida.d.desde;
  const hasta = doc.periodo_hasta ?? elegida.d.hasta;
  return {
    persona: elegida.d.persona,
    empleador: elegida.d.empleador,
    obra: elegida.d.obra,
    cargo: elegida.d.cargo,
    desde,
    hasta,
    periodoDe: procedencia(desde, hasta, !propio),
    pagina: elegida.pagina,
    sinLeer,
  };
}
