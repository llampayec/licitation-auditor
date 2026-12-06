import type { Vence } from '@/core/centro/inicio';

/**
 * Las fechas de los próximos 15 días, una columna por día.
 *
 * Forma de énfasis: lo que GBO postula en el azul de la marca, lo demás en gris de contexto. Son
 * dos series, así que lleva leyenda; los colores pasaron el validador de la guía de gráficos
 * (separación ΔE ≥ 19 con daltonismo). El gris queda bajo 3:1 contra el fondo, y por eso cada
 * columna lleva al día de la lista de abajo, que tiene cada valor: el gráfico orienta, la lista
 * informa.
 *
 * Sin librería: columnas de HTML con el globo en CSS, que aparece al pasar el mouse y también con
 * el teclado.
 */

const NUESTRA = '#1D5FA8';
const CONTEXTO = '#8E9BAD';
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const ALTO = 112;

const sumar = (f: string, n: number) => {
  const d = new Date(`${f}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export function FranjaVencimientos({ filas, hoy, feriados, dias = 14 }: { filas: Vence[]; hoy: string; feriados: ReadonlySet<string>; dias?: number }) {
  const columnas = Array.from({ length: dias + 1 }, (_, i) => {
    const fecha = sumar(hoy, i);
    const del = filas.filter((f) => f.fecha === fecha);
    const dow = new Date(`${fecha}T00:00:00Z`).getUTCDay();
    return {
      fecha,
      i,
      dow,
      libre: dow === 0 || dow === 6 || feriados.has(fecha),
      nuestras: del.filter((f) => f.nuestra).length,
      otras: del.filter((f) => !f.nuestra).length,
      presentaciones: del.filter((f) => f.tipo === 'PRESENTACION').length,
    };
  });
  const maximo = Math.max(1, ...columnas.map((c) => c.nuestras + c.otras));
  // Marcas limpias: de 1 en 1 hasta 4, después de 2 en 2.
  const paso = maximo <= 4 ? 1 : maximo <= 8 ? 2 : 5;
  const tope = Math.ceil(maximo / paso) * paso;
  const marcas = Array.from({ length: tope / paso + 1 }, (_, i) => i * paso);
  const alto = (n: number) => (n / tope) * ALTO;

  return (
    <figure className="overflow-x-clip">
      <figcaption className="mb-3 flex items-center justify-end gap-4 text-xs text-[var(--suave)]">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: NUESTRA }} />Postulamos</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: CONTEXTO }} />Sin decidir o del radar</span>
      </figcaption>
      <div className="flex">
        <div className="relative mr-2 w-4 shrink-0 text-right text-[10px] text-[var(--suave)] tabular-nums" style={{ height: ALTO }}>
          {marcas.map((m) => (
            <span key={m} className="absolute right-0 -translate-y-1/2" style={{ bottom: alto(m) - 6 }}>{m}</span>
          ))}
        </div>
        <div className="relative flex-1">
          <div className="absolute inset-x-0 top-0" style={{ height: ALTO }} aria-hidden>
            {marcas.map((m) => (
              <div key={m} className="absolute inset-x-0 border-t border-[var(--borde)]" style={{ bottom: alto(m) }} />
            ))}
          </div>
          <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${columnas.length}, minmax(0, 1fr))` }}>
            {columnas.map((c) => {
              const total = c.nuestras + c.otras;
              const etiqueta = `${DIAS[c.dow]} ${Number(c.fecha.slice(8, 10))}/${Number(c.fecha.slice(5, 7))}: ${total === 0 ? 'sin fechas' : `${total} ${total === 1 ? 'fecha' : 'fechas'}, ${c.nuestras} de propuestas nuestras`}`;
              const Celda = total > 0 ? 'a' : 'div';
              // Los globos de las puntas se alinean al borde para no salirse del panel.
              const lado = c.i < 2 ? 'left-0' : c.i > columnas.length - 3 ? 'right-0' : 'left-1/2 -translate-x-1/2';
              return (
                <li key={c.fecha} className={`group relative ${c.libre ? 'bg-[var(--fondo)]/60' : ''} ${c.i === 0 ? 'rounded-t-md bg-[var(--acento-suave)]/70' : ''}`}>
                  <Celda
                    {...(total > 0 ? { href: `#dia-${c.fecha}`, 'aria-label': etiqueta } : { 'aria-hidden': true })}
                    className="flex flex-col items-center justify-end gap-[2px] outline-none"
                    style={{ height: ALTO }}
                  >
                    {c.otras > 0 && <span className="w-full max-w-[22px] rounded-t" style={{ height: alto(c.otras) - 1, background: CONTEXTO }} />}
                    {c.nuestras > 0 && <span className={`w-full max-w-[22px] ${c.otras === 0 ? 'rounded-t' : ''}`} style={{ height: alto(c.nuestras) - 1, background: NUESTRA }} />}
                  </Celda>
                  {total > 0 && (
                    <span
                      aria-hidden
                      className={`pointer-events-none invisible absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg bg-[var(--marino-3)] px-2.5 py-1.5 text-[11px] text-white opacity-0 shadow-lg transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 ${lado}`}
                    >
                      <b className="font-semibold">{DIAS[c.dow]} {c.fecha.slice(8, 10)}/{c.fecha.slice(5, 7)}</b> · {total} {total === 1 ? 'fecha' : 'fechas'}
                      <br />
                      {c.nuestras} {c.nuestras === 1 ? 'nuestra' : 'nuestras'} · {c.presentaciones} {c.presentaciones === 1 ? 'presentación' : 'presentaciones'}
                    </span>
                  )}
                  <div className={`mt-1.5 text-center text-[10px] leading-tight ${c.i === 0 ? 'font-semibold text-[var(--acento)]' : c.libre ? 'text-[var(--suave)]' : 'text-[var(--suave)]'}`}>
                    <div>{c.i === 0 ? 'hoy' : DIAS[c.dow]}</div>
                    <div className="tabular-nums">{Number(c.fecha.slice(8, 10))}</div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </figure>
  );
}
