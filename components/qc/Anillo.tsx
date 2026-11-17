export type EstadoTramo = 'CUMPLE' | 'NO CUMPLE' | 'NO DETERMINABLE' | 'PENDIENTE';

export interface Tramo {
  estado: EstadoTramo;
  titulo: string;
  href?: string;
}

const COLOR: Record<EstadoTramo, string> = {
  CUMPLE: 'var(--vivo-verde)',
  'NO CUMPLE': 'var(--vivo-rojo)',
  'NO DETERMINABLE': 'var(--vivo-ambar)',
  PENDIENTE: 'rgba(255,255,255,0.18)',
};

const punto = (cx: number, cy: number, r: number, grados: number) => {
  const a = ((grados - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
};

/** Anillo de requisitos: un tramo por requisito, del color de su estado. Cada tramo lleva al detalle. */
export function Anillo({ tramos, tamano = 300, grosor = 20, children }: { tramos: Tramo[]; tamano?: number; grosor?: number; children?: React.ReactNode }) {
  const c = tamano / 2;
  const r = c - grosor;
  const n = Math.max(tramos.length, 1);
  const hueco = n === 1 ? 0 : Math.min(5, 160 / n);
  const arco = 360 / n - hueco;
  return (
    <div className="anillo relative" style={{ width: tamano, height: tamano }}>
      <svg viewBox={`0 0 ${tamano} ${tamano}`} width={tamano} height={tamano} role="img" aria-label={`${tramos.length} requisitos`}>
        <circle cx={c} cy={c} r={r - grosor / 2 - 8} fill="none" stroke="rgba(255,255,255,0.08)" strokeDasharray="2 6" />
        {tramos.length === 0 && <circle cx={c} cy={c} r={r} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth={grosor} strokeDasharray="3 9" />}
        {tramos.map((t, i) => {
          const ini = i * (360 / n) + hueco / 2;
          const fin = ini + arco;
          const [x1, y1] = punto(c, c, r, ini);
          const [x2, y2] = punto(c, c, r, Math.min(fin, ini + 359.9));
          const d = `M ${x1} ${y1} A ${r} ${r} 0 ${arco > 180 ? 1 : 0} 1 ${x2} ${y2}`;
          const trazo = (
            <path d={d} pathLength={1} fill="none" stroke={COLOR[t.estado]} strokeWidth={grosor} className="tramo" style={{ animationDelay: `${i * 70}ms` }}>
              <title>{t.titulo}</title>
            </path>
          );
          return t.href ? (
            <a key={i} href={t.href}>
              {trazo}
            </a>
          ) : (
            <g key={i}>{trazo}</g>
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/** Versión pequeña para la lista: sin textos ni animación de entrada escalonada. */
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
