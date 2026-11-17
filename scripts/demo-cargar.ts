/**
 * Carga de DEMOSTRACIÓN (no es la migración de la Etapa 4).
 * Uso: npm run demo:cargar            (crea data/demo.db desde cero)
 *
 * - Cronograma: del Excel legado (docs/demo_semilla_excel.json), con un emparejador simple;
 *   los bloques que no se emparejan quedan sin cronograma y marcados para revisar en el SEACE.
 * - Estado, entidad, objeto y valor: de las respuestas reales del OECE grabadas
 *   (tests/cartera/fixtures/ocds/), sin conexión a internet.
 * - Calcula plazos, semáforo y la marca «Revisar en el SEACE» con las reglas del MVP.
 */
import { existsSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { abrirBase } from '../lib/db';
import { contarTarjetas } from '../core/cartera/db/consultas';
import { sincronizarPostulacion } from '../core/postulaciones/engine/transiciones';
import { actualizarPostulacion, crearOportunidad, criteriosActivos, postulacionDe, terminarPaso } from '../core/postulaciones/db/repo';
import { criterioQueAcepta, lineaSugerida } from '../core/postulaciones/engine/busqueda';
import { contarBandeja } from '../core/postulaciones/db/consultas';
import { crearProceso, editarEquipo, escribirSistema, procesoPorNomenclatura } from '../core/cartera/db/repo';
import { leerConfiguracion } from '../core/cartera/db/configuracion';
import { hoyLima, type TipoHito, sumarDias } from '../core/cartera/engine/deadlines';
import { aplicarFuente } from '../core/cartera/engine/diff';
import { cicloDeVida } from '../core/cartera/engine/lifecycle';
import { recalcular } from '../core/cartera/engine/recalculo';
import { evaluarRevision } from '../core/cartera/engine/revision';
import { mapearOcds } from '../core/cartera/ocds/mapper';
import type { OcdsRecordResponse } from '../core/cartera/ocds/client';

interface FilaSemilla {
  nomenclatura: string;
  hoja: string;
  fila: number;
  objeto: string;
  clase: string | null;
  convocante: string | null;
  valor: number | null;
  cronograma: string;
  fechas: string;
  socio: string | null;
  observaciones: string | null;
}

const RUTA = process.env.DATABASE_PATH ?? './data/demo.db';
if (!/demo/.test(RUTA)) {
  console.error('Por seguridad, la carga de demostración solo escribe en una base cuyo nombre contenga «demo».');
  process.exit(1);
}
const LINEAS: Record<string, string> = {
  CARRETERAS: 'Carreteras',
  COLEGIOS: 'Colegios',
  HOSPITALES: 'Hospitales',
  'AGUA&SANEAMIENTO': 'Agua y saneamiento',
  'SERVICIOS_SUELOS y AFINES': 'Servicios de suelos y afines',
  OBRAS_CARRETERAS: 'Obras de carreteras',
  OBRAS_HOSPITALES: 'Obras de hospitales',
  OBRAS_EDUCACION: 'Obras de educación',
};

/** Etiqueta del Excel → tipo de hito. «Integrado» (real) prevalece sobre «a integrar» (previsto). */
function tipoEtiqueta(et: string): { tipo: TipoHito; prioridad: number } | null {
  const t = et.toLowerCase();
  if (t.includes('convocado')) return { tipo: 'CONVOCATORIA', prioridad: 1 };
  if (t.includes('consultas') || t.includes('expresi')) return { tipo: 'CONSULTAS', prioridad: 1 };
  if (t.includes('integrado')) return { tipo: 'INTEGRACION', prioridad: 2 };
  if (t.includes('integrar')) return { tipo: 'INTEGRACION', prioridad: 1 };
  // En la ficha real de CP CON-SM-5-2026-CS-GRP-1 la presentación coincide con «Fecha de presentación de Oferta»;
  // «Fecha fija de presentación» se usa solo si la otra falta.
  if (t.includes('fija de presentaci')) return { tipo: 'PRESENTACION', prioridad: 0 };
  if (t.includes('presentaci')) return { tipo: 'PRESENTACION', prioridad: 1 };
  if (t.includes('buena pro')) return { tipo: 'BUENA_PRO', prioridad: 1 };
  return null; // contrato y otros
}

function valorCelda(v: string): { fecha: string | null; texto: string | null } {
  const fechas = [...v.matchAll(/(\d{1,2})\/+(\d{1,2})\/+(\d{4})/g)];
  const ultima = fechas.at(-1);
  if (ultima) return { fecha: `${ultima[3]}-${ultima[2]!.padStart(2, '0')}-${ultima[1]!.padStart(2, '0')}`, texto: null };
  return { fecha: null, texto: v.trim() || null };
}

/** Empareja etiquetas y valores; solo si la cantidad coincide (si no, el bloque no se usa). */
function cronogramaExcel(f: FilaSemilla): { hitos: { tipo: TipoHito; fecha: string | null; valor_texto: string | null }[]; notas: string[]; ok: boolean } {
  let etiquetas = [...f.cronograma.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]!);
  const lineas = f.fechas.split('\n').map((l) => l.trim()).filter(Boolean);
  const notas = lineas.filter((l) => l.startsWith('*'));
  const valores = lineas.filter((l) => !l.startsWith('*'));
  // Caso habitual del Excel: la última etiqueta («Fecha de contrato») aún no tiene valor.
  if (etiquetas.length === valores.length + 1 && /contrato/i.test(etiquetas.at(-1) ?? '')) etiquetas = etiquetas.slice(0, -1);
  if (!etiquetas.length || etiquetas.length !== valores.length) return { hitos: [], notas, ok: false };
  const porTipo = new Map<TipoHito, { tipo: TipoHito; fecha: string | null; valor_texto: string | null; prioridad: number }>();
  etiquetas.forEach((et, i) => {
    const t = tipoEtiqueta(et);
    if (!t) return;
    const v = valorCelda(valores[i]!);
    if (!v.fecha && !v.texto) return;
    const previo = porTipo.get(t.tipo);
    if (previo && (previo.prioridad > t.prioridad || (!v.fecha && previo.fecha))) return;
    porTipo.set(t.tipo, { tipo: t.tipo, fecha: v.fecha, valor_texto: v.fecha ? null : v.texto, prioridad: t.prioridad });
  });
  return { hitos: [...porTipo.values()].map(({ prioridad: _p, ...h }) => h), notas, ok: true };
}

const LINEA_ELEGIDA: Record<string, string> = {
  // Decisión 28: procesos repetidos entre hojas
  'LP-SM-10-2026-GRJ-1': 'OBRAS_CARRETERAS',
  'LP-SM-1-2026-INABIF-1': 'OBRAS_HOSPITALES',
};

const archivoFixture = (nom: string) => path.join('tests/cartera/fixtures/ocds', `${nom.replace(/[^A-Za-z0-9-]+/g, '_')}.json`);

// La carga rehace procesos, cronogramas, historial y capturas de ficha, pero conserva los usuarios y las
// claves de la extensión: así no hay que volver a crear el usuario ni configurar la extensión (decisión 34).
type Fila = Record<string, unknown>;
let usuarios: Fila[] = [];
let claves: Fila[] = [];
if (existsSync(RUTA) && !process.argv.includes('--conservar')) {
  const previa = abrirBase(RUTA);
  usuarios = previa.prepare('SELECT * FROM users').all() as Fila[];
  claves = previa.prepare('SELECT * FROM claves_extension').all() as Fila[];
  previa.close();
  for (const sufijo of ['', '-wal', '-shm']) rmSync(RUTA + sufijo, { force: true });
}
const db = abrirBase(RUTA);
const reinsertar = (tabla: string, filas: Fila[]) => {
  for (const f of filas) {
    const cols = Object.keys(f);
    db.prepare(`INSERT OR IGNORE INTO ${tabla} (${cols.join(', ')}) VALUES (${cols.map((c) => '@' + c).join(', ')})`).run(f);
  }
};
reinsertar('users', usuarios);
reinsertar('claves_extension', claves);
const cfg = leerConfiguracion(db);
const hoy = hoyLima();
const semilla = JSON.parse(readFileSync('docs/demo_semilla_excel.json', 'utf8')) as FilaSemilla[];

const esHabil = (d: string): boolean => {
  const w = new Date(`${d}T12:00:00Z`).getUTCDay();
  return w !== 0 && w !== 6 && !cfg.feriadosSet.has(d);
};
const siguienteHabil = (d: string): string => {
  let x = sumarDias(d, 1);
  while (!esHabil(x)) x = sumarDias(x, 1);
  return x;
};
const diaHabilAtras = (n: number): string => {
  let d = hoy;
  for (let i = 0; i < n; ) {
    d = sumarDias(d, -1);
    const w = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (w !== 0 && w !== 6 && !cfg.feriadosSet.has(d)) i++;
  }
  return `${d}T15:00:00.000Z`;
};
/**
 * Las dos licitaciones de los 87 en las que GBO figura como postor en los datos abiertos del OECE.
 * Pasaron por toda la cadena, así que sirven de ejemplo completo y de medición «antes» (decisión 39).
 * Las fechas de los pasos 1, 2, 6 y 7 son reales; el detalle interno de los pasos 3, 4 y 5 no se
 * conoce todavía, así que la postulación queda marcada como reconstruida.
 */
const DEMO_PARTICIPADAS: Record<
  string,
  { decidida: string; envio: string; buenaPro: string; nota: string; monto: number; presentacion: string; consultas?: string }
> = {
  'CP SER-SM-20-2026-GRTC-1': {
    decidida: '2026-07-13T15:00:00.000Z',
    envio: '2026-08-31T15:00:00.000Z',
    buenaPro: '2026-09-01T15:00:00.000Z',
    nota: 'Buena pro a CONSORCIO DRILLING CORPORATION (S/ 1 299 208). GBO figura entre los 34 postores en los datos abiertos del OECE.',
    monto: 1299208,
    presentacion: '2026-08-31',
    consultas: '2026-07-17',
  },
  'CP-ABR-2-2025-MIDAGRI-PSI-3': {
    decidida: '2026-06-22T15:00:00.000Z',
    envio: '2026-08-18T15:00:00.000Z',
    buenaPro: '2026-11-05T15:00:00.000Z',
    nota: 'Buena pro a INGEOTECON CONTRATISTAS Y EJECUTORES E.I.R.L. (S/ 420 000). GBO figura entre los 14 postores en los datos abiertos del OECE.',
    monto: 420000,
    presentacion: '2026-08-18',
    consultas: '2026-08-12',
  },
};

/**
 * Una convocatoria sigue abierta a postulación si su presentación es hoy o después y el OECE no la
 * declaró nula, desierta ni cancelada. Esas no entran a la cartera: van a la bandeja de
 * oportunidades, porque GBO todavía no decidió si se presenta (decisión 39).
 */
const estadoOece = (nom: string): string | null => {
  const fx = archivoFixture(nom);
  if (!existsSync(fx)) return null;
  const rec = (JSON.parse(readFileSync(fx, 'utf8')) as OcdsRecordResponse).records?.[0];
  return rec?.compiledRelease?.tender?.items?.[0]?.statusDetails ?? null;
};
const CERRADOS = ['NULO', 'DESIERTO', 'CANCELADO', 'CONSENTIDO', 'CONTRATADO', 'ADJUDICADO'];
const datosOcds = (nom: string) => {
  const fx = archivoFixture(nom);
  if (!existsSync(fx)) return null;
  const rec = (JSON.parse(readFileSync(fx, 'utf8')) as OcdsRecordResponse).records?.[0];
  return rec?.compiledRelease ?? null;
};

/**
 * Sigue abierta a postulación: presentación de hoy en adelante y sin cierre publicado en el OECE.
 */
const sigueAbierta = (f: FilaSemilla): string | null => {
  const p = cronogramaExcel(f).hitos.find((h) => h.tipo === 'PRESENTACION')?.fecha ?? null;
  if (!p || p < hoy) return null;
  const e = estadoOece(f.nomenclatura);
  return e && CERRADOS.includes(e) ? null : p;
};

/**
 * Para la demostración, la cartera arranca cargada y una sola convocatoria queda en la bandeja:
 * la de presentación más lejana, que es la que deja margen para mostrar el paso de decidir
 * «Postular» y ver cómo entra a la cartera con sus 12 pasos (decisión 40).
 */
const abiertas = semilla
  .filter((f) => !(LINEA_ELEGIDA[f.nomenclatura] && f.hoja !== LINEA_ELEGIDA[f.nomenclatura]))
  .map((f) => ({ f, presentacion: sigueAbierta(f) }))
  .filter((x): x is { f: FilaSemilla; presentacion: string } => x.presentacion !== null)
  .sort((a, b) => b.presentacion.localeCompare(a.presentacion) || a.f.nomenclatura.localeCompare(b.f.nomenclatura));
const PARA_LA_BANDEJA = abiertas[0]?.f.nomenclatura ?? null;

let creados = 0, conCronograma = 0, conFuente = 0, enBandeja = 0, fueraDePlazo = 0;
for (const f of semilla) {
  const elegida = LINEA_ELEGIDA[f.nomenclatura];
  if (elegida && f.hoja !== elegida) continue;
  if (procesoPorNomenclatura(db, f.nomenclatura)) continue; // repetido en la misma hoja

  const crono = cronogramaExcel(f);
  const presentacion = crono.hitos.find((h) => h.tipo === 'PRESENTACION')?.fecha ?? null;
  const estado = estadoOece(f.nomenclatura);
  const convocatoria = crono.hitos.find((h) => h.tipo === 'CONVOCATORIA')?.fecha ?? null;
  const abierta = presentacion && presentacion >= hoy && !(estado && CERRADOS.includes(estado));
  if (abierta && f.nomenclatura === PARA_LA_BANDEJA) {
    const cr = datosOcds(f.nomenclatura);
    const conv = {
      ocid: cr?.ocid ?? `demo-${f.nomenclatura}`,
      nomenclatura: f.nomenclatura,
      entidad: f.convocante ?? null,
      objeto: f.objeto || cr?.tender?.description || null,
      tipo: cr?.tender?.procurementMethodDetails ?? f.clase ?? null,
      categoria: cr?.tender?.mainProcurementCategory ?? null,
      valor: f.valor ?? null,
      moneda: f.valor ? 'PEN' : null,
      publicada_en: convocatoria ?? cr?.tender?.tenderPeriod?.startDate?.slice(0, 10) ?? null,
      presentacion,
    };
    const criterio = criterioQueAcepta(conv, criteriosActivos(db)) ?? criteriosActivos(db)[0]!;
    // La búsqueda diaria la habría encontrado un día hábil después de la convocatoria, a las 10:20.
    const detectada = `${conv.publicada_en ? siguienteHabil(conv.publicada_en) : hoy}T15:20:00.000Z`;
    crearOportunidad(
      db,
      // La línea viene de la hoja del Excel: es la clasificación que ya hizo GBO. Las palabras del
      // objeto solo se usan para las convocatorias nuevas que trae la búsqueda diaria.
      { ...conv, valor_referencial: conv.valor, criterio_id: criterio.id, linea_sugerida: LINEAS[f.hoja] ?? lineaSugerida(conv.objeto, criterio) },
      detectada,
    );
    enBandeja++;
    continue;
  }
  // Lo que ya no admite participación no entra a la base: la plataforma arranca con lo vigente.
  // Las dos licitaciones en las que GBO ya participó sí entran, como ejemplo de la cadena completa.
  if (!abierta && !DEMO_PARTICIPADAS[f.nomenclatura]) {
    fueraDePlazo++;
    continue;
  }

  const id = db.transaction(() => {
    const id = crearProceso(
      db,
      {
        nomenclatura: f.nomenclatura,
        origen: 'SEACE',
        linea: LINEAS[f.hoja] ?? f.hoja,
        cliente: f.socio ? f.socio.split('\n').map((x) => x.trim()).filter(Boolean).join(' · ') : null,
        observaciones: [f.observaciones, ...crono.notas.map((n) => `Nota del Excel: ${n.replace(/\*/g, '').trim()}`)].filter(Boolean).join('\n') || null,
        decision: 'EVALUANDO',
        origen_migracion: `${f.hoja}!B${f.fila}`,
        entidad: f.convocante,
        objeto: f.objeto,
        tipo: f.clase,
        valor_referencial: f.valor,
        moneda: f.valor ? 'PEN' : null,
      },
      'sistema',
      'MIGRACION',
    );
    for (const h of crono.hitos) {
      db.prepare(
        `INSERT INTO hitos (proceso_id, tipo, fecha, valor_texto, fuente, estado_dato, autor) VALUES (?, ?, ?, ?, 'MIGRACION', 'MANUAL', 'sistema')`,
      ).run(id, h.tipo, h.fecha, h.valor_texto);
    }
    return id;
  })();
  creados++;
  if (crono.hitos.length) conCronograma++;

  const fx = archivoFixture(f.nomenclatura);
  if (existsSync(fx)) {
    const rec = (JSON.parse(readFileSync(fx, 'utf8')) as OcdsRecordResponse).records?.[0];
    if (rec?.compiledRelease) {
      const { datos, senales } = mapearOcds(rec.compiledRelease);
      aplicarFuente(db, id, datos, { autor: 'sistema', hoy });
      recalcular(db, id, hoy, cfg, cicloDeVida(senales, hoy));
      escribirSistema(db, id, { ficha_url: 'https://prod2.seace.gob.pe/seacebus-uiwd-pub/buscadorPublico/buscadorPublico.xhtml' });
      conFuente++;
    }
  } else {
    recalcular(db, id, hoy, cfg);
  }
  evaluarRevision(db, id, hoy, cfg);
}

// Postulaciones: los procesos con decisión tomada entran al seguimiento de los 12 pasos (decisión 36).
// En la demostración se simula el avance de las que están en preparación para que la matriz se vea con datos.
interface AvanceDemo { decidida: number; paso4?: number; paso5?: number; cliente?: string }
const DEMO_AVANCE: Record<string, AvanceDemo> = {
  'CP CON-SM-25-2026-CS/GR PUNO-1': { decidida: 6, cliente: 'TONGJI' },
  'CP CON-SM-30-2026-GRU-GR-C-1': { decidida: 7, paso4: 2, cliente: 'MJIPM' },
  'CP CON-SM-17-2026-GRU-GR-C-1': { decidida: 9, paso4: 3, paso5: 1, cliente: 'BICC' },
  'CP SER-SM-47-2026-SEDAPAL-1': { decidida: 4, cliente: 'TIANG YU' },
  'CP CON-SM-45-2026-GRU-GR-C-1': { decidida: 3, cliente: 'TONGJI' },
  'CP CON-SM-38-2026-GRU-GR-C-1': { decidida: 2, cliente: 'MJIPM' },
};
let postulaciones = 0;
for (const proc of db.prepare('SELECT id, nomenclatura, decision FROM procesos').all() as { id: string; nomenclatura: string; decision: string }[]) {
  if (proc.decision === 'POR_REVISAR') continue;
  sincronizarPostulacion(db, proc.id, { ahora: diaHabilAtras(4) });
  postulaciones++;
  // El paso 1 va de la convocatoria a la detección, como lo haría la búsqueda diaria; el paso 2
  // empieza ahí. Sin esto, la demostración arrancaría todas las cadenas el día de la carga.
  const convocada = (db.prepare(`SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = 'CONVOCATORIA'`).get(proc.id) as
    | { fecha: string }
    | undefined)?.fecha;
  if (convocada) {
    const postInicial = postulacionDe(db, proc.id)!;
    const deteccion = `${siguienteHabil(convocada)}T15:20:00.000Z`;
    db.prepare(
      `UPDATE pasos_postulacion SET inicio = ?, fin = ?, origen_inicio = 'RECONSTRUIDO', origen_fin = 'RECONSTRUIDO'
       WHERE postulacion_id = ? AND numero = 1`,
    ).run(`${convocada}T15:00:00.000Z`, deteccion, postInicial.id);
    db.prepare(
      `UPDATE pasos_postulacion SET inicio = ?, origen_inicio = 'RECONSTRUIDO' WHERE postulacion_id = ? AND numero = 2`,
    ).run(deteccion, postInicial.id);
  }
  const participada = DEMO_PARTICIPADAS[proc.nomenclatura];
  if (participada) {
    // El lector del Excel no alcanzó a separar la fecha de presentación en la hoja de suelos:
    // se completa aquí con la del archivo original, porque estas dos son el ejemplo de la reunión.
    const ponerHito = db.prepare(
      `INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, ?, ?, 'MIGRACION', 'MANUAL', 'sistema')`,
    );
    const tiene = (t: string) =>
      db.prepare('SELECT 1 FROM hitos WHERE proceso_id = ? AND tipo = ?').get(proc.id, t) !== undefined;
    if (!tiene('PRESENTACION')) ponerHito.run(proc.id, 'PRESENTACION', participada.presentacion);
    if (participada.consultas && !tiene('CONSULTAS')) ponerHito.run(proc.id, 'CONSULTAS', participada.consultas);
    recalcular(db, proc.id, hoy, cfg);

    // La cadena completa: se decidió postular, se envió la propuesta y se conoció la buena pro.
    editarEquipo(db, proc.id, { decision: 'PARTICIPAR' }, 'sistema');
    sincronizarPostulacion(db, proc.id, { ahora: participada.decidida });
    editarEquipo(db, proc.id, { decision: 'PRESENTADO' }, 'sistema');
    sincronizarPostulacion(db, proc.id, { ahora: participada.envio });
    const post = postulacionDe(db, proc.id)!;
    const ctx = { autor: 'sistema', procesoId: proc.id };
    actualizarPostulacion(db, post.id, {
      situacion: 'NO_GANADA',
      resultado: 'NO_GANO',
      resultado_fuente: 'SEACE',
      resultado_nota: participada.nota,
      monto_adjudicado: participada.monto,
      reconstruida: 1,
    });
    sincronizarPostulacion(db, proc.id, { ahora: participada.buenaPro });
    // Cadena terminada: no hay nada que confirmar en el SEACE.
    escribirSistema(db, proc.id, { revision_pendiente: 0, motivo_revision: null });
    continue;
  }

  const avance = DEMO_AVANCE[proc.nomenclatura];
  if (!avance) continue;
  // El equipo decidió postular hace unos días: así la matriz muestra tiempo en cancha real.
  editarEquipo(db, proc.id, { decision: 'PARTICIPAR', cliente: avance.cliente ?? null }, 'sistema');
  sincronizarPostulacion(db, proc.id, { ahora: diaHabilAtras(avance.decidida) });
  const post = postulacionDe(db, proc.id);
  if (!post) continue;
  const ctx = { autor: 'sistema', procesoId: proc.id };
  if (avance.paso4) terminarPaso(db, post.id, 4, diaHabilAtras(avance.paso4), 'EQUIPO', ctx);
  if (avance.paso5) terminarPaso(db, post.id, 5, diaHabilAtras(avance.paso5), 'EQUIPO', ctx);
  sincronizarPostulacion(db, proc.id, { ahora: diaHabilAtras(0) });
}

// Las diferencias entre el Excel y el OECE de esta carga quedan en el historial (DIFERENCIA), pero no son
// cambios de cronograma ocurridos: la marca «▲ cambió» queda para lo que se detecte desde ahora.
db.prepare('UPDATE procesos SET cambio_cronograma_en = NULL').run();

const marcados = (db.prepare('SELECT COUNT(*) n FROM procesos WHERE revision_pendiente = 1').get() as { n: number }).n;
const porSemaforo = db.prepare('SELECT semaforo, COUNT(*) n FROM procesos GROUP BY semaforo ORDER BY n DESC').all();
console.log(`Base de demostración: ${RUTA} (hoy = ${hoy})`);
console.log(`Convocatorias por decidir en la bandeja: ${enBandeja} · procesos en la cartera: ${creados} · fuera de plazo, no cargados: ${fueraDePlazo}`);
console.log(`Detalle: ${creados} · con cronograma del Excel: ${conCronograma} · con datos del OECE: ${conFuente} · por revisar en el SEACE: ${marcados}`);
console.log('Semáforo:', porSemaforo);
const t = contarTarjetas(db, hoy);
console.log(`Abiertos a postulación: ${t.abiertos} (revisar hoy: ${t.revisarHoy}) · en evaluación: ${t.enEvaluacion}`);
const b = contarBandeja(db);
console.log(`Postulaciones creadas: ${postulaciones} · convocatorias por decidir en la bandeja: ${b.nuevas}`);
console.log(`Usuarios conservados: ${usuarios.length} · claves de extensión conservadas: ${claves.length}`);
