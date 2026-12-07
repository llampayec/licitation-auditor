import type { DB } from '@/lib/db';
import { ClienteOcds } from '@/core/cartera/ocds/client';
import { buscarOportunidades, ubicadorDe } from './busqueda';
import { configIA } from '@/core/qc/ia/cliente';
import { buscarEnFuentesWeb, type Lector } from './fuentesWeb';
import { lectorReal } from './lectorWeb';
import { mantenerClasificacion } from './reclasificacion';
import { incorporarRadar, type Incorporacion } from './incorporacion';

/**
 * Búsqueda diaria de oportunidades: convocatorias del SEACE (datos abiertos del OECE, con los criterios de GBO)
 * y procesos de Obras por Impuestos. Corre sola una vez al día a la hora configurada, mientras la
 * plataforma esté encendida.
 *
 * Obras por Impuestos se lee de las búsquedas de gob.pe registradas en `fuentes_web` (clase OXI):
 * el código abre cada página y el modelo configurado (hoy Groq) sólo extrae las convocatorias del
 * texto (`fuentesWeb.ts`). Hasta el 2026-12-06 se le pedía a Claude que buscara en internet
 * (`oxi.ts`, retirado), que necesitaba una clave que la plataforma no tenía: cada día se saltaba.
 */

export interface UltimaBusqueda {
  en: string;
  seace: { revisadas: number; nuevas: number; error?: string };
  /** `fuentes` y `fallidas`: cuántas páginas de gob.pe se intentaron leer y cuántas fallaron. */
  oxi: { revisadas: number; nuevas: number; error?: string; omitida?: string; fuentes?: number; fallidas?: number };
  /** Lo que entró a la cartera desde el radar principal, lo que se cerró sin GBO y lo que pasó solo de En preparación a Presentada. */
  cartera?: Incorporacion & { error?: string };
}

const CLAVE = 'busqueda_ultima';
let enCurso: Promise<UltimaBusqueda> | null = null;

export function ultimaBusqueda(db: DB): UltimaBusqueda | null {
  const fila = db.prepare(`SELECT valor FROM configuracion WHERE clave = ?`).get(CLAVE) as { valor: string } | undefined;
  try {
    return fila ? (JSON.parse(fila.valor) as UltimaBusqueda) : null;
  } catch {
    return null;
  }
}

export const busquedaEnCurso = () => enCurso !== null;

export function buscarHoy(db: DB, opciones: { cliente?: ClienteOcds; lector?: Lector } = {}): Promise<UltimaBusqueda> {
  enCurso ??= (async () => {
    const r: UltimaBusqueda = { en: new Date().toISOString(), seace: { revisadas: 0, nuevas: 0 }, oxi: { revisadas: 0, nuevas: 0 } };
    try {
      const cliente = opciones.cliente ?? new ClienteOcds();
      const s = await buscarOportunidades(db, cliente, { ubicar: ubicadorDe(cliente) });
      r.seace = { revisadas: s.revisadas, nuevas: s.nuevas };
      await mantenerClasificacion(db, cliente, new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10));
    } catch (e) {
      r.seace.error = e instanceof Error ? e.message : String(e);
    }
    try {
      // Sin modelo configurado el proveedor cae en «simulado», que inventa respuestas para probar
      // pantallas: leer gob.pe con él guardaría convocatorias falsas. Se dice y no se busca.
      if (!opciones.lector && configIA().proveedor === 'simulado') {
        r.oxi.omitida = 'No hay modelo configurado (AI_PROVIDER y su clave en .env): sin él no se leen las páginas de gob.pe.';
      } else {
        const w = await buscarEnFuentesWeb(db, opciones.lector ?? lectorReal(), { clases: ['OXI'] });
        const fallas = w.por_fuente.filter((f) => f.error);
        r.oxi = { revisadas: w.revisadas, nuevas: w.nuevas, fuentes: w.por_fuente.length, fallidas: fallas.length };
        // Una fuente que falla no tapa a las otras, pero se dice: si fallan todas, la búsqueda falló.
        if (fallas.length) r.oxi.error = fallas.map((f) => `${f.fuente}: ${f.error}`).join(' · ');
        if (w.por_fuente.length === 0) r.oxi.omitida = 'No hay fuentes de Obras por Impuestos activas.';
      }
    } catch (e) {
      r.oxi.error = e instanceof Error ? e.message : String(e);
    }
    // Después de las dos búsquedas y de la reclasificación: entra a la cartera lo que hoy es radar
    // principal, con las señales de cierre ya anotadas.
    try {
      r.cartera = incorporarRadar(db, new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10));
    } catch (e) {
      r.cartera = { nuevas: 0, enlazadas: 0, cerradas: 0, presentadas: 0, sinResultado: 0, postergadas: 0, error: e instanceof Error ? e.message : String(e) };
    }
    db.prepare(`INSERT OR REPLACE INTO configuracion (clave, valor) VALUES (?, ?)`).run(CLAVE, JSON.stringify(r));
    return r;
  })().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

/** ¿Toca la búsqueda del día? Una vez al día, desde la hora configurada (hora de Lima). */
export function tocaBuscar(db: DB, ahora = new Date()): boolean {
  const lima = new Date(ahora.getTime() - 5 * 3600_000).toISOString();
  const hoy = lima.slice(0, 10);
  const hora = ((db.prepare(`SELECT valor FROM configuracion WHERE clave = 'busqueda_hora'`).get() as { valor: string } | undefined)?.valor ?? '08:00').slice(0, 5);
  if (lima.slice(11, 16) < hora) return false;
  const ultima = ultimaBusqueda(db);
  return !ultima || new Date(Date.parse(ultima.en) - 5 * 3600_000).toISOString().slice(0, 10) < hoy;
}
