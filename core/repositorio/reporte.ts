import type { DB } from '@/lib/db';
import { aniosDe } from './repo';
import { ACREDITAN, reparosDe, type Contraste, type Gravedad, type Reparo } from './verificacion';
import { loQueDiceElPapel, type LoQueDiceElPapel } from './papel';
import { candidatosDe, type Candidato } from './candidatos';
import { sello } from './lecturaIA';
import { oficialDe, type OficialGuardado } from './oficial';
import { comprobacionesDe, type Comprobacion } from './comprobaciones';

/**
 * El reporte de verificación de certificados de un profesional.
 *
 * GBO verifica a mano, y seguirá verificando a mano lo que ninguna regla puede concluir sola. El
 * requisito de este reporte es que quien verifica no tenga que buscar nada: cada obra con su
 * certificado, las páginas exactas del archivo, el periodo que dice el papel junto al periodo
 * registrado, y el nombre de la obra listo para pegarlo en Infobras o en Invierte.pe.
 *
 * Por eso agrupa por obra y no por regla. Un reparo suelto en una lista obliga a reconstruir de
 * qué obra hablaba; agrupado, la obra trae consigo todo lo que hace falta para resolverlo.
 *
 * Lo que la plataforma todavía no sabe aparece como pendiente y no como vacío: las consultas a las
 * fuentes oficiales, las paralizaciones y el rol en el consorcio se verifican a mano hasta que se
 * construyan, y el reporte tiene que decirlo en vez de dar a entender que ya se revisaron.
 */

export interface CertificadoReporte {
  id: string;
  tipo: string;
  titulo: string;
  fuente_id: string | null;
  pagina_desde: number | null;
  pagina_hasta: number | null;
  periodo_desde: string | null;
  periodo_hasta: string | null;
  periodo_origen: string | null;
  /** Lo mismo que leen las reglas, para que el reporte no cuente una cosa distinta. */
  papel: LoQueDiceElPapel;
}

export interface ObraReporte {
  id: string;
  objeto: string;
  contratante: string | null;
  cargo: string | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  certificados: CertificadoReporte[];
  reparos: Reparo[];
  /** Lo que dijo el registro oficial, cuando ya se consultó. */
  oficial: OficialGuardado | null;
  /** Lo que una persona ya revisó a mano sobre esta obra. */
  manuales: Comprobacion[];
  /** Lo que el registro oficial propuso y nadie ha confirmado todavía. */
  candidatos: Candidato[];
}

/**
 * Una comprobación de la plataforma, con su veredicto.
 *
 * Existe porque un reporte que solo lista fallas parece no haber hecho nada cuando todo pasa. Aquí
 * se dice qué se miró y cómo salió, también cuando salió bien; y se distingue lo que *no se pudo*
 * comprobar de lo que se comprobó y está conforme, que no es lo mismo y se confundía.
 */
export interface Comprobado {
  titulo: string;
  estado: 'CUMPLE' | 'FALLA' | 'NO_COMPROBABLE';
  detalle: string;
  /** Contra qué se comparó: los papeles entre sí, o el registro público. */
  contraste: Contraste;
}

export interface Reporte {
  profesional: {
    id: string;
    nombres: string;
    profesion: string | null;
    colegiatura: string | null;
    fecha_colegiatura: string | null;
    especialidad: string | null;
  };
  anios: number | null;
  obras: ObraReporte[];
  /** Certificados que todavía no se sabe qué obra acreditan. */
  sueltos: CertificadoReporte[];
  /** Los reparos que son del profesional y no de una obra en particular. */
  generales: Reparo[];
  resumen: Record<Gravedad, number>;
  /** Qué miró la plataforma y cómo salió cada cosa. */
  comprobado: Comprobado[];
  /** Con qué instrucción y con qué rendido de la página se hicieron las lecturas automáticas. */
  lector: string;
}

const CAMPOS_DOC =
  'id, tipo, titulo, fuente_id, pagina_desde, pagina_hasta, periodo_desde, periodo_hasta, periodo_origen, experiencia_id';

export function reporteDe(db: DB, profesionalId: string): Reporte | null {
  const p = db
    .prepare('SELECT id, nombres, profesion, colegiatura, fecha_colegiatura, especialidad FROM rep_profesionales WHERE id = ?')
    .get(profesionalId) as Reporte['profesional'] | undefined;
  if (!p) return null;

  const exp = db
    .prepare(
      `SELECT id, objeto, contratante, cargo, fecha_inicio, fecha_fin FROM rep_experiencias
       WHERE profesional_id = ? ORDER BY IFNULL(fecha_inicio, '9999') DESC`,
    )
    .all(profesionalId) as Omit<ObraReporte, 'certificados' | 'reparos'>[];

  const instruccion = sello();
  const docs = (
    db.prepare(`SELECT ${CAMPOS_DOC} FROM rep_documentos WHERE profesional_id = ?`).all(profesionalId) as (Omit<
      CertificadoReporte,
      'papel'
    > & { experiencia_id: string | null })[]
  ).map((d) => ({ ...d, papel: loQueDiceElPapel(db, d, instruccion, p.nombres) }));

  const reparos = reparosDe(db, profesionalId);

  const obras: ObraReporte[] = exp.map((e) => ({
    ...e,
    certificados: docs.filter((d) => d.experiencia_id === e.id),
    reparos: reparos.filter((r) => r.experiencia_id === e.id),
    oficial: oficialDe(db, e.id),
    manuales: comprobacionesDe(db, e.id),
    candidatos: candidatosDe(db, e.id),
  }));

  const resumen: Record<Gravedad, number> = { BLOQUEA: 0, RESTA: 0, FALTA_DATO: 0 };
  for (const r of reparos) resumen[r.gravedad]++;

  return {
    profesional: p,
    comprobado: queSeComprobo(p, obras, reparos),
    lector: instruccion,
    anios: aniosDe(db, profesionalId),
    obras,
    sueltos: docs.filter((d) => !d.experiencia_id && ACREDITAN.test(d.tipo)),
    generales: reparos.filter((r) => !r.experiencia_id),
    resumen,
  };
}

/** El trabajo hecho, dicho como seis líneas que se leen de un vistazo. */
function queSeComprobo(p: Reporte['profesional'], obras: ObraReporte[], reparos: Reparo[]): Comprobado[] {
  const n = obras.length;
  const cuenta = (c: string) => reparos.filter((r) => r.clave === c).length;
  const conCertificado = obras.filter((o) => o.certificados.length > 0).length;
  const completas = obras.filter((o) => o.fecha_inicio && o.fecha_fin).length;
  const contrastables = obras.filter((o) => o.certificados.some((c) => c.papel.desde || c.papel.hasta)).length;
  const sinConfirmar = obras.filter((o) => o.certificados.some((c) => c.papel.periodoDe === 'AUTOMATICA')).length;
  const consultadas = obras.filter((o) => o.oficial).length;
  const conNombre = obras.filter((o) => o.certificados.some((c) => c.papel.persona)).length;
  const conCargo = obras.filter((o) => o.certificados.some((c) => c.papel.cargo)).length;

  return [
    {
      titulo: 'Colegiatura',
      contraste: 'INTERNO',
      estado: p.fecha_colegiatura ? 'CUMPLE' : 'FALLA',
      detalle: p.fecha_colegiatura
        ? `Colegiado desde el ${p.fecha_colegiatura}: la experiencia posterior se puede computar`
        : 'Sin fecha registrada: la norma no deja computar experiencia sin ella',
    },
    {
      titulo: 'Respaldo documental',
      contraste: 'INTERNO',
      estado: conCertificado === n && n > 0 ? 'CUMPLE' : 'FALLA',
      detalle:
        n === 0
          ? 'Sin obras registradas'
          : `${conCertificado} de ${n} ${n === 1 ? 'obra tiene' : 'obras tienen'} certificado o constancia que las acredite`,
    },
    {
      titulo: 'Traslapes de fechas',
      contraste: 'INTERNO',
      estado: cuenta('TRASLAPE') === 0 ? 'CUMPLE' : 'FALLA',
      detalle:
        cuenta('TRASLAPE') === 0
          ? `Ninguna de las ${n} se cruza con otra`
          : `${cuenta('TRASLAPE')} cruce${cuenta('TRASLAPE') === 1 ? '' : 's'} que hay que justificar`,
    },
    {
      titulo: 'Periodos completos',
      contraste: 'INTERNO',
      estado: completas === n && n > 0 ? 'CUMPLE' : 'FALLA',
      detalle: `${completas} de ${n} con fecha de inicio y de término; las demás no suman años`,
    },
    {
      titulo: 'Fechas del papel contra lo registrado',
      contraste: 'INTERNO',
      estado: contrastables === 0 ? 'NO_COMPROBABLE' : cuenta('FECHAS_NO_COINCIDEN') === 0 ? 'CUMPLE' : 'FALLA',
      detalle:
        contrastables === 0
          ? `Falta anotar el periodo que dice el certificado: 0 de ${n} se pueden contrastar`
          : cuenta('FECHAS_NO_COINCIDEN') === 0
            ? `${contrastables} de ${n} contrastadas y coinciden${sinConfirmar ? `; ${sinConfirmar} leídas por la plataforma, falta confirmarlas contra el papel` : ''}`
            : `${cuenta('FECHAS_NO_COINCIDEN')} no coinciden con lo registrado${sinConfirmar ? `; ${sinConfirmar} leídas por la plataforma, falta confirmarlas` : ''}`,
    },
    {
      titulo: 'Nombre del papel',
      contraste: 'INTERNO',
      estado: conNombre === 0 ? 'NO_COMPROBABLE' : cuenta('PERSONA_NO_COINCIDE') === 0 ? 'CUMPLE' : 'FALLA',
      detalle:
        conNombre === 0
          ? `Sin leer a quién nombra el certificado: 0 de ${n}`
          : cuenta('PERSONA_NO_COINCIDE') === 0
            ? `${conNombre} de ${n} nombran a ${p.nombres}`
            : `${cuenta('PERSONA_NO_COINCIDE')} nombran a otra persona: hay que abrir la página`,
    },
    {
      titulo: 'Cargo del papel contra el declarado',
      contraste: 'INTERNO',
      estado: conCargo === 0 ? 'NO_COMPROBABLE' : cuenta('CARGO_NO_COINCIDE') === 0 ? 'CUMPLE' : 'FALLA',
      detalle:
        conCargo === 0
          ? `Sin leer el cargo que dice el certificado: 0 de ${n}`
          : cuenta('CARGO_NO_COINCIDE') === 0
            ? `${conCargo} de ${n} coinciden con el cargo con que se presenta`
            : `${cuenta('CARGO_NO_COINCIDE')} declaran un cargo que el papel no dice`,
    },
    {
      titulo: 'Plazo oficial de la obra',
      contraste: 'EXTERNO',
      estado: consultadas === 0 ? 'NO_COMPROBABLE' : cuenta('FUERA_DEL_PLAZO_DE_OBRA') === 0 ? 'CUMPLE' : 'FALLA',
      detalle:
        consultadas === 0
          ? `Sin consultar el registro oficial: 0 de ${n}`
          : cuenta('FUERA_DEL_PLAZO_DE_OBRA') === 0
            ? `${consultadas} de ${n} consultadas y calzan con el registro`
            : `${cuenta('FUERA_DEL_PLAZO_DE_OBRA')} fuera del plazo que dice el registro`,
    },
  ];
}
