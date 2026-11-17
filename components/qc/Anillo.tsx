export type EstadoTramo = 'CUMPLE' | 'NO CUMPLE' | 'NO DETERMINABLE' | 'PENDIENTE';

export interface Tramo {
  estado: EstadoTramo;
  titulo: string;
  href?: string;
}

const COLOR: Record<EstadoTramo, string> = {
  CUMPLE: 'var(--verde)',
  'NO CUMPLE': 'var(--rojo)',
  'NO DETERMINABLE': 'var(--ambar)',
  PENDIENTE: '#D5DCE6',
};

const punto = (cx: number, cy: number, r: number, grados: number) => {
  const a = ((grados - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
};

/** Resumen de los requisitos de una revisión: un tramo por requisito, del color de su estado. */
export function AnilloMini({ estados, tamano = 44 }: { estados: EstadoTramo[]; tamano?: number }) {
  const c = tamano / 2;
  const g = 5;
  const r = c - g / 2 - 1;
  const n = Math.max(estados.length, 1);
  const hueco = n === 1 ? 0 : Math.min(14, 200 / n);
  const arco = 360 / n - hueco;
  const col: Record<EstadoTramo, string> = { CUMPLE: 'var(--verde)', 'NO CUMPLE': 'var(--rojo)', 'NO DETERMINABLE': 'var(--ambar)', PENDIENTE: '#D5DCE6' };
  return (
    <svg viewBox={`0 0 ${tamano} ${tamano}`} width={tamano} height={tamano} aria-hidden>
      {estados.length === 0 && <circle cx={c} cy={c} r={r} fill="none" stroke="#D5DCE6" strokeWidth={g} strokeDasharray="2 4" />}
      {estados.map((e, i) => {
        const ini = i * (360 / n) + hueco / 2;
        const [x1, y1] = punto(c, c, r, ini);
        const [x2, y2] = punto(c, c, r, Math.min(ini + arco, ini + 359.9));
        return <path key={i} d={`M ${x1} ${y1} A ${r} ${r} 0 ${arco > 180 ? 1 : 0} 1 ${x2} ${y2}`} fill="none" stroke={col[e]} strokeWidth={g} />;
      })}
    </svg>
  );
}
