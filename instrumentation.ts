/**
 * Tareas que corren solas mientras la plataforma está encendida: la búsqueda diaria de oportunidades
 * (SEACE y Obras por Impuestos). Se revisa cada 15 minutos si ya toca; corre una vez al día.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.BUSQUEDA_DIARIA === 'no') return;
  const { db } = await import('@/lib/db');
  const { buscarHoy, tocaBuscar } = await import('@/core/postulaciones/engine/diaria');
  const revisar = () => {
    try {
      const base = db();
      if (!tocaBuscar(base)) return;
      buscarHoy(base)
        .then((r) => console.log(`Búsqueda diaria: SEACE ${r.seace.nuevas} nuevas de ${r.seace.revisadas}; OxI ${r.oxi.omitida ? 'omitida' : `${r.oxi.nuevas} nuevas`}.`))
        .catch((e) => console.error('Búsqueda diaria:', e));
    } catch (e) {
      console.error('Búsqueda diaria:', e);
    }
  };
  setTimeout(revisar, 60_000);
  setInterval(revisar, 15 * 60_000);
}
