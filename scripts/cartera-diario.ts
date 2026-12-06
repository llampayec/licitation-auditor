#!/usr/bin/env tsx
import { cargarEntorno } from '@/lib/entorno';
import { db } from '@/lib/db';
import { ejecutarCarteraDiario } from '@/core/cartera/engine/run';
import { lectorReal } from '@/core/postulaciones/engine/lectorWeb';

cargarEntorno();

async function main() {
  const args = process.argv.slice(2);
  const esRespaldo = args.includes('--respaldo');
  const modo = esRespaldo ? 'RESPALDO' : 'PROGRAMADA';

  console.log(`[${new Date().toISOString()}] Iniciando ejecución diaria de cartera (modo: ${modo})...`);
  const base = db();

  try {
    const res = await ejecutarCarteraDiario(base, {
      modo,
      enviarCorreo: !args.includes('--sin-correo'),
      // Los portales que no publican en el SEACE. Con --sin-web la corrida se queda en los
      // datos abiertos y no sale a internet ni gasta llamadas al modelo.
      ...(args.includes('--sin-web') ? {} : { lectorWeb: lectorReal() }),
    });

    console.log(`\n======================================================`);
    console.log(`Ejecución: ${res.id}`);
    console.log(`Resultado: ${res.resultado}`);
    console.log(`Consultados: ${res.consultados} | Actualizados: ${res.actualizados} | Sin cambios: ${res.sin_cambios}`);
    console.log(`No verificados: ${res.no_verificados} | No encontrados: ${res.no_encontrados}`);
    console.log(`Diferencias con la fuente: ${res.diferencias}`);
    console.log(`Cobertura: ${(res.cobertura * 100).toFixed(1)}%`);
    if (res.errores.length > 0) {
      console.log(`Errores (${res.errores.length}):`);
      for (const e of res.errores) console.log(`  - ${e}`);
    }
    console.log(`======================================================\n`);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[ERROR FATAL] La ejecución diaria no pudo completarse: ${msg}`);
    process.exit(1);
  }
}

main();
