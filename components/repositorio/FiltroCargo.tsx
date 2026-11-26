'use client';

import { useRouter } from 'next/navigation';

/** Selector de cargo: una sola caja en vez de veinte botones. Cada opción ya trae su enlace. */
export function FiltroCargo({ opciones, actual }: { opciones: { id: string; texto: string; n: number; href: string }[]; actual: string }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-xs text-[var(--suave)]">Cargo</span>
      <select
        value={actual}
        onChange={(e) => {
          const o = opciones.find((x) => x.id === e.target.value);
          if (o) router.push(o.href);
        }}
        className={`w-64 rounded-lg border bg-white px-3 py-1.5 text-sm focus:border-[var(--acento)] focus:outline-none ${actual ? 'border-[var(--marino)] font-medium text-[var(--marino)]' : 'border-[var(--borde)] text-[var(--texto,inherit)]'}`}
      >
        {opciones.map((o) => (
          <option key={o.id || 'todos'} value={o.id}>
            {o.texto} ({o.n})
          </option>
        ))}
      </select>
    </label>
  );
}
