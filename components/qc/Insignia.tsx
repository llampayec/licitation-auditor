const ESTILO: Record<string, { fondo: string; color: string }> = {
  CUMPLE: { fondo: 'var(--verde-suave)', color: 'var(--verde)' },
  'NO CUMPLE': { fondo: 'var(--rojo-suave)', color: 'var(--rojo)' },
  'NO DETERMINABLE': { fondo: 'var(--ambar-suave)', color: 'var(--ambar)' },
  'PENDIENTE DE REVISIÓN': { fondo: 'var(--ambar-suave)', color: 'var(--ambar)' },
};

export function Insignia({ valor }: { valor: string }) {
  const e = ESTILO[valor] ?? { fondo: 'var(--fondo)', color: 'var(--suave)' };
  return (
    <span className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: e.fondo, color: e.color }}>
      {valor}
    </span>
  );
}
