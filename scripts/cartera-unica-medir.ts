/**
 * La cartera única medida sobre una COPIA de la base (evidencia §17).
 *
 * Abrir la copia aplica las migraciones pendientes (la 049) y después se corre la entrada del radar
 * principal a la cartera, como lo hará la plataforma al encender. Nunca contra la base real: para
 * eso está el arranque, con respaldo previo.
 *
 *   sqlite3 data/licitation-auditor.db ".backup '/tmp/copia.db'"
 *   npx tsx scripts/cartera-unica-medir.ts /tmp/copia.db 2026-12-06
 */
import path from 'node:path';
import { abrirBase } from '@/lib/db';
import { incorporarRadar } from '@/core/postulaciones/engine/incorporacion';
import { filasCartera, accionInmediata } from '@/core/cartera/vista';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { colaDeFichas } from '@/core/postulaciones/engine/colaFichas';
import { presentaciones, detectadas, notificaciones, enPreparacion } from '@/core/centro/inicio';
import { resumenAviso } from '@/core/centro/aviso';

const ruta = process.argv[2];
if (!ruta || path.resolve(ruta) === path.resolve(process.env.DATABASE_PATH ?? 'data/licitation-auditor.db') || path.resolve(ruta) === path.resolve('data/licitation-auditor.db')) {
  console.error('Indique la ruta de una copia de la base, no la base real.');
  process.exit(1);
}
const hoy = process.argv[3] ?? '2026-12-06';
const t0 = Date.now();
const db = abrirBase(ruta);
const t1 = Date.now();
const q = (s: string) => db.prepare(s).all();
const contar = <T,>(xs: T[], k: (x: T) => string) => xs.reduce((m: Record<string, number>, x) => ((m[k(x)] = (m[k(x)] ?? 0) + 1), m), {});
console.log('migración (ms):', t1 - t0);
console.log('decisiones tras 049:', q(`SELECT decision, COUNT(*) n FROM procesos GROUP BY 1`));
console.log('historial 049:', q(`SELECT COUNT(*) n FROM historial WHERE campo='decision' AND tipo='MIGRACION' AND valor_anterior='EVALUANDO' AND valor_nuevo='POR_REVISAR'`));
console.log('postores/planteles:', q(`SELECT (SELECT COUNT(*) FROM candidatos_postor) c, (SELECT COUNT(*) FROM planteles) p`));
const t2 = Date.now();
const r = incorporarRadar(db, hoy);
console.log('incorporación:', r, `${Date.now() - t2} ms`);
console.log('segunda pasada:', incorporarRadar(db, hoy));
console.log('procesos por origen y estado:', q(`SELECT origen, decision, cerrado_en IS NULL abierto, COUNT(*) n FROM procesos GROUP BY 1,2,3 ORDER BY 1,2,3`));
console.log('sin línea (abiertos):', q(`SELECT COUNT(*) n FROM procesos WHERE linea IS NULL AND cerrado_en IS NULL`));
console.log('familia (abiertos):', q(`SELECT familia, COUNT(*) n FROM procesos WHERE cerrado_en IS NULL GROUP BY 1`));
console.log('sector (abiertos):', q(`SELECT sector, COUNT(*) n FROM procesos WHERE cerrado_en IS NULL GROUP BY 1`));
console.log('cierres por motivo:', q(`SELECT valor_nuevo, COUNT(*) n FROM historial WHERE campo='cierre' GROUP BY 1`));
console.log('cerrados que venían del Excel:', q(`SELECT COUNT(*) n FROM historial h WHERE campo='cierre' AND NOT EXISTS (SELECT 1 FROM oportunidades o WHERE o.proceso_id = h.proceso_id)`));
console.log('radar principal abierto sin proceso:', q(`SELECT COUNT(*) n FROM oportunidades o WHERE o.estado='NUEVA' AND o.senal_cierre IS NULL AND COALESCE(o.vigencia,'')<>'CERRADA' AND (o.tramo='PRINCIPAL' OR o.fuente='OXI') AND o.proceso_id IS NULL`));
console.log('radar principal descartado por una persona (no entra):', q(`SELECT COUNT(*) n FROM oportunidades o WHERE o.estado='DESCARTADA' AND (o.tramo='PRINCIPAL' OR o.fuente='OXI') AND o.senal_cierre IS NULL AND COALESCE(o.vigencia,'')<>'CERRADA'`));
const cfg = leerConfiguracion(db);
const filas = filasCartera(db, hoy, cfg.feriadosSet);
console.log('filas cartera por estado:', contar(filas, (f) => f.estado), 'total', filas.length);
console.log('abiertas (filtro por omisión):', filas.filter((f) => ['POR_REVISAR', 'EVALUANDO', 'PREPARANDO', 'PRESENTADA'].includes(f.estado) || f.venciendo !== null).length);
console.log('acciones inmediatas:', contar(filas.map((f) => accionInmediata(f, hoy)).filter(Boolean) as { clave: string }[], (a) => a.clave));
const cola = colaDeFichas(db, hoy);
console.log('cola de fichas:', cola.hoy.length, 'al día', cola.alDia, contar(cola.hoy, (f) => f.urgencia), contar(cola.hoy, (f) => f.rol ?? 'sin rol'));
const p = presentaciones(db, hoy, 14);
console.log('presentaciones 14 días:', p.filas.length, contar(p.filas, (f) => f.estado), 'sin fecha', p.sinFecha);
console.log('detectadas:', detectadas(db, hoy));
console.log('en preparación:', enPreparacion(db, hoy));
const usuario = (db.prepare(`SELECT id FROM users WHERE email LIKE 'licitaciones@%'`).get() as { id: string } | undefined)?.id ?? 'x';
const notis = notificaciones(db, usuario, hoy);
console.log('notificaciones 14 días:', notis.filas.length, contar(notis.filas, (f) => f.tipo));
const aviso = resumenAviso(db, usuario, hoy);
console.log('aviso:', aviso);
