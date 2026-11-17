import ExcelJS from 'exceljs';
import type { DB } from '@/lib/db';
import { REGLAS } from './reglas';
import {
  bitacoraDe,
  documentosDe,
  evaluacionesDe,
  evidenciasDe,
  obtenerCorrida,
  obtenerRevision,
  requisitosDe,
} from './repo';
import {
  NOMBRE_CATEGORIA,
  NOMBRE_OBJETO,
  estadoEfectivo,
  json,
  type Veredicto,
} from './tipos';

/** Excel trazable: cada fila se rastrea a su requisito, su evidencia, su documento y su huella digital. */

const COLOR: Record<string, string> = { CUMPLE: 'FFE8F4EC', 'NO CUMPLE': 'FFFDECEA', 'NO DETERMINABLE': 'FFFDF3E2' };

export function hoja(libro: ExcelJS.Workbook, nombre: string, columnas: { h: string; w: number }[], filas: (string | number | null)[][], colEstado?: number) {
  const ws = libro.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = columnas.map((c) => ({ header: c.h, width: c.w }));
  const enc = ws.getRow(1);
  enc.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Arial', size: 10 };
  enc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF001F3D' } };
  enc.alignment = { vertical: 'middle', wrapText: true };
  for (const f of filas) {
    const fila = ws.addRow(f);
    fila.font = { name: 'Arial', size: 10 };
    fila.alignment = { vertical: 'top', wrapText: true };
    if (colEstado !== undefined) {
      const color = COLOR[String(f[colEstado])];
      if (color) fila.getCell(colEstado + 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
    }
  }
  if (filas.length > 0) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columnas.length } };
  return ws;
}

export async function generarExcel(db: DB, corridaId: string): Promise<Buffer> {
  const c = obtenerCorrida(db, corridaId);
  if (!c) throw new Error('La corrida no existe');
  const rev = obtenerRevision(db, c.revision_id)!;
  const reqs = requisitosDe(db, rev.id);
  const evals = evaluacionesDe(db, corridaId);
  const docs = documentosDe(db, rev.id);
  const evid = evidenciasDe(db, corridaId);
  const v = json<Veredicto | null>(c.veredicto, null);
  const uso = json<Record<string, unknown>>(c.uso, {});
  const versiones = json<Record<string, string>>(c.versiones, {});
  const porReq = new Map(evals.map((e) => [e.requisito, e]));
  const hashDe = new Map(docs.map((d) => [d.codigo, d.sha256]));
  const nombreDe = new Map(docs.map((d) => [d.codigo, d.nombre_original]));

  const libro = new ExcelJS.Workbook();
  libro.creator = 'Control de calidad documental';
  libro.created = new Date();

  // 1. Resumen
  const resumen: [string, string | number | null][] = [
    ['Revisión', rev.id],
    ['Concurso', rev.nombre],
    ['Cliente', rev.cliente],
    ['Entidad', rev.entidad],
    ['Objeto', NOMBRE_OBJETO[rev.objeto]],
    ['Fecha de presentación', rev.fecha_presentacion],
    ['Corrida', c.id],
    ['Proveedor de IA', c.proveedor === 'simulado' ? 'Simulado (sin IA)' : c.proveedor],
    ['Modelo', c.modelo],
    ['Versiones de instrucciones y reglas', Object.entries(versiones).map(([k, x]) => `${k} ${x}`).join(' · ')],
    ['Fecha del análisis', c.terminada_en ?? c.iniciada_en],
    ['Veredicto', v?.veredicto ?? 'Sin calcular'],
    ['Cumplimiento ponderado (%)', v?.cumplimiento_pct ?? 'Sin datos suficientes'],
    ['Incumplimiento (%)', v?.incumplimiento_pct ?? 'Sin datos suficientes'],
    ['Cobertura (%)', v?.cobertura_pct ?? null],
    ['Requisitos considerados', v?.conteos.total ?? null],
    ['Cumple', v?.conteos.cumple ?? null],
    ['No cumple', v?.conteos.no_cumple ?? null],
    ['No determinable', v?.conteos.no_determinable ?? null],
    ['Costo de la corrida (USD)', typeof uso.total_usd === 'number' ? uso.total_usd : null],
    ['Alcance', 'Insumo técnico para el auditor; no constituye una opinión legal ni califica la subsanabilidad.'],
  ];
  const wsr = libro.addWorksheet('Resumen');
  wsr.columns = [{ width: 38 }, { width: 90 }];
  for (const [k, val] of resumen) {
    const fila = wsr.addRow([k, val]);
    fila.getCell(1).font = { bold: true, name: 'Arial', size: 10 };
    fila.getCell(2).font = { name: 'Arial', size: 10 };
    fila.getCell(2).alignment = { wrapText: true, vertical: 'top' };
  }

  // 2. Matriz
  const refTexto = (r: (typeof reqs)[number]) =>
    json<{ documento: string; pagina: number; numeral: string | null }[]>(r.referencias, [])
      .map((x) => `${x.documento} p.${x.pagina}${x.numeral ? ` n.${x.numeral}` : ''}`)
      .join('; ');
  const filaMatriz = (r: (typeof reqs)[number]) => {
    const e = porReq.get(r.codigo);
    const citas = e ? json<{ document_id: string; page: number }[]>(e.evidencia, []) : [];
    return [
      r.codigo,
      NOMBRE_CATEGORIA[r.categoria],
      r.eliminatorio ? 'Sí' : 'No',
      r.peso,
      r.descripcion,
      r.condicion,
      refTexto(r),
      e?.estado ?? 'Sin evaluar',
      e?.correccion_estado ?? '',
      e ? estadoEfectivo(e) : 'Sin evaluar',
      e?.razon ?? '',
      citas[0] ? `${nombreDe.get(citas[0].document_id) ?? citas[0].document_id}, p.${citas[0].page}` : '',
      e?.confianza ?? null,
    ];
  };
  hoja(
    libro,
    'Matriz',
    [
      { h: 'ID', w: 9 }, { h: 'Categoría', w: 16 }, { h: 'Eliminatorio', w: 12 }, { h: 'Peso', w: 7 }, { h: 'Requisito', w: 50 }, { h: 'Condición', w: 50 },
      { h: 'Referencia a las bases', w: 24 }, { h: 'Estado del sistema', w: 16 }, { h: 'Estado del auditor', w: 16 }, { h: 'Estado efectivo', w: 16 },
      { h: 'Razón', w: 50 }, { h: 'Evidencia principal', w: 34 }, { h: 'Confianza', w: 10 },
    ],
    reqs.filter((r) => r.categoria !== 'factor_evaluacion').map(filaMatriz),
    9,
  );

  // 3 y 4. Incumplimientos y no determinables
  const efectivo = (cod: string) => (porReq.get(cod) ? estadoEfectivo(porReq.get(cod)!) : 'NO DETERMINABLE');
  hoja(
    libro,
    'Incumplimientos',
    [{ h: 'ID', w: 9 }, { h: 'Requisito', w: 50 }, { h: 'Razón', w: 60 }, { h: 'Evidencias', w: 60 }],
    reqs
      .filter((r) => r.categoria !== 'factor_evaluacion' && efectivo(r.codigo) === 'NO CUMPLE' && porReq.get(r.codigo))
      .map((r) => {
        const e = porReq.get(r.codigo)!;
        const citas = json<{ document_id: string; page: number; excerpt: string }[]>(e.evidencia, []);
        return [r.codigo, r.descripcion, e.correccion_motivo ? `${e.razon} (corrección: ${e.correccion_motivo})` : e.razon, citas.map((x) => `${nombreDe.get(x.document_id) ?? x.document_id} p.${x.page}: «${x.excerpt}»`).join('\n')];
      }),
  );
  hoja(
    libro,
    'No determinables',
    [{ h: 'ID', w: 9 }, { h: 'Requisito', w: 50 }, { h: 'Evidencia faltante', w: 55 }, { h: 'Contradicciones', w: 55 }],
    reqs
      .filter((r) => r.categoria !== 'factor_evaluacion' && efectivo(r.codigo) === 'NO DETERMINABLE')
      .map((r) => {
        const e = porReq.get(r.codigo);
        return [r.codigo, r.descripcion, e ? json<string[]>(e.faltante, []).join('\n') : 'Sin evaluar', e ? json<string[]>(e.contradicciones, []).join('\n') : ''];
      }),
  );

  // 5. Referencias
  hoja(
    libro,
    'Referencias',
    [{ h: 'Requisito', w: 10 }, { h: 'Evidencia', w: 10 }, { h: 'Archivo', w: 36 }, { h: 'Página', w: 8 }, { h: 'Fragmento', w: 70 }, { h: 'Origen del texto', w: 14 }, { h: 'SHA-256 del documento', w: 66 }],
    evals.flatMap((e) =>
      json<{ evidence_id: string; document_id: string; page: number; excerpt: string }[]>(e.evidencia, []).map((x) => [
        e.requisito,
        x.evidence_id,
        nombreDe.get(x.document_id) ?? x.document_id,
        x.page,
        x.excerpt,
        evid.find((v2) => v2.codigo === x.evidence_id)?.origen_ocr ? 'OCR' : 'Texto',
        hashDe.get(x.document_id) ?? '',
      ]),
    ),
  );

  // 6. Correcciones manuales
  hoja(
    libro,
    'Correcciones manuales',
    [{ h: 'Fecha', w: 22 }, { h: 'Tipo', w: 20 }, { h: 'Elemento', w: 12 }, { h: 'Campo', w: 14 }, { h: 'Antes', w: 30 }, { h: 'Después', w: 30 }, { h: 'Motivo', w: 50 }, { h: 'Autor', w: 38 }],
    bitacoraDe(db, rev.id)
      .filter((b) => ['resultado_corregido', 'requisito_editado', 'requisito_anadido', 'requisito_eliminado', 'requisitos_aprobados'].includes(b.tipo))
      .map((b) => [b.en, b.tipo, b.entidad, b.campo, b.antes, b.despues, b.motivo, b.autor]),
  );

  // 7. Factores de evaluación
  hoja(
    libro,
    'Factores de evaluación',
    [{ h: 'ID', w: 9 }, { h: 'Factor', w: 60 }, { h: 'Estado', w: 18 }, { h: 'Razón', w: 60 }],
    reqs
      .filter((r) => r.categoria === 'factor_evaluacion')
      .map((r) => [r.codigo, r.descripcion, porReq.get(r.codigo) ? estadoEfectivo(porReq.get(r.codigo)!) : 'Sin evaluar', porReq.get(r.codigo)?.razon ?? '']),
    2,
  );

  void REGLAS;
  return Buffer.from(await libro.xlsx.writeBuffer());
}
