import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

/** Zona horaria de todo el módulo. Las fechas se manejan como texto AAAA-MM-DD en hora de Lima. */
export const ZONA = 'America/Lima';

export type TipoHito = 'CONVOCATORIA' | 'CONSULTAS' | 'INTEGRACION' | 'PRESENTACION' | 'BUENA_PRO' | 'CONSENTIMIENTO';
export type Semaforo = 'ROJO' | 'AMBAR' | 'VERDE' | 'SUSPENDIDO' | 'GRIS' | 'NO_VERIFICADO';

/** Orden en que se busca el próximo plazo (§7, paso 6). */
export const ORDEN_PLAZOS: TipoHito[] = ['CONSULTAS', 'INTEGRACION', 'PRESENTACION', 'BUENA_PRO'];

export interface Umbrales {
  rojo: number;
  ambar: number;
}

export interface HitoFecha {
  tipo: TipoHito;
  fecha: string | null;
}

/** Fecha de hoy en Lima, AAAA-MM-DD. */
export function hoyLima(ahora: Date = new Date()): string {
  return formatInTimeZone(ahora, ZONA, 'yyyy-MM-dd');
}

/** Instantes UTC (ISO) de inicio y fin del día de Lima indicado, para comparar con columnas guardadas en UTC. */
export function limitesDiaLima(dia: string): { desde: string; hasta: string } {
  return {
    desde: fromZonedTime(`${dia}T00:00:00`, ZONA).toISOString(),
    hasta: fromZonedTime(`${sumarDias(dia, 1)}T00:00:00`, ZONA).toISOString(),
  };
}

const aUTC = (f: string): number => {
  const [a, m, d] = f.split('-').map(Number) as [number, number, number];
  return Date.UTC(a, m - 1, d);
};
const DIA = 86_400_000;

export function sumarDias(f: string, n: number): string {
  return new Date(aUTC(f) + n * DIA).toISOString().slice(0, 10);
}

export function esHabil(f: string, feriados: ReadonlySet<string>): boolean {
  const dow = new Date(aUTC(f)).getUTCDay();
  return dow !== 0 && dow !== 6 && !feriados.has(f);
}

/**
 * Días hábiles desde hoy hasta la fecha del plazo: cuenta los días hábiles posteriores a hoy
 * hasta la fecha inclusive. Un plazo que vence hoy da 0; mañana hábil da 1. Fecha pasada da -1.
 */
export function diasHabiles(hoy: string, fecha: string, feriados: ReadonlySet<string>): number {
  if (fecha < hoy) return -1;
  let n = 0;
  for (let f = sumarDias(hoy, 1); f <= fecha; f = sumarDias(f, 1)) {
    if (esHabil(f, feriados)) n++;
  }
  return n;
}

export function semaforoPorDias(dias: number, u: Umbrales): Semaforo {
  if (dias <= u.rojo) return 'ROJO';
  if (dias <= u.ambar) return 'AMBAR';
  return 'VERDE';
}

export interface Plazo {
  proximo_hito: TipoHito | null;
  proximo_plazo: string | null;
  dias_habiles: number | null;
  semaforo: Semaforo;
  confirmar_en_seace: boolean;
}

/**
 * Próximo plazo = primer hito, en el orden consultas → integración → presentación → buena pro,
 * con fecha mayor o igual a hoy. Sin plazo futuro el proceso queda VERDE sin días (en espera de
 * resultados); el ciclo de vida decide si pasa a GRIS o SUSPENDIDO.
 */
export function calcularPlazo(hitos: HitoFecha[], hoy: string, feriados: ReadonlySet<string>, u: Umbrales): Plazo {
  for (const tipo of ORDEN_PLAZOS) {
    const h = hitos.find((x) => x.tipo === tipo);
    if (h?.fecha && h.fecha >= hoy) {
      const dias = diasHabiles(hoy, h.fecha, feriados);
      return {
        proximo_hito: tipo,
        proximo_plazo: h.fecha,
        dias_habiles: dias,
        semaforo: semaforoPorDias(dias, u),
        confirmar_en_seace: dias <= 1,
      };
    }
  }
  return { proximo_hito: null, proximo_plazo: null, dias_habiles: null, semaforo: 'VERDE', confirmar_en_seace: false };
}
