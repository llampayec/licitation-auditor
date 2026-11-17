import type { DB } from '@/lib/db';
import type { Umbrales } from '../engine/deadlines';
import { registrarHistorial } from './repo';

export interface FeriadoConfig {
  fecha: string;
  nombre: string;
}

export interface ConfigCartera {
  umbrales: Umbrales;
  feriados: FeriadoConfig[];
  feriadosSet: ReadonlySet<string>;
  destinatarios: string[];
  revision_tarde: boolean;
  revision: { dias_plazo: number; vigencia_dias: number; periodica_dias: number };
}

export function leerConfiguracion(db: DB): ConfigCartera {
  const filas = db.prepare('SELECT clave, valor FROM configuracion').all() as { clave: string; valor: string }[];
  const m = new Map(filas.map((f) => [f.clave, f.valor]));
  const feriados = JSON.parse(m.get('feriados') ?? '[]') as FeriadoConfig[];
  return {
    umbrales: { rojo: Number(m.get('umbral_rojo') ?? 2), ambar: Number(m.get('umbral_ambar') ?? 5) },
    feriados,
    feriadosSet: new Set(feriados.map((f) => f.fecha)),
    destinatarios: JSON.parse(m.get('destinatarios') ?? '[]') as string[],
    revision_tarde: m.get('revision_tarde') === 'true',
    revision: {
      dias_plazo: Number(m.get('revision_dias_plazo') ?? 5),
      vigencia_dias: Number(m.get('revision_vigencia_dias') ?? 2),
      periodica_dias: Number(m.get('revision_periodica_dias') ?? 10),
    },
  };
}

/** Cambio de configuración por un administrador; queda en el historial con proceso_id = NULL. */
export function guardarConfiguracion(db: DB, clave: string, valor: string, usuarioId: string): void {
  db.transaction(() => {
    const anterior = (db.prepare('SELECT valor FROM configuracion WHERE clave = ?').get(clave) as { valor: string } | undefined)?.valor;
    if (anterior === valor) return;
    db.prepare('INSERT INTO configuracion (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor').run(clave, valor);
    registrarHistorial(db, { autor: usuarioId, proceso_id: null, campo: clave, valor_anterior: anterior, valor_nuevo: valor, tipo: 'CONFIGURACION' });
  })();
}
