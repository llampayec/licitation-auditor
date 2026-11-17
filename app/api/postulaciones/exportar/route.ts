import ExcelJS from 'exceljs';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { datosExportacion } from '@/core/postulaciones/db/consultas';
import { criterios } from '@/core/postulaciones/db/repo';

export const dynamic = 'force-dynamic';

const MARINO = 'FF001F3D';
const fecha = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : '');
/** Las fechas se guardan en UTC y el informe las muestra en hora de Lima. */
const fechaHora = (iso: string | null | undefined) =>
  iso ? new Date(new Date(iso).getTime() - 5 * 3600_000).toISOString().slice(0, 16).replace('T', ' ') : '';

const PERIODO: Record<string, string> = { ANTES: 'Antes', DESPUES: 'Después', SIN_DECIDIR: 'Sin decidir' };
const ESTADO: Record<string, string> = {
  PENDIENTE: 'Pendiente',
  EN_CURSO: 'En curso',
  TERMINADO: 'Terminado',
  NO_APLICA: 'No aplica',
};
const ORIGEN: Record<string, string> = {
  SISTEMA: 'Automático',
  EQUIPO: 'Marcado por el equipo',
  CORRECCION: 'Cambiado',
  RECONSTRUIDO: 'Reconstruido',
};

function encabezar(hoja: ExcelJS.Worksheet, columnas: { header: string; key: string; width: number }[]) {
  hoja.columns = columnas;
  const fila = hoja.getRow(1);
  fila.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Arial', size: 10 };
  fila.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MARINO } };
  fila.alignment = { vertical: 'middle', wrapText: true };
  hoja.views = [{ state: 'frozen', ySplit: 1 }];
  hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columnas.length } };
}

/** Excel con el avance de las postulaciones para el informe de la consultoría (R8). */
export async function GET() {
  const sesion = await requerirSesion();
  if (!sesion) return new Response('No autorizado', { status: 401 });
  const base = db();
  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const corte =
    (base.prepare(`SELECT valor FROM configuracion WHERE clave = 'postulacion_fecha_corte'`).get() as { valor: string } | undefined)
      ?.valor ?? '2026-11-10';
  const d = datosExportacion(base, hoy, cfg.feriadosSet, corte);
  const nombres = new Map(d.catalogo.map((c) => [c.numero, c.nombre]));

  const libro = new ExcelJS.Workbook();
  libro.creator = 'Plataforma de licitaciones GBO';
  libro.created = new Date();

  const hOpo = libro.addWorksheet('Oportunidades');
  encabezar(hOpo, [
    { header: 'Nomenclatura', key: 'nom', width: 34 },
    { header: 'Entidad', key: 'ent', width: 40 },
    { header: 'Objeto', key: 'obj', width: 60 },
    { header: 'Tipo', key: 'tipo', width: 28 },
    { header: 'Valor referencial', key: 'val', width: 16 },
    { header: 'Criterio', key: 'cri', width: 30 },
    { header: 'Línea sugerida', key: 'lin', width: 14 },
    { header: 'Convocada', key: 'pub', width: 12 },
    { header: 'Detectada', key: 'det', width: 18 },
    { header: 'Decidida', key: 'dec', width: 18 },
    { header: 'Decisión', key: 'est', width: 14 },
    { header: 'Motivo del descarte', key: 'mot', width: 28 },
    { header: 'Decidió', key: 'por', width: 20 },
  ]);
  for (const o of d.oportunidades) {
    hOpo.addRow({
      nom: o.nomenclatura ?? o.ocid,
      ent: o.entidad,
      obj: o.objeto,
      tipo: o.tipo,
      val: o.valor_referencial,
      cri: o.criterio_nombre,
      lin: o.linea_sugerida,
      pub: fecha(o.publicada_en),
      det: fechaHora(o.detectada_en),
      dec: fechaHora(o.decidida_en),
      est: o.estado,
      mot: o.motivo_descarte,
      por: o.decidida_por_nombre,
    });
  }

  const hPos = libro.addWorksheet('Postulaciones');
  encabezar(hPos, [
    { header: 'Nomenclatura', key: 'nom', width: 34 },
    { header: 'Entidad', key: 'ent', width: 40 },
    { header: 'Línea', key: 'lin', width: 14 },
    { header: 'Cliente postor', key: 'cli', width: 18 },
    { header: 'Modalidad', key: 'mod', width: 10 },
    { header: 'Valor referencial', key: 'val', width: 16 },
    { header: 'Decidida el', key: 'dec', width: 18 },
    { header: 'Presentación', key: 'pre', width: 12 },
    { header: 'Días hábiles totales', key: 'tot', width: 18 },
    { header: 'Situación', key: 'sit', width: 16 },
    { header: 'Resultado', key: 'res', width: 26 },
    { header: 'Monto adjudicado', key: 'mon', width: 16 },
    { header: 'Nota del resultado', key: 'not', width: 30 },
    { header: 'Antes o después', key: 'per', width: 14 },
    { header: 'Reconstruida', key: 'rec', width: 12 },
  ]);
  for (const f of d.postulaciones) {
    hPos.addRow({
      nom: f.proceso.nomenclatura,
      ent: f.proceso.entidad,
      lin: f.proceso.linea,
      cli: f.postulacion.cliente_postor,
      mod: f.postulacion.modalidad,
      val: f.proceso.valor_referencial,
      dec: fechaHora(f.postulacion.decidida_en),
      pre: fecha(f.presentacion),
      tot: f.total,
      sit: f.postulacion.situacion,
      res: f.postulacion.resultado,
      mon: f.postulacion.monto_adjudicado,
      not: f.postulacion.resultado_nota,
      per: PERIODO[f.periodo],
      rec: f.postulacion.reconstruida ? 'Sí' : 'No',
    });
  }

  const hPasos = libro.addWorksheet('Pasos');
  encabezar(hPasos, [
    { header: 'Nomenclatura', key: 'nom', width: 34 },
    { header: 'N.º', key: 'num', width: 6 },
    { header: 'Paso', key: 'paso', width: 32 },
    { header: 'Estado', key: 'est', width: 12 },
    { header: 'Inicio', key: 'ini', width: 18 },
    { header: 'Fin', key: 'fin', width: 18 },
    { header: 'Días hábiles', key: 'dias', width: 12 },
    { header: 'Origen del inicio', key: 'oi', width: 20 },
    { header: 'Origen del fin', key: 'of', width: 20 },
    { header: 'Antes o después', key: 'per', width: 14 },
  ]);
  for (const f of d.postulaciones) {
    for (const p of f.pasos) {
      hPasos.addRow({
        nom: f.proceso.nomenclatura,
        num: p.numero,
        paso: nombres.get(p.numero),
        est: ESTADO[p.estado],
        ini: fechaHora(p.inicio),
        fin: fechaHora(p.fin),
        dias: p.dias,
        oi: p.origen_inicio ? ORIGEN[p.origen_inicio] : '',
        of: p.origen_fin ? ORIGEN[p.origen_fin] : '',
        per: PERIODO[f.periodo],
      });
    }
  }

  const hPuntos = libro.addWorksheet('Puntos de control');
  encabezar(hPuntos, [
    { header: 'Nomenclatura', key: 'nom', width: 34 },
    { header: 'Paso', key: 'paso', width: 32 },
    { header: 'Punto', key: 'pto', width: 10 },
    { header: 'Marcado', key: 'cuando', width: 18 },
    { header: 'Persona', key: 'quien', width: 22 },
  ]);
  for (const p of d.puntos) {
    hPuntos.addRow({
      nom: p.nomenclatura,
      paso: nombres.get(p.numero),
      pto: p.orden,
      cuando: fechaHora(p.marcado_en),
      quien: p.persona,
    });
  }

  const hNotas = libro.addWorksheet('Notas');
  hNotas.columns = [{ header: '', key: 'a', width: 120 }];
  const notas = [
    'Avance de las postulaciones de GBO, exportado de la plataforma de licitaciones.',
    `Exportado el ${hoy}. Fecha de corte entre «antes» y «después» de la consultoría: ${corte}.`,
    'Los días hábiles descuentan sábados, domingos y los feriados nacionales cargados en la plataforma.',
    'Pasos: los 12 procesos de la cadena de valor de la hoja de ruta GBO × Maximize.',
    'Origen de cada fecha: automático (lo movió el sistema), marcado por el equipo, cambiado o reconstruido.',
    'Las postulaciones reconstruidas tienen fechas aproximadas cargadas para la medición inicial.',
    '',
    'Criterios de búsqueda vigentes:',
    ...criterios(base).map(
      (c) =>
        `· ${c.nombre}${c.activo ? '' : ' (inactivo)'}: tipos ${c.tipos}; palabras ${c.incluir}${c.valor_min ? `; valor mínimo S/ ${c.valor_min}` : ''}`,
    ),
  ];
  for (const n of notas) hNotas.addRow({ a: n });
  for (const hoja of libro.worksheets) {
    hoja.eachRow((fila) => {
      if (fila.number === 1) return; // el encabezado ya tiene su formato
      fila.font = { name: 'Arial', size: 10 };
    });
  }

  const buffer = await libro.xlsx.writeBuffer();
  return new Response(buffer as ArrayBuffer, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="Postulaciones_GBO_${hoy}.xlsx"`,
    },
  });
}
