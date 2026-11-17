/**
 * El único lugar donde se decide cómo se ve una fecha. Antes había cuatro juegos de nombres de días y meses
 * repartidos por la plataforma, con convenciones que no coincidían («set» en un sitio, «Setiembre» en otro),
 * y fechas ISO impresas tal cual en pantalla.
 *
 * Las fechas de la plataforma son días, no instantes: se guardan como AAAA-MM-DD y se leen sin zona horaria,
 * porque el 17 de noviembre es el 17 de noviembre a cualquier hora. Solo `fechaHora` trabaja con instantes,
 * y ahí sí interesa la hora de Lima.
 */

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const DIAS_LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

const partes = (f: string) => {
  const [a, m, d] = f.slice(0, 10).split('-').map(Number) as [number, number, number];
  return { a, m, d, dow: new Date(Date.UTC(a, m - 1, d)).getUTCDay() };
};

const valida = (f: string | null | undefined): f is string => !!f && /^\d{4}-\d{2}-\d{2}/.test(f);

/** '2026-11-17' → 'mar 17 nov'. Para tablas, chips y listas. */
export function dia(f: string | null | undefined, vacio = '—'): string {
  if (!valida(f)) return vacio;
  const p = partes(f);
  return `${DIAS[p.dow]} ${p.d} ${MESES[p.m - 1]}`;
}

/** '2026-11-17' → 'mar 17'. Solo donde el mes ya está dicho, como dentro de una semana. */
export function diaSinMes(f: string | null | undefined, vacio = '—'): string {
  if (!valida(f)) return vacio;
  const p = partes(f);
  return `${DIAS[p.dow]} ${p.d}`;
}

/** '2026-11-17' → 'martes 17 de noviembre'. Para cabeceras y prosa. */
export function diaLargo(f: string | null | undefined, vacio = '—'): string {
  if (!valida(f)) return vacio;
  const p = partes(f);
  return `${DIAS_LARGOS[p.dow]} ${p.d} de ${MESES_LARGOS[p.m - 1]}`;
}

/** Un instante guardado en ISO → '17 nov, 08:06'. En hora de Lima, que es la del equipo. */
export function fechaHora(iso: string | null | undefined, vacio = '—'): string {
  if (!iso) return vacio;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return vacio;
  const f = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return f.replace(/\./g, '').replace(',', ',');
}

/** El día de Lima de un instante ISO: '2026-11-17T04:30:00Z' → '2026-11-16'. */
export const diaDe = (iso: string): string => new Date(Date.parse(iso) - 5 * 3600_000).toISOString().slice(0, 10);

/**
 * Cómo de lejos queda una fecha, en palabras: 'hoy', 'mañana', 'en 3 días', 'ayer', 'hace 2 días'.
 * Son días de calendario, no hábiles: para plazos de trabajo está `diasHabiles`.
 */
export function relativo(f: string | null | undefined, hoy: string, vacio = '—'): string {
  if (!valida(f)) return vacio;
  const dias = Math.round((Date.parse(f.slice(0, 10)) - Date.parse(hoy.slice(0, 10))) / 86_400_000);
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'mañana';
  if (dias === -1) return 'ayer';
  return dias > 0 ? `en ${dias} días` : `hace ${-dias} días`;
}

/**
 * 'hoy' / 'mañana' / 'ayer' cuando la palabra ubica mejor que la fecha, y si no la fecha misma.
 * `formato` elige con qué forma se escribe esa fecha (`dia` por defecto, `diaSinMes` donde el mes ya está en pantalla).
 */
export function cuando(f: string | null | undefined, hoy: string, formato: (f: string) => string = dia, vacio = '—'): string {
  if (!valida(f)) return vacio;
  const r = relativo(f, hoy);
  return r === 'hoy' || r === 'mañana' || r === 'ayer' ? r : formato(f);
}

/** El nombre largo del mes de una fecha: '2026-11-17' → 'noviembre'. */
export const mesLargo = (f: string): string => MESES_LARGOS[partes(f).m - 1]!;

/** El número de día del mes, sin ceros delante. */
export const numeroDia = (f: string): number => partes(f).d;

/** Si dos fechas caen en el mismo mes. */
export const mismoMes = (a: string, b: string): boolean => a.slice(0, 7) === b.slice(0, 7);

/** El mes y el año como título de un calendario: '2026-11-17' → 'Noviembre 2026'. */
export function mesTitulo(f: string): string {
  const m = mesLargo(f);
  return `${m[0]!.toUpperCase()}${m.slice(1)} ${f.slice(0, 4)}`;
}
