// Uso: npm run respaldo   ·   con RESPALDO_DIR se elige dónde se guardan las copias.
import { db } from '../lib/db';
import { respaldar } from '../core/mantenimiento/respaldo';

const r = await respaldar(db());
console.log(`Respaldo guardado: ${r.archivo}`);
console.log(`${(r.bytes / 1048576).toFixed(1)} MB · ${r.procesos} convocatorias · ${r.borrados} copias antiguas borradas`);
process.exit(0);
