'use client';

import { Fragment, useState } from 'react';

/**
 * El orden de la tabla de procesos del Centro (pedido de Willy, 6/12).
 *
 * Las filas llegan ya dibujadas desde el servidor; acá sólo se ordenan, sin volver a pedir la página.
 * Hubo un deslizador de monto mínimo y se quitó a pedido de Willy (6/12): con ordenar por monto basta.
 */

export interface FilaOrdenable {
  clave: string;
  fecha: string;
  monto: number | null;
  nodo: React.ReactNode;
}

export function TablaProcesos({ filas, cabecera }: { filas: FilaOrdenable[]; cabecera: React.ReactNode }) {
  const [orden, setOrden] = useState<'fecha' | 'monto'>('fecha');

  // Sin monto va al final al ordenar por monto: no se sabe cuánto es, y no por eso vale cero.
  const visibles = [...filas].sort((a, b) =>
    orden === 'monto' ? (b.monto ?? -1) - (a.monto ?? -1) || a.fecha.localeCompare(b.fecha) : a.fecha.localeCompare(b.fecha),
  );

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
      </div>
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
    </>
  );
}
