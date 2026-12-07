'use client';

import { Fragment, useState } from 'react';

/**
 * El orden y el monto mínimo de la tabla de procesos del Centro (pedido de Willy, 6/12).
 *
 * Las filas llegan ya dibujadas desde el servidor; acá sólo se ordenan y se filtran, sin volver a
 * pedir la página. El filtro es de la tabla: la cifra de arriba y el gráfico siguen el período.
 *
 * El deslizador avanza por escalones y no en línea recta: con montos entre S/ 300 mil y S/ 40 M, una
 * escala lineal amontona en el primer milímetro todo lo que GBO suele mirar.
 */

export interface FilaOrdenable {
  clave: string;
  fecha: string;
  monto: number | null;
  nodo: React.ReactNode;
}

const ESCALONES = [0, 500_000, 1_000_000, 2_000_000, 3_000_000, 5_000_000, 10_000_000, 20_000_000, 50_000_000, 100_000_000];

const millones = (v: number) => (v >= 1_000_000 ? `S/ ${(v / 1_000_000).toLocaleString('es-PE', { maximumFractionDigits: 1 })} M` : `S/ ${Math.round(v / 1_000)} mil`);

export function TablaProcesos({ filas, cabecera }: { filas: FilaOrdenable[]; cabecera: React.ReactNode }) {
  const [orden, setOrden] = useState<'fecha' | 'monto'>('fecha');
  const [paso, setPaso] = useState(0);

  // Sólo los escalones que dejan al menos una fila: más allá, el deslizador vaciaría la tabla.
  const mayor = Math.max(0, ...filas.map((f) => f.monto ?? 0));
  const escalones = ESCALONES.filter((e) => e <= mayor);
  const minimo = escalones[Math.min(paso, escalones.length - 1)] ?? 0;

  // Sin monto no es cero: con un mínimo puesto se oculta, porque no se sabe si lo cumple.
  const visibles = filas
    .filter((f) => minimo === 0 || (f.monto !== null && f.monto >= minimo))
    .sort((a, b) => (orden === 'monto' ? (b.monto ?? -1) - (a.monto ?? -1) || a.fecha.localeCompare(b.fecha) : a.fecha.localeCompare(b.fecha)));

  const boton = (valor: 'fecha' | 'monto', texto: string) => (
    <button
      type="button"
      onClick={() => setOrden(valor)}
      aria-pressed={orden === valor}
      className={`rounded-lg px-3 py-1.5 font-medium transition ${orden === valor ? 'bg-white text-[var(--marino)] shadow-sm' : 'text-[var(--suave)] hover:text-[var(--marino)]'}`}
    >
      {texto}
    </button>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-[var(--borde)] px-5 py-3 text-xs">
        <div className="flex gap-1 rounded-xl bg-[var(--fondo)] p-1" role="group" aria-label="Orden de la tabla">
          {boton('fecha', 'Por fecha')}
          {boton('monto', 'Por monto')}
        </div>
        {escalones.length > 1 && (
          <label className="flex min-w-[260px] flex-1 items-center gap-3 text-[var(--suave)]">
            <span className="whitespace-nowrap">Monto desde</span>
            <input
              type="range"
              min={0}
              max={escalones.length - 1}
              step={1}
              value={Math.min(paso, escalones.length - 1)}
              onChange={(e) => setPaso(Number(e.target.value))}
              aria-valuetext={minimo === 0 ? 'Cualquier monto' : millones(minimo)}
              className="h-1.5 max-w-[280px] flex-1 cursor-pointer accent-[var(--marino)]"
            />
            <b className="w-20 font-semibold whitespace-nowrap tabular-nums text-[var(--marino)]">{minimo === 0 ? 'Cualquiera' : millones(minimo)}</b>
          </label>
        )}
        {visibles.length !== filas.length && (
          <span className="text-[var(--suave)]">
            {visibles.length} de {filas.length}
          </span>
        )}
      </div>
      {visibles.length === 0 ? (
        <p className="border-t border-[var(--borde)] px-5 py-6 text-sm text-[var(--suave)]">Ninguna presentación con ese monto o más.</p>
      ) : (
        <div className="overflow-x-auto border-t border-[var(--borde)]">
          {/* Anchos fijos: con el ancho automático, un nombre largo empuja fuera de la vista el estado y la revisión. */}
          <table className="w-full min-w-[720px] table-fixed text-left">
            <colgroup>
              <col />
              <col className="w-[84px]" />
              <col className="w-[132px]" />
              <col className="w-[96px]" />
              <col className="w-[148px]" />
            </colgroup>
            {cabecera}
            <tbody className="divide-y divide-[var(--borde)]">
              {visibles.map((f) => (
                <Fragment key={f.clave}>{f.nodo}</Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
