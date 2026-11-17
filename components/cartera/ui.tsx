import Link from 'next/link';
import type { Proceso } from '@/core/cartera/db/schema';

export const NOMBRE_HITO: Record<string, string> = {
  CONVOCATORIA: 'Convocatoria',
  CONSULTAS: 'Consultas y observaciones',
  INTEGRACION: 'Integración de bases',
  PRESENTACION: 'Presentación de propuestas',
  BUENA_PRO: 'Buena pro',
  CONSENTIMIENTO: 'Consentimiento',
};

export const HITO_CORTO: Record<string, string> = {
  CONSULTAS: 'Consultas',
  INTEGRACION: 'Integración',
  PRESENTACION: 'Presentación',
  BUENA_PRO: 'Buena pro',
};

export const NOMBRE_ETAPA: Record<string, string> = {
  CONVOCADO: 'Convocado',
  CONSULTAS_OBSERVACIONES: 'Consultas y observaciones',
  INTEGRACION: 'Integración',
  PRESENTACION: 'Presentación',
  EVALUACION: 'Evaluación',
  BUENA_PRO_OTORGADA: 'Buena pro otorgada',
  BUENA_PRO_CONSENTIDA: 'Buena pro consentida',
  SUSPENDIDO: 'Suspendido',
  DESIERTO: 'Desierto',
  NULO: 'Nulo',
  CANCELADO: 'Cancelado',
};

export const NOMBRE_DECISION: Record<string, string> = {
  POR_REVISAR: 'Por evaluar',
  EVALUANDO: 'Evaluando',
  PARTICIPAR: 'Participar',
  PRESENTADO: 'Presentado',
  DESCARTADO: 'Descartado',
};

export const NOMBRE_FUENTE: Record<string, string> = {
  SEACE: 'Datos abiertos OECE',
  FICHA_SEACE: 'Ficha del SEACE',
  CORREO_SEACE: 'Correo del SEACE',
  MANUAL: 'Ingreso manual',
  MIGRACION: 'Excel anterior',
};

const SEMAFORO: Record<string, { texto: string; clase: string }> = {
  ROJO: { texto: 'Urgente', clase: 'bg-[var(--rojo-suave)] text-[var(--rojo)] ring-[var(--rojo)]/25' },
  AMBAR: { texto: 'Esta semana', clase: 'bg-[var(--ambar-suave)] text-[var(--ambar)] ring-[var(--ambar)]/25' },
  VERDE: { texto: 'En plazo', clase: 'bg-[var(--verde-suave)] text-[var(--verde)] ring-[var(--verde)]/25' },
  SUSPENDIDO: { texto: 'Suspendido', clase: 'bg-slate-100 text-slate-700 ring-slate-300' },
  GRIS: { texto: 'Cerrado', clase: 'bg-stone-100 text-stone-500 ring-stone-300' },
  NO_VERIFICADO: { texto: 'Sin verificar', clase: 'bg-violet-50 text-violet-700 ring-violet-300' },
};

export function Semaforo({ valor, sinPlazo }: { valor: Proceso['semaforo']; sinPlazo?: boolean }) {
  if (valor === 'VERDE' && sinPlazo) {
    return <span className="inline-flex items-center rounded-md bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-600 ring-1 ring-stone-300">Sin plazos próximos</span>;
  }
  const s = SEMAFORO[valor ?? ''] ?? { texto: '—', clase: 'bg-stone-100 text-stone-500 ring-stone-300' };
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ${s.clase}`}>{s.texto}</span>;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** '2026-11-09' → 'lun 9 nov' */
export function fechaCorta(f: string | null | undefined): string {
  if (!f) return '—';
  const [a, m, d] = f.slice(0, 10).split('-').map(Number) as [number, number, number];
  const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return `${DIAS[dow]} ${d} ${MESES[m - 1]}`;
}

/** '2026-11-09' → '09/11/2026' */
export function fechaPeru(f: string | null | undefined): string {
  if (!f) return '—';
  const [a, m, d] = f.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

export function fechaHora(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
}

export function soles(v: number | null, moneda?: string | null): string {
  if (v === null || v === undefined) return '—';
  const s = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 }).format(v);
  return `${moneda && moneda !== 'PEN' ? moneda + ' ' : 'S/ '}${s}`;
}

/** '0' → 'vence hoy'; '1' → 'falta 1 día'; '3' → 'faltan 3 días' (hábiles). */
export function faltanTexto(d: number | null): string {
  if (d === null) return '';
  if (d <= 0) return 'vence hoy';
  return d === 1 ? 'falta 1 día' : `faltan ${d} días`;
}

export function diasTexto(d: number | null): string {
  if (d === null) return '';
  if (d <= 0) return 'vence hoy';
  if (d === 1) return 'mañana (1 día hábil)';
  return `en ${d} días hábiles`;
}

/** Enlace al buscador público del SEACE; la extensión de GBO prepara la búsqueda con la nomenclatura. */
export function enlaceSeace(nomenclatura: string | null): string {
  const base = 'https://prod2.seace.gob.pe/seacebus-uiwd-pub/buscadorPublico/buscadorPublico.xhtml';
  return nomenclatura ? `${base}#gbo=${encodeURIComponent(nomenclatura)}` : base;
}

export function BotonSeace({ nomenclatura, compacto }: { nomenclatura: string | null; compacto?: boolean }) {
  return (
    <a
      href={enlaceSeace(nomenclatura)}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--acento)] font-medium text-white shadow-sm transition hover:bg-[var(--marino)] ${compacto ? 'px-3 py-1 text-xs' : 'px-4 py-2 text-sm'}`}
    >
      Revisar en el SEACE ↗
    </a>
  );
}

export function EnlaceFicha({ id, children, base = '/cartera/procesos', extra = '' }: { id: string; children: React.ReactNode; base?: string; extra?: string }) {
  return (
    <Link href={`${base}?${extra ? extra + '&' : ''}id=${id}`} scroll={false} className="font-medium text-[var(--texto)] underline-offset-2 hover:underline">
      {children}
    </Link>
  );
}
