import type { FilaProceso } from '@/core/centro/inicio';

/**
 * Cuántas propuestas se presentan cada día del período: una columna por día, la cuenta debajo.
 *
 * Forma de énfasis: lo que GBO prepara en el azul de la marca, lo que está por evaluar en gris de
 * contexto. Son dos series, así que lleva leyenda; los colores pasaron el
 * validador de la guía de gráficos (ΔE ≥ 19 con daltonismo). El gris queda bajo 3:1 contra el
 * fondo, y por eso cada día dice su número escrito debajo y cada columna lleva a sus filas de la
 * tabla, que tiene cada valor: el gráfico orienta, la tabla informa.
 *
 * Sin librería: columnas de HTML con el globo en CSS, que aparece al pasar el mouse y también con
 * el teclado.
 */

const NUESTRA = '#1D5FA8';
const CONTEXTO = '#8E9BAD';
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

const sumar = (f: string, n: number) => {
  const d = new Date(`${f}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** `altoBarras`: el área de las barras, en píxeles. En el Centro el gráfico comparte fila con el resumen y se estira hasta su alto. */
export function GraficoPresentaciones({ filas, desde, dias, feriados, altoBarras = 132 }: { filas: FilaProceso[]; desde: string; dias: number; feriados: ReadonlySet<string>; altoBarras?: number }) {
  const ALTO = altoBarras;
  const columnas = Array.from({ length: dias + 1 }, (_, i) => {
    const fecha = sumar(desde, i);
    const del = filas.filter((f) => f.fecha === fecha);
    const dow = new Date(`${fecha}T00:00:00Z`).getUTCDay();
    return {
      fecha,
      i,
      dow,
      libre: dow === 0 || dow === 6 || feriados.has(fecha),
      nuestras: del.filter((f) => f.estado === 'PREPARANDO').length,
      otras: del.filter((f) => f.estado !== 'PREPARANDO').length,
    };
  });
  const maximo = Math.max(1, ...columnas.map((c) => c.nuestras + c.otras));
  // Marcas limpias: de 1 en 1 hasta 4, de 2 en 2 hasta 8, después de 5 en 5.
  const paso = maximo <= 4 ? 1 : maximo <= 8 ? 2 : 5;
  const tope = Math.ceil(maximo / paso) * paso;
  const marcas = Array.from({ length: tope / paso + 1 }, (_, i) => i * paso);
  const alto = (n: number) => (n / tope) * ALTO;
  const denso = columnas.length > 16;

  return (
    <figure className="overflow-x-clip">
      <figcaption className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--suave)]">
        <span className="font-medium">N.º de propuestas</span>
        <span className="ml-auto flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: NUESTRA }} />En preparación</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: CONTEXTO }} />Por evaluar</span>
      </figcaption>
      <div className="flex">
        <div className="relative mr-2 w-4 shrink-0 text-right text-[10px] text-[var(--suave)] tabular-nums" style={{ height: ALTO }}>
          {marcas.map((m) => (
            <span key={m} className="absolute right-0 translate-y-1/2" style={{ bottom: alto(m) }}>{m}</span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <div className="absolute inset-x-0 top-0" style={{ height: ALTO }} aria-hidden>
            {marcas.map((m) => (
              <div key={m} className={`absolute inset-x-0 border-t ${m === 0 ? 'border-[var(--gris)]/60' : 'border-[var(--borde)]'}`} style={{ bottom: alto(m) }} />
            ))}
          </div>
          <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${columnas.length}, minmax(0, 1fr))` }}>
            {columnas.map((c) => {
              const total = c.nuestras + c.otras;
              const dia = `${DIAS[c.dow]} ${Number(c.fecha.slice(8, 10))}/${Number(c.fecha.slice(5, 7))}`;
              const etiqueta = `${dia}: ${total === 0 ? 'ninguna presentación' : `${total} ${total === 1 ? 'presentación' : 'presentaciones'}, ${c.nuestras} en preparación`}`;
              const Celda = total > 0 ? 'a' : 'div';
              // Los globos de las puntas se alinean al borde para no salirse del panel.
              const lado = c.i < 2 ? 'left-0' : c.i > columnas.length - 3 ? 'right-0' : 'left-1/2 -translate-x-1/2';
              const mes = c.i === 0 || c.fecha.endsWith('-01');
              return (
                <li key={c.fecha} className={`group/col relative ${c.libre ? 'bg-[var(--fondo)]/70' : ''} ${c.i === 0 ? 'rounded-t-md bg-[var(--acento-suave)]/70' : ''}`}>
                  <Celda
                    {...(total > 0 ? { href: `#dia-${c.fecha}`, 'aria-label': etiqueta } : { 'aria-hidden': true })}
                    className="flex flex-col items-center justify-end gap-[2px] outline-none"
                    style={{ height: ALTO }}
                  >
                    {c.otras > 0 && <span className="w-[70%] max-w-[24px] rounded-t" style={{ height: alto(c.otras) - 1, background: CONTEXTO }} />}
                    {c.nuestras > 0 && <span className={`w-[70%] max-w-[24px] ${c.otras === 0 ? 'rounded-t' : ''}`} style={{ height: alto(c.nuestras) - 1, background: NUESTRA }} />}
                  </Celda>
                  {total > 0 && (
                    <span
                      aria-hidden
                      className={`pointer-events-none invisible absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg bg-[var(--marino-3)] px-2.5 py-1.5 text-[11px] text-white opacity-0 shadow-lg transition group-focus-within/col:visible group-focus-within/col:opacity-100 group-hover/col:visible group-hover/col:opacity-100 ${lado}`}
                    >
                      <b className="font-semibold">{dia}</b> · {total} {total === 1 ? 'presentación' : 'presentaciones'}
                      <br />
                      {c.nuestras} en preparación · {c.otras} por evaluar
                    </span>
                  )}
                  {/* La cuenta escrita debajo de cada columna, como en el boceto. */}
                  <div className={`mt-1 h-4 text-center text-[12px] leading-4 font-semibold tabular-nums ${total > 0 ? 'text-[var(--marino)]' : 'text-transparent'}`} aria-hidden>
                    {total || '·'}
                  </div>
                  <div className={`text-center text-[10px] leading-tight ${c.i === 0 ? 'font-semibold text-[var(--acento)]' : 'text-[var(--suave)]'}`} aria-hidden>
                    {!denso && <div>{c.i === 0 ? 'hoy' : DIAS[c.dow]}</div>}
                    <div className="tabular-nums">{Number(c.fecha.slice(8, 10))}</div>
                    {(denso ? mes : c.i === 0 || c.fecha.endsWith('-01')) && <div className="text-[9px] uppercase tracking-wide">{MESES[Number(c.fecha.slice(5, 7)) - 1]}</div>}
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-2 text-center text-[11px] font-medium text-[var(--suave)]">Fecha de presentación</p>
        </div>
      </div>
    </figure>
  );
}
