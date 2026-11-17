import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';

/** Documentos ficticios para las pruebas: un concurso con experiencia repartida en varios contratos y periodos traslapados. */

/**
 * pdf-lib pone la fecha de creación de ahora, así que dos PDF con el mismo contenido salen distintos
 * si se generan en segundos distintos. Como los duplicados se detectan por sha256, hay que fijarla.
 */
const FECHA_FIJA = new Date('2026-01-01T00:00:00Z');

export async function pdfConPaginas(paginas: string[][]): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setCreationDate(FECHA_FIJA);
  pdf.setModificationDate(FECHA_FIJA);
  const fuente = await pdf.embedFont(StandardFonts.Helvetica);
  for (const lineas of paginas) {
    const p = pdf.addPage([595, 842]);
    let y = 790;
    for (const l of lineas) {
      p.drawText(l, { x: 50, y, size: 11, font: fuente });
      y -= 20;
    }
  }
  return Buffer.from(await pdf.save());
}

/** PDF de una sola página que es una imagen (sin capa de texto), como un escaneo. */
export async function pdfEscaneado(lineas: string[]): Promise<Buffer> {
  const dir = mkdtempSync(path.join(tmpdir(), 'qc-fx-'));
  const png = path.join(dir, 'p.png');
  const args = ['-size', '1654x2339', 'xc:white', '-fill', 'black', '-font', 'DejaVu-Sans', '-pointsize', '44'];
  lineas.forEach((l, i) => args.push('-annotate', `+120+${200 + i * 90}`, l));
  args.push(png);
  execFileSync('convert', args);
  const pdf = await PDFDocument.create();
  pdf.setCreationDate(FECHA_FIJA);
  pdf.setModificationDate(FECHA_FIJA);
  const img = await pdf.embedPng(readFileSync(png));
  const p = pdf.addPage([595, 842]);
  p.drawImage(img, { x: 0, y: 0, width: 595, height: 842 });
  return Buffer.from(await pdf.save());
}

export const BASES = [
  [
    'BASES INTEGRADAS - CONCURSO PUBLICO PARA CONSULTORIA DE OBRA',
    'Capitulo II - Requisitos de admision y calificacion',
    '1.1 El postor debe presentar la constancia del RNP vigente a la fecha de presentacion de propuestas.',
    '1.2 El postor debe presentar la declaracion jurada de datos del postor (Anexo N 1).',
  ],
  [
    '2.1 Experiencia del postor: debe acreditar una facturacion minima de S/ 1 000 000 por servicios similares, mediante contratos con su conformidad.',
    '2.2 Experiencia del personal clave: el jefe de supervision debe acreditar experiencia minima de 3 anos en supervision de obras.',
  ],
];

export const EXPEDIENTE_RNP = [['CONSTANCIA DE INSCRIPCION - REGISTRO NACIONAL DE PROVEEDORES (RNP)', 'Constancia del RNP vigente hasta 31/12/2026. Proveedor: CONSTRUCTORA EJEMPLO SAC, RUC 20123456789.']];
export const EXPEDIENTE_DJ = [['ANEXO N 1 - DECLARACION JURADA DE DATOS DEL POSTOR', 'Declaracion jurada de datos del postor: CONSTRUCTORA EJEMPLO SAC, RUC 20123456789, representante legal Juan Perez.']];
export const EXPEDIENTE_CONTRATOS = [
  ['CONTRATO N 001-2022 de supervision de obra', 'Monto contractual S/ 400 000.00 por servicios similares. Con conformidad de servicio emitida el 15/03/2023.'],
  ['CONTRATO N 014-2022 de supervision de obra', 'Monto contractual S/ 350 000.00 por servicios similares. Con conformidad de servicio emitida el 20/09/2023.'],
  ['CONTRATO N 031-2023 de supervision de obra', 'Monto contractual S/ 300 000.00 por servicios similares. Con conformidad de servicio emitida el 10/01/2024.'],
];
/** Periodos que se traslapan: del 01/01/2020 al 31/12/2021 y del 01/07/2021 al 30/06/2022 cubren 2,5 anos, no 3. */
export const EXPEDIENTE_CV = [
  [
    'CURRICULUM VITAE - JEFE DE SUPERVISION',
    'Experiencia en supervision de obras: jefe de supervision del 01/01/2020 al 31/12/2021 en obra vial.',
    'Experiencia en supervision de obras: jefe de supervision del 01/07/2021 al 30/06/2022 en obra de saneamiento.',
  ],
];
