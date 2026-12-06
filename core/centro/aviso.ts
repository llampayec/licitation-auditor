import type { DB } from '@/lib/db';
import { desdeCuando, tieneMarca } from './novedades';
import { queCambio } from './inicio';

/**
 * El aviso emergente de cambios: un resumen y un enlace, no la lista.
 *
 * Willy pidió mantenerlo (2026-12-06) pero sin que vuelva a ser la enumeración de todo lo que hay
 * por revisar: eso ya está en «Cambió desde que usted miró» del Centro de control, con las mismas
 * reglas. El aviso cuenta lo mismo que esa lista, por tipo, y lleva a ella.
 *
 * Aparece sólo cuando hay un cambio en la cartera posterior a la última vez que esta persona lo
 * cerró. Lo nuevo del radar no lo dispara: entra todos los días, y un aviso diario por eso se
 * aprende a cerrar sin leer. Va en el resumen, en una línea.
 *
 * Cerrarlo no es «marcar visto»: la lista del Centro sigue igual hasta que la persona la marque.
 * El acuse se guarda por persona en `configuracion`, que ya guarda estado de este tipo.
 */

export interface ResumenAviso {
  /** Desde cuándo cuenta la lista a la que lleva: la marca de la persona, o la última semana. */
  desde: string;
  marco: boolean;
  /** Convocatorias de la cartera con al menos una fecha movida. */
  conFechas: number;
  /** Con avisos del SEACE (postergación, elevación, integración…) y sin fechas movidas. */
  conAvisos: number;
  /** Con otros cambios: una fecha que apareció, un monto, una decisión de otra persona. */
  otras: number;
  radarNuevas: number;
  radarCerradas: number;
  /** El último cambio: identifica la tanda para apartarla sin acusarla. */
  firma: string;
}

const clave = (usuario: string) => `aviso_cambios_cerrado:${usuario}`;

export function avisoCerradoEn(db: DB, usuario: string): string | null {
  return (db.prepare('SELECT valor FROM configuracion WHERE clave = ?').get(clave(usuario)) as { valor: string } | undefined)?.valor ?? null;
}

export function cerrarAviso(db: DB, usuario: string, cuando: string): void {
  db.prepare('INSERT INTO configuracion (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor').run(clave(usuario), cuando);
}

export function resumenAviso(db: DB, usuario: string): ResumenAviso | null {
  const desde = desdeCuando(db, usuario);
  const c = queCambio(db, usuario, desde, { convocatorias: 10_000, porConvocatoria: 100 });
  if (c.convocatorias.length === 0) return null;
  const cerrado = avisoCerradoEn(db, usuario);
  const ultima = c.convocatorias.reduce((m, x) => (x.ultima > m ? x.ultima : m), '');
  if (cerrado && ultima <= cerrado) return null;

  const tiene = (x: (typeof c.convocatorias)[number], tono: string) => x.lineas.some((l) => l.tono === tono);
  const conFechas = c.convocatorias.filter((x) => tiene(x, 'FECHA')).length;
  const conAvisos = c.convocatorias.filter((x) => !tiene(x, 'FECHA') && tiene(x, 'AVISO')).length;
  return {
    desde,
    marco: tieneMarca(db, usuario),
    conFechas,
    conAvisos,
    otras: c.convocatorias.length - conFechas - conAvisos,
    radarNuevas: c.radarNuevas.total,
    radarCerradas: c.radarCerradas,
    firma: ultima,
  };
}
