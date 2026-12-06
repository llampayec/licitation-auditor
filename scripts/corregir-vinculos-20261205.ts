/**
 * Corrige lo que la corrida del 02/12/2026 dejó mal en la cartera y la reversión de ese día no
 * cubrió (con red). Decidido por Willy el 05/12/2026.
 *
 *   - GRL/UELS (PRO-0042) y GRU-GR-C (PRO-0015) quedaron enlazados a convocatorias anuladas que
 *     repetían la nomenclatura de la vigente, y de ahí tomaron monto y estado NULO. Se vuelven a
 *     enlazar con el resolvedor corregido, que elige la convocatoria más reciente, y se les
 *     devuelve el monto del Excel.
 *   - PASLC (PRO-0061) quedó con el monto del Excel reemplazado por otro de los datos abiertos.
 *     Se devuelve el del Excel; la corrida diaria avisará de la diferencia para que una persona
 *     decida.
 *   - MTC/21 (PRO-0006) no se toca: 2 000 731 contra 2 000 731.30 es el mismo monto redondeado.
 *
 * Los valores a devolver salen del historial (el valor anterior del cambio del 02/12), no de una
 * cifra escrita acá. El estado y la etapa quedan vacíos: los repone la próxima corrida diaria
 * desde la convocatoria correcta.
 *
 *   npx tsx scripts/corregir-vinculos-20261205.ts             → informe, no escribe nada
 *   npx tsx scripts/corregir-vinculos-20261205.ts --aplicar   → aplica
 */
import { cargarEntorno } from '@/lib/entorno';

cargarEntorno();
const { db } = await import('@/lib/db');
const { ClienteOcds } = await import('@/core/cartera/ocds/client');
const { resolverNomenclatura } = await import('@/core/cartera/ocds/resolver');
const { obtenerProceso, registrarHistorial } = await import('@/core/cartera/db/repo');

const aplicar = process.argv.includes('--aplicar');
const AUTOR = 'correccion-20261205';
const base = db();
const cliente = new ClienteOcds();

const REENLAZAR = ['PRO-0042', 'PRO-0015'];
const SOLO_MONTO = ['PRO-0061'];

/** El monto que tenía el proceso antes de que la corrida del 02/12 lo reemplazara. */
function montoAnterior(id: string): number {
  const h = base
    .prepare(
      `SELECT valor_anterior FROM historial
       WHERE proceso_id = ? AND campo = 'valor_referencial' AND tipo = 'CAMBIO' AND autor = 'sistema'
         AND fecha LIKE '2026-12-02%' AND COALESCE(valor_anterior, '') <> ''
       ORDER BY id LIMIT 1`,
    )
    .get(id) as { valor_anterior: string } | undefined;
  if (!h) throw new Error(`${id}: no hay en el historial un monto reemplazado el 02/12`);
  return Number(h.valor_anterior);
}

interface Cambio { id: string; campo: string; antes: unknown; despues: unknown }
const cambios: Cambio[] = [];

for (const id of REENLAZAR) {
  const p = obtenerProceso(base, id);
  if (!p?.nomenclatura) throw new Error(`${id}: no existe o no tiene nomenclatura`);
  const r = await resolverNomenclatura(cliente, p.nomenclatura);
  if (!r.ocid) throw new Error(`${id}: el resolvedor no encontró ${p.nomenclatura}`);
  if (r.ocid === p.ocid) {
    console.log(`${id}: ya está enlazado a la convocatoria más reciente (${r.ocid}); no se toca.`);
    continue;
  }
  cambios.push({ id, campo: 'ocid', antes: p.ocid, despues: r.ocid });
  cambios.push({ id, campo: 'valor_referencial', antes: p.valor_referencial, despues: montoAnterior(id) });
  if (p.estado) cambios.push({ id, campo: 'estado', antes: p.estado, despues: null });
  if (p.etapa) cambios.push({ id, campo: 'etapa', antes: p.etapa, despues: null });
}
for (const id of SOLO_MONTO) {
  const p = obtenerProceso(base, id);
  if (!p) throw new Error(`${id}: no existe`);
  const monto = montoAnterior(id);
  if (p.valor_referencial !== monto) cambios.push({ id, campo: 'valor_referencial', antes: p.valor_referencial, despues: monto });
}

for (const c of cambios) console.log(`${c.id}  ${c.campo.padEnd(18)} ${String(c.antes)}  →  ${String(c.despues)}`);

if (!aplicar) {
  console.log(`\n${cambios.length} cambios. Nada escrito: correr con --aplicar.`);
} else {
  const CAMPOS = new Set(['ocid', 'valor_referencial', 'estado', 'etapa']);
  base.transaction(() => {
    for (const c of cambios) {
      if (!CAMPOS.has(c.campo)) throw new Error(`campo inesperado: ${c.campo}`);
      base.prepare(`UPDATE procesos SET ${c.campo} = ?, actualizado_en = ? WHERE id = ?`).run(c.despues, new Date().toISOString(), c.id);
      registrarHistorial(base, { autor: AUTOR, proceso_id: c.id, campo: c.campo, valor_anterior: c.antes, valor_nuevo: c.despues, tipo: 'EDICION' });
    }
  })();
  console.log(`\n${cambios.length} cambios aplicados y anotados en el historial como «${AUTOR}».`);
}
