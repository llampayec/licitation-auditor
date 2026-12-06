#!/usr/bin/env tsx
/**
 * Cuánto tarda cada consulta con la que se arman las pantallas (inicio, bandeja, cola de fichas),
 * medido directo contra la base, sin Next. Sólo lectura; no escribe nada.
 *
 * Sirve para separar dos causas de lentitud que se confunden: la base (estas consultas) y el
 * render (cuántas filas se mandan al navegador). El 2026-12-06 la base no era el problema: la
 * bandeja consultaba en 10 ms y tardaba 37 s en pantalla porque renderizaba 2 245 tarjetas.
 *
 * Para medir el servidor entero, con la plataforma encendida (sin sesión responde 307, pero
 * renderiza igual y el tiempo es real):
 *   for r in / /oportunidades /oportunidades/fichas /convocatorias; do \
 *     curl -s -o /dev/null -w "$r %{time_total}s %{size_download} bytes\n" "http://localhost:3000$r"; done
 *
 *   DATABASE_PATH=data/licitation-auditor.db npx tsx scripts/perfil-pantallas.ts
 */
import { performance } from 'node:perf_hooks';
import { cargarEntorno } from '@/lib/entorno';
import { db } from '@/lib/db';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { centroDeControl } from '@/core/centro/plan';
import { tablero } from '@/core/centro/tablero';
import { cuantasConNovedad, desdeCuando, novedades } from '@/core/centro/novedades';
import { porAnotar, porRevisar, sinRevisarHoy } from '@/core/centro/hoy';
import { dineroPostulado } from '@/core/centro/dinero';
import { ultimaBusqueda } from '@/core/postulaciones/engine/diaria';
import { usuariosActivos } from '@/core/cartera/db/consultas';
import { responsablesActivos } from '@/core/postulaciones/db/repo';
import { listarEmpresas, resumenPostor } from '@/core/repositorio/repo';
import { bandejaOportunidades, contarBandeja } from '@/core/postulaciones/db/consultas';
import { colaDeFichas } from '@/core/postulaciones/engine/colaFichas';
import { oportunidadParaFicha } from '@/core/postulaciones/engine/fichaOportunidad';

cargarEntorno();
const base = db();
const hoy = hoyLima();
const cfg = leerConfiguracion(base);
const usuario = (base.prepare('SELECT id FROM users LIMIT 1').get() as { id: string } | undefined)?.id ?? 'x';

/** Tres corridas: la primera fría (caché de SQLite vacía), las otras tibias. El tamaño es el JSON del resultado. */
function medir<T>(nombre: string, f: () => T): T {
  let r!: T;
  const tiempos: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    r = f();
    tiempos.push(performance.now() - t0);
  }
  const tam = JSON.stringify(r)?.length ?? 0;
  console.log(`${nombre.padEnd(34)} ${tiempos.map((t) => t.toFixed(0).padStart(6)).join(' ')} ms   salida ${(tam / 1024).toFixed(0).padStart(6)} KB`);
  return r;
}

console.log(`hoy=${hoy}  (tres corridas: fría, tibia, tibia)\n`);
console.log('— Inicio (app/(plataforma)/page.tsx) —');
const c = medir('centroDeControl', () => centroDeControl(base, hoy, cfg));
medir('dineroPostulado', () => dineroPostulado(base, 'PEN', hoy));
medir('ultimaBusqueda', () => ultimaBusqueda(base));
const desde = medir('desdeCuando', () => desdeCuando(base, usuario));
const cambios = medir('novedades(desdeVisto)', () => novedades(base, desde));
medir('novedades(hoy, soloSeace)', () => novedades(base, `${hoy}T00:00:00`, { convocatorias: 40, porConvocatoria: 8, soloSeace: true }));
if (cambios.length > 0) medir('cuantasConNovedad', () => cuantasConNovedad(base, desde));
medir('responsablesActivos', () => responsablesActivos(base));
const empresas = medir('listarEmpresas', () => listarEmpresas(base));
medir(`resumenPostor × ${c.planes.length} planes`, () => c.planes.map((p) => resumenPostor(base, p.proceso)));
medir('usuariosActivos', () => usuariosActivos(base));
medir('tablero', () => tablero(base, hoy, cfg.feriadosSet));
medir('porRevisar', () => porRevisar(base, hoy));
medir('porAnotar', () => porAnotar(base, hoy));
medir('sinRevisarHoy', () => sinRevisarHoy(base, hoy));
console.log(`  decisiones=${c.decisiones.length} planes=${c.planes.length} proximos=${c.proximos.length} acciones=${c.acciones.length} calendario=${c.calendario.length} empresas=${empresas.length}`);

console.log('\n— Bandeja (/oportunidades) —');
const filas = medir('bandejaOportunidades', () => bandejaOportunidades(base));
medir('contarBandeja', () => contarBandeja(base));
console.log(`  filas=${filas.length}`);

console.log('\n— Fichas por leer (/oportunidades/fichas) —');
medir('colaDeFichas', () => colaDeFichas(base, hoy));

console.log('\n— Captura de ficha (extensión) —');
medir('oportunidadParaFicha', () => oportunidadParaFicha(base, 'CP CON-SM-5-2026-GRL/UELS/CS-1', null));

console.log('\n— Base —');
console.log(base.prepare('PRAGMA journal_mode').get(), base.prepare('PRAGMA synchronous').get(), base.prepare('PRAGMA cache_size').get());
for (const t of ['oportunidades', 'procesos', 'hitos', 'historial', 'postulaciones', 'pasos_postulacion', 'actividades', 'capturas_ficha', 'centro_visto']) {
  const n = (base.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n;
  console.log(`  ${t.padEnd(22)} ${String(n).padStart(6)}`);
}
