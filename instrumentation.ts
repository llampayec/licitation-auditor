/**
 * Tareas que corren solas mientras la plataforma está encendida: el respaldo diario de la base y la búsqueda
 * diaria de oportunidades (SEACE y Obras por Impuestos). Se revisa cada 15 minutos si ya toca.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { db } = await import('@/lib/db');
  const { buscarHoy, tocaBuscar } = await import('@/core/postulaciones/engine/diaria');
  const { diaLima, respaldar } = await import('@/core/mantenimiento/respaldo');

  let ultimoRespaldo = '';
  const revisar = async () => {
    const base = db();
    // Respaldo del día: lo primero, porque es lo único irrecuperable si falla.
    if (process.env.RESPALDO_DIARIO !== 'no' && ultimoRespaldo !== diaLima()) {
      try {
        const r = await respaldar(base);
        ultimoRespaldo = diaLima();
        console.log(`Respaldo diario: ${r.archivo} (${(r.bytes / 1048576).toFixed(1)} MB, ${r.procesos} convocatorias)`);
      } catch (e) {
        console.error('Respaldo diario: falló.', e);
      }
    }
    if (process.env.BUSQUEDA_DIARIA === 'no' || !tocaBuscar(base)) return;
    try {
      const r = await buscarHoy(base);
      console.log(`Búsqueda diaria: SEACE ${r.seace.nuevas} nuevas de ${r.seace.revisadas}; OxI ${r.oxi.omitida ? 'omitida' : `${r.oxi.nuevas} nuevas`}.`);
    } catch (e) {
      console.error('Búsqueda diaria:', e);
    }
  };
  setTimeout(() => void revisar(), 60_000);
  setInterval(() => void revisar(), 15 * 60_000);
}
