'use client';

/** Guarda la hoja en PDF con el diálogo del navegador, que conserva los enlaces. */
export function BotonImprimir() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      data-no-imprimir
      className="rounded-lg border border-[var(--borde)] bg-white px-4 py-2 text-sm font-medium text-[var(--marino)] hover:bg-[var(--fondo)]"
    >
      Imprimir o exportar a PDF
    </button>
  );
}
