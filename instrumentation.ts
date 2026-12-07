/**
 * Tareas que corren solas mientras la plataforma está encendida: el respaldo diario de la base, la búsqueda
 * diaria de oportunidades (SEACE y Obras por Impuestos), el paso del radar principal a la cartera y el de los GO
 * vencidos a Presentadas. Se revisa
 * cada 15 minutos si ya toca.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { db } = await import('@/lib/db');
  const { buscarHoy, tocaBuscar } = await import('@/core/postulaciones/engine/diaria');
  const { incorporarRadar } = await import('@/core/postulaciones/engine/incorporacion');
  const { hoyLima } = await import('@/core/cartera/engine/deadlines');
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
    // El radar principal entra a la cartera también fuera de la búsqueda: lo que se registró a mano
    // o se reclasificó entra en el cuarto de hora, y al encender la plataforma entra lo pendiente.
    // Va después del respaldo, que así queda hecho antes del primer cambio del día.
    try {
      const c = incorporarRadar(base, hoyLima());
      if (c.nuevas || c.enlazadas || c.cerradas || c.presentadas || c.sinResultado || c.postergadas)
        console.log(`Cartera: ${c.nuevas} entraron del radar principal, ${c.enlazadas} enlazadas, ${c.cerradas} cerradas sin GBO, ${c.presentadas} en preparación pasaron a Presentadas, ${c.sinResultado} presentadas sin resultado se cerraron, ${c.postergadas} reabiertas por buena pro postergada.`);
    } catch (e) {
      console.error('Paso del radar a la cartera:', e);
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
