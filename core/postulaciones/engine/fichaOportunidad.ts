import type { DB } from '@/lib/db';
import type { HitoFuente } from '@/core/cartera/engine/diff';
import type { FilaCronogramaFicha } from '@/core/cartera/engine/ficha_parser';
import { raizNomenclatura } from '@/core/cartera/engine/lifecycle';
import type { Oportunidad } from '../db/schema';
import { normalizar } from './busqueda';
import { reclasificar } from './reclasificacion';

/**
 * La ficha del SEACE aplicada a una oportunidad detectada.
 *
 * La extensión manda el cronograma que una persona abrió en la ficha. Si la nomenclatura es de un
 * proceso de la cartera, lo atiende la ruta de la cartera como siempre; si no, llega acá. Lo que se
 * guarda son las tres fechas que la ficha sabe mejor que los datos abiertos —fin de consultas,
 * integración y, sobre todo, presentación, que sólo está en la ficha— y la lectura misma, tal cual.
 */

/** Entidades del buscador del SEACE y del OCDS escritas distinto («Sede Central» / «SEDE CENTRAL»). */
function mismaEntidad(a: string | null, b: string | null): boolean {
  const x = normalizar(a);
  const y = normalizar(b);
  return !x || !y || x === y || x.includes(y) || y.includes(x);
}

export type Busqueda =
  | { tipo: 'UNA'; oportunidad: Oportunidad }
  | { tipo: 'VARIAS'; entidades: string[] }
  | { tipo: 'NINGUNA' };

/**
 * La oportunidad a la que corresponde una ficha.
 *
 * La nomenclatura no es única en el país: el 6/12/2026 quince códigos de la cola los compartían
 * entidades distintas. La entidad viene de la fila del buscador en la que la persona hizo clic, y
 * desempata. Si aun así quedan varias, no se elige: se devuelve la lista y la persona decide.
 * Primero se busca la nomenclatura exacta y después la raíz, porque la ficha de una reconvocatoria
 * (-2) corresponde a la fila del mismo proceso detectada como -1.
 */
export function oportunidadParaFicha(db: DB, nomenclatura: string, entidad: string | null): Busqueda {
  const todas = db.prepare('SELECT * FROM oportunidades WHERE nomenclatura IS NOT NULL').all() as Oportunidad[];
  const raiz = raizNomenclatura(nomenclatura);
  const exactas = todas.filter((o) => o.nomenclatura === nomenclatura);
  const candidatas = (exactas.length > 0 ? exactas : todas.filter((o) => raizNomenclatura(String(o.nomenclatura)) === raiz)).filter(
    (o) => mismaEntidad(o.entidad, entidad),
  );
  if (candidatas.length === 0) return { tipo: 'NINGUNA' };
  // Entre varias del mismo proceso, la que sigue abierta en la bandeja.
  const abiertas = candidatas.filter((o) => o.estado === 'NUEVA' && !o.senal_cierre);
  const quedan = abiertas.length > 0 ? abiertas : candidatas;
  if (quedan.length === 1) return { tipo: 'UNA', oportunidad: quedan[0]! };
  return { tipo: 'VARIAS', entidades: [...new Set(quedan.map((o) => o.entidad ?? '(sin entidad)'))] };
}

export interface DetalleFicha {
  tipo: 'CONSULTAS' | 'INTEGRACION' | 'PRESENTACION';
  clase: 'NUEVA' | 'CAMBIO' | 'IGUAL';
  antes: string | null;
  despues: string | null;
}

const COLUMNA = { CONSULTAS: 'consultas_fin', INTEGRACION: 'integracion', PRESENTACION: 'presentacion' } as const;

/**
 * Guarda la lectura y aplica sus fechas a la oportunidad, en una transacción.
 *
 * La ficha manda sobre lo que había, venga de los datos abiertos o de una lectura anterior: es la
 * fuente autoritativa y la trajo una persona que la miró. Después de esto los datos abiertos dejan
 * de escribir estas fechas (ver revisarRegistros). La vigencia se recalcula al momento, porque la
 * presentación decide si la convocatoria sigue viva.
 */
export function aplicarFichaAOportunidad(
  db: DB,
  o: Oportunidad,
  hitos: HitoFuente[],
  lectura: { usuario: string; nomenclatura: string; cronograma: FilaCronogramaFicha[]; html_hash: string | null; ahora: string; hoy: string },
): DetalleFicha[] {
  return db.transaction(() => {
    db.prepare(
      `INSERT INTO capturas_ficha_oportunidad (oportunidad_id, capturado_en, usuario, nomenclatura, cronograma, html_hash)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(o.id, lectura.ahora, lectura.usuario, lectura.nomenclatura, JSON.stringify(lectura.cronograma), lectura.html_hash);

    const actual = db.prepare('SELECT * FROM oportunidades WHERE id = ?').get(o.id) as Oportunidad & { presentacion_hora?: string | null };
    const detalle: DetalleFicha[] = [];
    const cambios: Record<string, string | null> = {};

    for (const tipo of ['CONSULTAS', 'INTEGRACION', 'PRESENTACION'] as const) {
      const h = hitos.find((x) => x.tipo === tipo);
      if (!h?.fecha) continue;
      const columna = COLUMNA[tipo];
      const antes = tipo === 'PRESENTACION'
        ? [actual.presentacion, actual.presentacion_hora].filter(Boolean).join(' ') || null
        : ((actual[columna] as string | null | undefined) ?? null);
      const despues = tipo === 'PRESENTACION' ? [h.fecha, h.hora].filter(Boolean).join(' ') : h.fecha;
      detalle.push({ tipo, clase: antes === null ? 'NUEVA' : antes === despues ? 'IGUAL' : 'CAMBIO', antes, despues });
      cambios[columna] = h.fecha;
      if (tipo === 'PRESENTACION') cambios.presentacion_hora = h.hora ?? null;
    }

    const columnas = Object.keys(cambios);
    db.prepare(
      `UPDATE oportunidades SET ${[...columnas.map((c) => `${c} = @${c}`), 'ficha_leida_en = @ahora'].join(', ')} WHERE id = @id`,
    ).run({ ...cambios, ahora: lectura.ahora, id: o.id });
    reclasificar(db, lectura.hoy, [o.id]);
    return detalle;
  })();
}
