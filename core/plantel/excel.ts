import ExcelJS from 'exceljs';
import type { DB } from '@/lib/db';
import { hoja } from '@/core/qc/excel';
import { listarDocumentos } from '@/core/repositorio/repo';
import { NOMBRE_ESTADO, filas, type Plantel } from './repo';

/**
 * El plantel, para sacarlo de la plataforma.
 *
 * Una lista de gente que no se puede copiar no sirve: esto baja el equipo con sus datos de contacto,
 * listo para llenar los anexos, y la lista de papeles que hay que juntar con su ubicación en el
 * repositorio, para no buscar dos veces el mismo certificado.
 */
export async function generarExcelPlantel(db: DB, plantelId: string): Promise<{ archivo: Buffer; nombre: string }> {
  const p = db.prepare('SELECT * FROM planteles WHERE id = ?').get(plantelId) as Plantel | undefined;
  if (!p) throw new Error('El plantel no existe');
  const fs = filas(db, plantelId);
  const proceso = p.proceso_id
    ? (db.prepare('SELECT nomenclatura, objeto, entidad FROM procesos WHERE id = ?').get(p.proceso_id) as { nomenclatura: string | null; objeto: string | null; entidad: string | null } | undefined)
    : undefined;

  const libro = new ExcelJS.Workbook();
  libro.creator = 'Plantel · plataforma de licitaciones de GBO';
  libro.created = new Date();

  hoja(
    libro,
    'Equipo',
    [
      { h: 'Cargo', w: 34 },
      { h: 'Perfil que piden las bases', w: 48 },
      { h: 'Años exigidos', w: 13 },
      { h: 'Nombre', w: 30 },
      { h: 'Profesión', w: 26 },
      { h: 'Colegiatura', w: 16 },
      { h: 'DNI', w: 12 },
      { h: 'Correo', w: 30 },
      { h: 'Teléfono', w: 16 },
      { h: 'Años acreditados', w: 15 },
      { h: 'Estado', w: 14 },
      { h: 'Qué falta', w: 46 },
    ],
    fs.map((f) => [
      f.cargo,
      f.perfil,
      f.anios_min,
      f.persona?.nombres ?? 'POR CUBRIR',
      f.persona?.profesion ?? null,
      f.persona?.colegiatura ?? null,
      f.persona?.dni ?? null,
      f.persona?.correo ?? null,
      f.persona?.telefono ?? null,
      f.persona ? f.persona.anios : null,
      NOMBRE_ESTADO[f.estado],
      f.persona ? f.reparos.join(' · ') || null : 'Nadie asignado',
    ]),
  );

  // Los papeles de cada persona del equipo, con dónde está cada uno.
  const papeles: (string | number | null)[][] = [];
  for (const f of fs) {
    if (!f.persona) continue;
    const docs = listarDocumentos(db, { profesional: f.persona.id });
    if (docs.length === 0) {
      papeles.push([f.persona.nombres, f.cargo, 'Sin documentos registrados', null, null, null, null]);
      continue;
    }
    for (const d of docs) {
      papeles.push([
        f.persona.nombres,
        f.cargo,
        d.tipo,
        d.titulo,
        d.fuente,
        d.pagina_desde && d.pagina_hasta ? `${d.pagina_desde}–${d.pagina_hasta}` : (d.pagina_desde ?? null),
        d.vigencia_hasta,
      ]);
    }
  }
  hoja(
    libro,
    'Papeles a juntar',
    [
      { h: 'Persona', w: 30 },
      { h: 'Cargo', w: 34 },
      { h: 'Tipo', w: 24 },
      { h: 'Documento', w: 44 },
      { h: 'En qué archivo está', w: 34 },
      { h: 'Páginas', w: 12 },
      { h: 'Vigente hasta', w: 14 },
    ],
    papeles,
  );

  hoja(
    libro,
    'Datos',
    [
      { h: 'Dato', w: 28 },
      { h: 'Valor', w: 70 },
    ],
    [
      ['Plantel', p.nombre],
      ['Concurso', proceso?.nomenclatura ?? 'Sin concurso asociado'],
      ['Entidad', proceso?.entidad ?? null],
      ['Objeto', proceso?.objeto ?? null],
      ['Puestos', fs.length],
      ['Por cubrir', fs.filter((f) => !f.persona).length],
      ['Generado', new Date().toISOString().slice(0, 16).replace('T', ' ')],
    ],
  );

  const archivo = Buffer.from(await libro.xlsx.writeBuffer());
  const base = (proceso?.nomenclatura ?? p.nombre).replace(/[^\w\-]+/g, '_').slice(0, 60);
  return { archivo, nombre: `plantel_${base}.xlsx` };
}
