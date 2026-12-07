import ExcelJS from 'exceljs';
import type { DB } from '@/lib/db';
import type { TipoHito } from '@/core/cartera/engine/deadlines';
import { ahoraISO, crearProceso, procesoPorNomenclatura, registrarHistorial } from '@/core/cartera/db/repo';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { ETAPAS_CERRADAS, type Etapa } from '@/core/cartera/engine/lifecycle';
import { crearEmpresa, guardarCandidato } from '@/core/repositorio/repo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { recalcular } from '@/core/cartera/engine/recalculo';
import { aplicarDelExcel, completarClasificacion, esClase } from '@/core/cartera/tipologia';

/**
 * Importa el Excel de cartera de Mónica (CARTERA_PROCESOS_*.xlsx) a la plataforma.
 *
 * Cada hoja es una línea de negocio. Cada convocatoria ocupa un bloque de filas: la primera trae el número,
 * la clase, el convocante, el valor referencial, la facturación que se exige como experiencia, el cronograma
 * (etiquetas en una celda y fechas en otra, una por línea), el comité y los socios; la siguiente trae
 * «[nomenclatura] objeto». Se puede importar varias veces: lo que ya existe se completa, no se duplica,
 * y lo que el equipo ya editó en la plataforma no se pisa.
 */

export const LINEA_POR_HOJA: Record<string, string> = {
  CARRETERAS: 'Carreteras',
  COLEGIOS: 'Colegios',
  HOSPITALES: 'Hospitales',
  'AGUA&SANEAMIENTO': 'Agua y saneamiento',
  'INTERNACIONALES&EXPRESION': 'Internacionales',
  'PROCESOS OXI': 'Obras por impuestos',
  'SERVICIOS_SUELOS Y AFINES': 'Servicios de suelos y afines',
  OBRAS_CARRETERAS: 'Obras de carreteras',
  OBRAS_HOSPITALES: 'Obras de hospitales',
  OBRAS_EDUCACION: 'Obras de educación',
};

/** Alias de socios que usa el Excel → nombre en el repositorio (y RUC, si se conoce). */
const SOCIOS: { patron: RegExp; nombre: string; ruc?: string; pais?: string }[] = [
  { patron: /^TONGJI/i, nombre: 'Shanghai Tongji Project Management & Consulting Co., Ltd.', ruc: '99000037296', pais: 'China' },
  { patron: /^BICC/i, nombre: 'Beijing International Construction Consulting Co., Ltd. Sucursal del Perú', ruc: '20615121925', pais: 'Perú' },
  { patron: /^HENAN/i, nombre: 'HENAN' },
  { patron: /^CISPDR/i, nombre: 'CISPDR' },
  { patron: /^TEC\s*4/i, nombre: 'TEC 4' },
  { patron: /^TIAN\s*G?\s*YOU|^TIANG YU/i, nombre: 'TIANYOU' },
  { patron: /^C\s*&\s*M/i, nombre: 'C&M' },
  { patron: /^SERCONSUL/i, nombre: 'SERCONSULT' },
  { patron: /^PROES/i, nombre: 'PROES' },
];

export interface FilaExcel {
  hoja: string;
  fila: number;
  numero: number;
  nomenclatura: string | null;
  objeto: string;
  clase: string | null;
  convocante: string | null;
  plazo: string | null;
  valor: number | null;
  experiencia: number | null;
  cronograma: string;
  fechas: string;
  comite: string[];
  socios: { nombre: string; pct: number | null }[];
  notasSocio: string[];
  observaciones: string[];
}

const texto = (v: ExcelJS.CellValue | undefined): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (v instanceof Date) return `${String(v.getUTCDate()).padStart(2, '0')}/${String(v.getUTCMonth() + 1).padStart(2, '0')}/${v.getUTCFullYear()}`;
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('result' in v) return texto(v.result as ExcelJS.CellValue);
    if ('text' in v) return String(v.text);
  }
  return String(v);
};
const numero = (v: ExcelJS.CellValue | undefined): number | null => {
  const t = texto(v).replace(/[^\d.,-]/g, '').replace(/,/g, '');
  const n = t ? Number(t) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
};
const lineas = (s: string) =>
  s
    .split(/\n/)
    .map((x) => x.trim())
    .filter(Boolean);

/** Una celda con dos o más líneas de nombres de persona es el comité de selección, no los socios. */
const esComite = (s: string) => {
  const ls = lineas(s).filter((l) => !/^\(?\s*no hay socio/i.test(l));
  return ls.length >= 2 && ls.filter((l) => /^[A-ZÁÉÍÓÚÑ]+(\s+[A-ZÁÉÍÓÚÑ]+){2,}$/.test(l)).length >= 2;
};

function leerSocios(s: string): { socios: FilaExcel['socios']; notas: string[] } {
  const socios: FilaExcel['socios'] = [];
  const notas: string[] = [];
  const partes = s
    .split(/\n|\/|&(?!\s*M)/)
    .map((x) => x.trim())
    .filter(Boolean);
  for (const p of partes) {
    const pct = p.match(/(\d{1,3})\s*%/);
    const limpio = p.replace(/\(?\s*\d{1,3}\s*%\s*\)?\??/g, '').replace(/\?+/g, '').trim();
    const conocido = SOCIOS.find((x) => x.patron.test(limpio));
    if (conocido) socios.push({ nombre: conocido.nombre, pct: pct ? Number(pct[1]) : null });
    else if (!limpio && pct && socios.length) socios[socios.length - 1]!.pct = Number(pct[1]);
    else if (limpio) notas.push(p.replace(/[()]/g, '').trim());
  }
  return { socios, notas };
}

/** Lee todas las hojas del libro y devuelve una fila por convocatoria. */
export async function leerExcelCartera(datos: Buffer | ArrayBuffer): Promise<FilaExcel[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(datos as ArrayBuffer);
  const filas: FilaExcel[] = [];
  wb.eachSheet((ws) => {
    const hoja = ws.name.trim();
    // Encabezado: la fila cuya primera celda dice «No».
    let enc = 0;
    for (let r = 1; r <= Math.min(8, ws.rowCount); r++) if (texto(ws.getRow(r).getCell(1).value).trim() === 'No') enc = r;
    if (!enc) return;
    for (let r = enc + 1; r <= ws.rowCount; r++) {
      const fila = ws.getRow(r);
      const celdaN = fila.getCell(1);
      // El número está combinado a lo alto del bloque: solo cuenta la celda principal.
      if (celdaN.isMerged && celdaN.master.address !== celdaN.address) continue;
      const n = celdaN.value;
      if (typeof n !== 'number' && !/^\d+$/.test(texto(n).trim())) continue;
      const sig = ws.getRow(r + 1);
      const nombre = texto(sig.getCell(2).value).replace(/\s+/g, ' ').trim();
      const m = nombre.match(/^\[([^\]]+)\]\s*(.*)$/);
      const valorCelda = (c: number) => numero(fila.getCell(c).value) ?? numero(sig.getCell(c).value);
      const c9 = texto(fila.getCell(9).value);
      // Hojas sin cronograma (internacionales): la fecha está en la columna 8.
      const conCronograma = /\(/.test(c9);
      // Columnas finales: comité (nombres de personas), socios y notas operativas, según la hoja.
      const finales = [11, 12, 13, 14].map((c) => texto(fila.getCell(c).value).trim()).filter(Boolean);
      let comite: string[] = [];
      const resto: string[] = [];
      for (const celda of finales) {
        if (!comite.length && esComite(celda)) comite = lineas(celda);
        else resto.push(celda);
      }
      const iSocios = resto.findIndex((c) => SOCIOS.some((x) => lineas(c.replace(/\//g, '\n')).some((l) => x.patron.test(l.replace(/^\(|\)$/g, '')))) || /socio|confirmar/i.test(c));
      const celdaSocios = iSocios >= 0 ? resto[iSocios]! : '';
      const socios = leerSocios(celdaSocios);
      const obs = resto
        .filter((_, i) => i !== iSocios)
        .map((x) => x.replace(/\s*\n\s*/g, ' ').trim())
        .map((x) => (/^x$/i.test(x) ? 'Marcada con X en el Excel' : x));
      filas.push({
        hoja,
        fila: r,
        numero: Number(texto(n)),
        nomenclatura: m ? m[1]!.trim() : null,
        // El objeto va junto a la nomenclatura en la misma celda o, en los bloques más nuevos, en la fila de abajo.
        objeto:
          (m ? m[2]! : nombre).replace(/[¿]/g, '"').trim() ||
          (m ? texto(ws.getRow(r + 2).getCell(2).value).replace(/\s+/g, ' ').replace(/[¿]/g, '"').trim() : '') ||
          texto(fila.getCell(2).value).trim(),
        clase: texto(fila.getCell(3).value).trim() || null,
        convocante: texto(fila.getCell(4).value).replace(/\s*\n\s*/g, ' ').trim() || null,
        plazo: /\d/.test(texto(fila.getCell(5).value)) ? texto(fila.getCell(5).value).replace(/\s+/g, ' ').trim() : null,
        valor: valorCelda(6),
        experiencia: conCronograma ? valorCelda(8) : valorCelda(7),
        cronograma: conCronograma ? c9 : '',
        fechas: conCronograma ? texto(fila.getCell(10).value) : texto(fila.getCell(8).value),
        comite,
        socios: socios.socios,
        notasSocio: socios.notas,
        observaciones: obs,
      });
    }
  });
  return filas;
}

// ------------------------------------------------------------------------------------------------ cronograma

function tipoEtiqueta(et: string): { tipo: TipoHito; prioridad: number } | null {
  const t = et.toLowerCase();
  if (t.includes('convocado')) return { tipo: 'CONVOCATORIA', prioridad: 1 };
  if (t.includes('consultas') || t.includes('expresi')) return { tipo: 'CONSULTAS', prioridad: 1 };
  if (t.includes('integrado')) return { tipo: 'INTEGRACION', prioridad: 2 };
  if (t.includes('integrar')) return { tipo: 'INTEGRACION', prioridad: 1 };
  if (t.includes('fija de presentaci')) return { tipo: 'PRESENTACION', prioridad: 0 };
  if (t.includes('presentaci')) return { tipo: 'PRESENTACION', prioridad: 1 };
  if (t.includes('buena pro')) return { tipo: 'BUENA_PRO', prioridad: 1 };
  return null;
}

function valorFecha(v: string): { fecha: string | null; texto: string | null } {
  const fechas = [...v.matchAll(/(\d{1,2})\/+(\d{1,2})\/+(\d{4})/g)];
  const ultima = fechas.at(-1);
  if (ultima) return { fecha: `${ultima[3]}-${ultima[2]!.padStart(2, '0')}-${ultima[1]!.padStart(2, '0')}`, texto: null };
  return { fecha: null, texto: v.trim() || null };
}

export function cronogramaDe(f: Pick<FilaExcel, 'cronograma' | 'fechas'>): { hitos: { tipo: TipoHito; fecha: string | null; valor_texto: string | null }[]; notas: string[] } {
  let etiquetas = [...f.cronograma.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]!);
  const ls = lineas(f.fechas);
  const notas = ls.filter((l) => l.startsWith('*')).map((l) => l.replace(/[*"]/g, '').trim());
  const valores = ls.filter((l) => !l.startsWith('*'));
  if (!etiquetas.length) {
    // Sin etiquetas: la única fecha que haya se toma como presentación.
    const v = valores.map(valorFecha).find((x) => x.fecha);
    return { hitos: v ? [{ tipo: 'PRESENTACION', fecha: v.fecha, valor_texto: null }] : [], notas };
  }
  while (etiquetas.length > valores.length && etiquetas.length && /contrato/i.test(etiquetas.at(-1) ?? '')) etiquetas = etiquetas.slice(0, -1);
  const porTipo = new Map<TipoHito, { tipo: TipoHito; fecha: string | null; valor_texto: string | null; prioridad: number }>();
  etiquetas.slice(0, valores.length).forEach((et, i) => {
    const t = tipoEtiqueta(et);
    if (!t) return;
    const v = valorFecha(valores[i]!);
    if (!v.fecha && !v.texto) return;
    const previo = porTipo.get(t.tipo);
    if (previo && (previo.prioridad > t.prioridad || (!v.fecha && previo.fecha))) return;
    porTipo.set(t.tipo, { tipo: t.tipo, fecha: v.fecha, valor_texto: v.fecha ? null : v.texto, prioridad: t.prioridad });
  });
  return { hitos: [...porTipo.values()].map(({ prioridad: _p, ...h }) => h), notas };
}

const NOMBRE_HITO_EXCEL: Record<string, string> = { CONSULTAS: 'consultas', INTEGRACION: 'integración', PRESENTACION: 'presentación', BUENA_PRO: 'buena pro', CONVOCATORIA: 'convocatoria' };

/** Lo que dice la nota de Mónica sobre el estado, traducido a la decisión de la cartera. */
function decisionDe(notas: string[], presentacion: string | null, hoy: string): 'PARTICIPAR' | 'PRESENTADO' | 'POR_REVISAR' {
  const t = notas.join(' ').toUpperCase();
  if (/ESPERA RESULTADO|PRESENTADO/.test(t)) return 'PRESENTADO';
  // «Próximo a presentar» solo sigue vigente si la presentación es futura o de la última semana;
  // si es más antigua, la nota quedó desactualizada.
  if (/PR[OÓ]XIMO A PRESENTAR/.test(t) && (!presentacion || presentacion >= restarDias(hoy, 7))) return 'PARTICIPAR';
  // Que una fila esté en el Excel no dice que alguien la evaluó: entra «Por evaluar», como todo el radar.
  return 'POR_REVISAR';
}

const restarDias = (f: string, n: number) => {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

// ------------------------------------------------------------------------------------------------ importación

export interface ResultadoImportacion {
  leidas: number;
  creadas: number;
  actualizadas: number;
  conCronograma: number;
  socios: number;
  /** Fechas que venían del Excel anterior y el Excel nuevo cambió. */
  fechasCambiadas: number;
  /** Convocatorias cuyo estado cambió según la nota del Excel (presentada, próxima a presentar). */
  estadosCambiados: number;
  /** Fechas en que el Excel dice otra cosa que el SEACE o que lo corregido en la plataforma: se mantiene lo de la plataforma. */
  avisos: string[];
}

function empresaPorNombre(db: DB, s: (typeof SOCIOS)[number] | { nombre: string; ruc?: string; pais?: string }, usuario: string): string {
  const ya = (s.ruc ? db.prepare('SELECT id FROM rep_empresas WHERE ruc = ?').get(s.ruc) : db.prepare('SELECT id FROM rep_empresas WHERE nombre = ?').get(s.nombre)) as { id: string } | undefined;
  return ya?.id ?? crearEmpresa(db, { nombre: s.nombre, ruc: s.ruc ?? null, pais: s.pais ?? null, rol: 'CLIENTE', notas: 'Registrada desde el Excel de cartera.' }, usuario);
}

export function importarFilas(db: DB, filas: FilaExcel[], usuario: string, hoy = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10)): ResultadoImportacion {
  const r: ResultadoImportacion = { leidas: filas.length, creadas: 0, actualizadas: 0, conCronograma: 0, socios: 0, fechasCambiadas: 0, estadosCambiados: 0, avisos: [] };
  const cambiados = new Set<string>();
  const vistos = new Set<string>();
  db.transaction(() => {
    for (const f of filas) {
      const clave = f.nomenclatura ?? `${f.convocante}|${f.objeto}`.slice(0, 200);
      if (vistos.has(clave)) continue; // el mismo proceso repetido en dos hojas: vale la primera
      vistos.add(clave);
      const crono = cronogramaDe(f);
      if (crono.hitos.length) r.conCronograma++;
      const linea = LINEA_POR_HOJA[f.hoja.toUpperCase()] ?? f.hoja;
      const notas = [...crono.notas, ...f.observaciones, ...f.notasSocio.map((n) => `Socio: ${n}`), ...(f.plazo ? [f.plazo] : [])];
      const observaciones = notas.length ? notas.map((n) => `Nota del Excel: ${n}`).join('\n') : null;
      const decision = decisionDe(crono.notas, crono.hitos.find((h) => h.tipo === 'PRESENTACION')?.fecha ?? null, hoy);
      const cliente = f.socios.length ? f.socios.map((s) => s.nombre.split(' ')[0] + (s.pct != null ? ` ${s.pct}%` : '')).join(' · ') : null;

      let existente = f.nomenclatura ? procesoPorNomenclatura(db, f.nomenclatura, f.convocante) : undefined;
      if (!existente && !f.nomenclatura)
        existente = db.prepare('SELECT * FROM procesos WHERE nomenclatura IS NULL AND entidad IS ? AND objeto = ?').get(f.convocante, f.objeto) as typeof existente;

      let id: string;
      if (existente) {
        id = existente.id;
        // Completar sin pisar lo que ya tiene (lo del SEACE o lo que editó el equipo).
        db.prepare(
          `UPDATE procesos SET
             valor_referencial = COALESCE(NULLIF(valor_referencial, 0), ?),
             moneda = COALESCE(moneda, 'PEN'),
             experiencia_exigida = COALESCE(experiencia_exigida, ?),
             comite = COALESCE(comite, ?),
             cliente = COALESCE(cliente, ?),
             observaciones = CASE WHEN observaciones IS NULL THEN ? WHEN ? IS NULL OR instr(observaciones, ?) > 0 THEN observaciones ELSE observaciones || char(10) || ? END,
             origen_migracion = COALESCE(origen_migracion, ?),
             linea = ?,
             tipo = ?,
             actualizado_en = ?
           WHERE id = ?`,
        ).run(
          f.valor, f.experiencia, f.comite.join(' · ') || null, cliente, observaciones, observaciones, observaciones ?? '', observaciones, `${f.hoja}!B${f.fila}`, linea,
          // La CLASE nueva reemplaza a la de un Excel anterior; el tipo de procedimiento del SEACE se queda.
          // Si quedara la CLASE vieja, la pasada que corre al final de esta importación la volvería a aplicar.
          existente.tipo == null || esClase(existente.tipo) ? f.clase : existente.tipo,
          ahoraISO(), id,
        );
        // La hoja es lo último que eligió Mónica: reemplaza la línea que había dejado el radar o un Excel
        // anterior (nadie la edita en la plataforma). Si quedara la vieja, la pasada de 15 minutos
        // volvería a leerla y desharía lo que dice la hoja nueva. La hoja y la CLASE corrigen el tipo,
        // el sector y el canal que había deducido una regla.
        r.avisos.push(...aplicarDelExcel(db, id, linea, f.clase));
        r.actualizadas++;
      } else {
        id = crearProceso(
          db,
          {
            nomenclatura: f.nomenclatura,
            origen: f.nomenclatura ? 'SEACE' : 'MANUAL',
            linea,
            cliente,
            observaciones,
            decision,
            origen_migracion: `${f.hoja}!B${f.fila}`,
            entidad: f.convocante,
            objeto: f.objeto,
            tipo: f.clase,
            valor_referencial: f.valor,
            moneda: 'PEN',
          },
          usuario,
          'MIGRACION',
        );
        db.prepare('UPDATE procesos SET experiencia_exigida = ?, comite = ? WHERE id = ?').run(f.experiencia, f.comite.join(' · ') || null, id);
        r.creadas++;
      }

      // Fechas: el Excel actualiza las que vinieron de un Excel anterior. Las leídas del SEACE o corregidas en la
      // plataforma se mantienen, y la diferencia queda como aviso.
      const hito = db.prepare('SELECT id, fecha, fuente FROM hitos WHERE proceso_id = ? AND tipo = ?');
      for (const h of crono.hitos) {
        const ya = hito.get(id, h.tipo) as { id: number; fecha: string | null; fuente: string } | undefined;
        if (!ya) {
          db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, valor_texto, fuente, estado_dato, autor) VALUES (?, ?, ?, ?, 'MIGRACION', 'MANUAL', ?)`).run(id, h.tipo, h.fecha, h.valor_texto, usuario);
          if (existente && h.fecha) cambiados.add(id);
          continue;
        }
        if (!h.fecha || ya.fecha === h.fecha) continue;
        if (ya.fuente === 'MIGRACION') {
          db.prepare(`UPDATE hitos SET fecha = ?, valor_texto = NULL, autor = ? WHERE id = ?`).run(h.fecha, usuario, ya.id);
          registrarHistorial(db, { autor: usuario, proceso_id: id, campo: `hito.${h.tipo}`, valor_anterior: ya.fecha, valor_nuevo: h.fecha, tipo: 'MIGRACION' });
          r.fechasCambiadas++;
          cambiados.add(id);
        } else if (h.fecha >= hoy || (ya.fecha ?? '') >= hoy) {
          r.avisos.push(`${f.nomenclatura ?? id}: ${NOMBRE_HITO_EXCEL[h.tipo] ?? h.tipo} ${ya.fecha ?? 'sin fecha'} en la plataforma (${ya.fuente === 'MANUAL' ? 'corregida manualmente' : 'leída del SEACE'}), ${h.fecha} en el Excel`);
        }
      }

      // Estado: la nota del Excel («espera resultados», «próximo a presentar») vale mientras nadie haya decidido en la plataforma.
      if (existente && decision !== 'POR_REVISAR' && existente.decision === 'POR_REVISAR') {
        const decidido = db.prepare(`SELECT 1 FROM historial WHERE proceso_id = ? AND campo = 'decision' AND tipo <> 'MIGRACION' LIMIT 1`).get(id);
        const presentacion = (db.prepare(`SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = 'PRESENTACION'`).get(id) as { fecha: string | null } | undefined)?.fecha ?? null;
        const vigente = decisionDe(crono.notas, presentacion, hoy);
        if (!decidido && vigente !== 'POR_REVISAR') {
          db.prepare('UPDATE procesos SET decision = ?, actualizado_en = ? WHERE id = ?').run(vigente, ahoraISO(), id);
          registrarHistorial(db, { autor: usuario, proceso_id: id, campo: 'decision', valor_anterior: existente.decision, valor_nuevo: vigente, tipo: 'MIGRACION' });
          // Lo mismo que «Preparar propuesta» en la ficha: si la pasada sin GBO la había cerrado, el Excel
          // dice que GBO la tomó y vuelve a abrirse. Lo que cerró el registro (consentida, desierta,
          // cancelada) sigue cerrado: una presentada así queda cerrada y el resultado se anota en la
          // ficha; una en preparación así se cerró sin presentarse.
          if (existente.cerrado_en && !(existente.etapa && ETAPAS_CERRADAS.has(existente.etapa as Etapa))) {
            db.prepare('UPDATE procesos SET cerrado_en = NULL, actualizado_en = ? WHERE id = ?').run(ahoraISO(), id);
            registrarHistorial(db, {
              autor: usuario,
              proceso_id: id,
              campo: 'cierre',
              valor_anterior: existente.cerrado_en,
              valor_nuevo: `Reabierta: ${vigente === 'PARTICIPAR' ? 'en preparación' : 'presentada'} según el Excel`,
              tipo: 'MIGRACION',
            });
          }
          sincronizarPostulacion(db, id, { autor: usuario });
          r.estadosCambiados++;
          cambiados.add(id);
        }
      }

      // Si el consorcio ya está confirmado en la plataforma, los socios tentativos del Excel no se agregan.
      const confirmado = db.prepare(`SELECT 1 FROM candidatos_postor WHERE proceso_id = ? AND estado = 'CONFIRMADO'`).get(id);
      for (const s of confirmado ? [] : f.socios) {
        const def = SOCIOS.find((x) => x.nombre === s.nombre) ?? { nombre: s.nombre };
        const emp = empresaPorNombre(db, def, usuario);
        const ya = db.prepare('SELECT 1 FROM candidatos_postor WHERE proceso_id = ? AND empresa_id = ?').get(id, emp);
        if (!ya) {
          guardarCandidato(db, id, emp, s.pct, 'POR_CONFIRMAR', usuario, 'Según el Excel de cartera');
          r.socios++;
        }
      }

      if (!existente && decision !== 'POR_REVISAR') sincronizarPostulacion(db, id, { autor: usuario });
      if (!existente) registrarHistorial(db, { autor: usuario, proceso_id: id, campo: 'importacion', valor_nuevo: `Excel ${f.hoja} fila ${f.fila}`, tipo: 'MIGRACION' });
    }
    const cfg = leerConfiguracion(db);
    for (const id of cambiados) recalcular(db, id, hoy, cfg);
    // La hoja dice el tipo de trabajo, el sector y el canal: sin esto, lo importado no cae en
    // ninguna pestaña (así quedaron 25 procesos del Excel del 4/12 hasta el 7/12).
    completarClasificacion(db);
  })();
  return r;
}

export async function importarExcelCartera(db: DB, datos: Buffer | ArrayBuffer, usuario: string): Promise<ResultadoImportacion> {
  return importarFilas(db, await leerExcelCartera(datos), usuario);
}
