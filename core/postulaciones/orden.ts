/**
 * Dónde queda cada ítem del checklist al soltarlo.
 *
 * Vive aparte de la pantalla porque es la única parte del arrastre que se puede equivocar en
 * silencio: el navegador no avisa si una tarea quedó colgando del título equivocado. Aquí se
 * prueba sin navegador.
 */

export interface Renglon {
  id: number;
  padreId: number | null;
  esTitulo: boolean;
}

/** Cuántos renglones viajan juntos: un título se lleva sus tareas; una tarea viaja sola. */
export function bloqueDe(lista: readonly Renglon[], i: number): number {
  if (!lista[i]!.esTitulo) return 1;
  let n = 1;
  while (i + n < lista.length && lista[i + n]!.padreId === lista[i]!.id) n++;
  return n;
}

/**
 * El corte más cercano donde se puede soltar.
 *
 * Una tarea cae en cualquier renglón. Un título solo entre grupos: meter un grupo en medio de otro
 * dejaría tareas separadas de su título sin que nadie lo haya pedido.
 */
export function sitioValido(lista: readonly Renglon[], destino: number, titulo: boolean): number {
  if (!titulo) return Math.max(0, Math.min(destino, lista.length));
  const sitios = [0, ...lista.map((x, i) => (x.padreId === null && i > 0 ? i : -1)).filter((i) => i >= 0), lista.length];
  return sitios.reduce((a, b) => (Math.abs(b - destino) < Math.abs(a - destino) ? b : a), sitios[0]!);
}

/**
 * La lista como queda al soltar.
 *
 * El título de una tarea pasa a ser el del renglón que le quedó encima —el mismo gesto mueve y
 * agrupa—, y si no quedó nada encima, la tarea queda suelta en el primer nivel.
 */
export function acomodar<T extends Renglon>(lista: readonly T[], id: number, destino: number): T[] {
  const original = lista as readonly T[];
  const i = original.findIndex((x) => x.id === id);
  if (i < 0) return [...original];
  const largo = bloqueDe(original, i);
  const corte = sitioValido(original, destino, original[i]!.esTitulo);
  if (corte >= i && corte <= i + largo) return [...original];
  const bloque = original.slice(i, i + largo);
  const resto = [...original.slice(0, i), ...original.slice(i + largo)];
  const en = corte > i ? corte - largo : corte;
  const salida = [...resto.slice(0, en), ...bloque, ...resto.slice(en)];
  return salida.map((x, k) => {
    if (bloque[0]!.esTitulo) return x.id === bloque[0]!.id ? { ...x, padreId: null } : x;
    if (x.id !== id) return x;
    const arriba = salida[k - 1];
    return { ...x, padreId: !arriba ? null : arriba.esTitulo ? arriba.id : arriba.padreId };
  });
}
