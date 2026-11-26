import type { DB } from '@/lib/db';
import { comprobacionesDe } from './comprobaciones';
import { oficialDe, type FuenteOficial } from './oficial';

/**
 * Cada certificado frente al registro oficial de su obra.
 *
 * Lo que el Tribunal corrobora es que el certificado corresponda a la realidad, y la realidad de
 * una obra pública está en Infobras: su nombre oficial, su tramo, su entidad, su contratista y su
 * plazo. Aquí se pone cada certificado al lado de ese registro y se dice qué se encontró.
 *
 * La lista está revisada página por página contra el expediente (FTE-0002). Lo que dice el
 * certificado se transcribe del papel; lo que dice el registro se toma de la propuesta de Infobras
 * guardada en `rep_oficial_candidatos`, sin copiarlo, para que siempre sea el dato del portal.
 *
 * Que el nombre se parezca no basta. La mayoría de las propuestas automáticas acertaban la
 * carretera y erraban el tramo o el contrato: Chongoyape – Llama en lugar de Cochabamba – Chota,
 * el kilómetro 146 en lugar del 94, la culminación de 2022 en lugar de la obra de 2015. Eso solo se
 * ve con los dos documentos uno al lado del otro.
 */

export type Resultado = 'CORRESPONDE' | 'OBSERVACION' | 'OTRA_OBRA';

export interface Periodo {
  /** Cuando el certificado declara más de un periodo, cómo los llama. */
  etapa?: string;
  desde: string;
  hasta: string;
}

interface Revisado {
  experiencia_id: string;
  fuente_id: string;
  pagina: number;
  certificado: {
    emite: string;
    cargo: string;
    obra: string;
    entidad?: string;
    monto?: string;
    periodos: Periodo[];
  };
  candidato_id: string;
  resultado: Resultado;
  nota: string;
}

const REVISADOS: Revisado[] = [
  {
    experiencia_id: 'EXP-0037', fuente_id: 'FTE-0002', pagina: 123,
    certificado: {
      emite: 'Consorcio Kutuctay', cargo: 'Especialista en Control de Calidad',
      obra: 'Supervisión de la Construcción del Puente Kutuctay y Accesos', entidad: 'Provias Descentralizado',
      periodos: [{ desde: '2023-05-05', hasta: '2024-03-28' }],
    },
    candidato_id: 'CAN-0006', resultado: 'CORRESPONDE',
    nota: 'Misma obra y misma entidad. Termina un día después del cierre oficial: es el borde del contrato, no un exceso.',
  },
  {
    experiencia_id: 'EXP-0065', fuente_id: 'FTE-0002', pagina: 163,
    certificado: {
      emite: 'Consorcio Supervisor Yauri', cargo: 'Especialista en Hidrología y Drenaje Vial',
      obra: 'Supervisión de Obra: Rehabilitación y Mejoramiento de la Carretera Dv. Negromayo – Occoruro – Pallpata – Dv. Yauri',
      periodos: [{ desde: '2015-09-10', hasta: '2016-06-15' }],
    },
    candidato_id: 'CAN-0049', resultado: 'CORRESPONDE',
    nota: 'Misma obra. Empieza el mismo día que la obra y termina dentro del plazo oficial.',
  },
  {
    experiencia_id: 'EXP-0034', fuente_id: 'FTE-0002', pagina: 114,
    certificado: {
      emite: 'Consorcio Supervisor Vial Cubantia', cargo: 'Jefe de Supervisión',
      obra: 'Mejoramiento y Rehabilitación de la Carretera Mazamari – Pangoa – Cubantia, L = 34.531 km',
      periodos: [{ desde: '2018-07-13', hasta: '2019-08-23' }],
    },
    candidato_id: 'CAN-0003', resultado: 'OBSERVACION',
    nota: 'Misma obra. El certificado continúa 18 días después del cierre oficial. En supervisión es habitual por la recepción y la liquidación; si las bases computan solo el plazo de ejecución, esos días no suman.',
  },
  {
    experiencia_id: 'EXP-0067', fuente_id: 'FTE-0002', pagina: 166,
    certificado: {
      emite: 'Consorcio Supervisor Patahuasi', cargo: 'Especialista en Hidrología y Drenaje Vial',
      obra: 'Servicio de supervisión de la obra Rehabilitación y Mejoramiento de la Carretera Patahuasi – Yauri – Sicuani, Tramo: Negromayo – Yauri – San Genaro',
      entidad: 'Ministerio de Transportes y Comunicaciones – Provías Nacional',
      periodos: [{ desde: '2017-12-12', hasta: '2019-11-06' }],
    },
    candidato_id: 'CAN-0015', resultado: 'OBSERVACION',
    nota: 'Misma obra y mismo tramo. El certificado empieza 10 días antes del inicio oficial. En supervisión es habitual por la entrega de terreno y la revisión del expediente; si las bases computan solo el plazo de ejecución, esos días no suman.',
  },
  {
    experiencia_id: 'EXP-0046', fuente_id: 'FTE-0002', pagina: 139,
    certificado: {
      emite: 'Consorcio Vial Sicuani II', cargo: 'Ingeniero Responsable en Seguridad en Obra y Salud Ocupacional',
      obra: 'Rehabilitación y Mejoramiento de la Carretera Pataz-Sicuaní, Tramo: Negromayo – Yauri – San Genaro',
      periodos: [{ desde: '2018-03-01', hasta: '2019-09-30' }],
    },
    candidato_id: 'CAN-0015', resultado: 'OBSERVACION',
    nota: 'Mismo tramo y periodo dentro del plazo. Dos diferencias de nombre: el certificado lo emite «Consorcio Vial Sicuani II» y el contratista registrado es «Consorcio Vial Sicuani»; y el papel escribe «Pataz» donde el registro dice «Patahuasi».',
  },
  {
    experiencia_id: 'EXP-0045', fuente_id: 'FTE-0002', pagina: 138,
    certificado: {
      emite: 'Consorcio Junín II (Neso Constructora – Extraco)', cargo: 'Ingeniero de Seguridad de Obra',
      obra: 'Mejoramiento de la Carretera Chupuro – Vista Alegre – Chicche – Chongos Alto – Huasicancha, Huancayo, Junín',
      entidad: 'Gobierno Regional de Junín', monto: "S/ 83'226,863.74",
      periodos: [{ desde: '2017-06-16', hasta: '2018-08-04' }],
    },
    candidato_id: 'CAN-0013', resultado: 'OBSERVACION',
    nota: 'La obra existe en el registro, pero como «ejecución de expediente de saldo» y sin plazo ni contratista. El certificado no menciona saldo, y su término es «hasta la fecha» de emisión. Falta la ficha completa para comparar el periodo.',
  },
  {
    experiencia_id: 'EXP-0051', fuente_id: 'FTE-0002', pagina: 146,
    certificado: {
      emite: 'Consorcio Supervisor Puerto Súngaro', cargo: 'Especialista en Relaciones Comunitarias',
      obra: 'Supervisión de la Obra Rehabilitación y Mejoramiento de la Carretera Puerto Bermúdez – San Alejandro, Tramo: Puerto Súngaro – Dv. San Alejandro',
      entidad: 'Provías Nacional – MTC',
      periodos: [
        { etapa: 'Revisión del estudio', desde: '2015-11-13', hasta: '2015-12-12' },
        { etapa: 'Supervisión', desde: '2016-03-16', hasta: '2018-02-18' },
      ],
    },
    candidato_id: 'CAN-0023', resultado: 'OTRA_OBRA',
    nota: 'El registro propuesto es el tramo vecino, Ciudad Constitución – Puerto Súngaro. Falta ubicar el de Puerto Súngaro – Dv. San Alejandro.',
  },
  {
    experiencia_id: 'EXP-0053', fuente_id: 'FTE-0002', pagina: 150,
    certificado: {
      emite: 'Consorcio Supervisor Puerto Súngaro', cargo: 'Especialista en Trazo, Topografía, Diseño Vial y Señalización',
      obra: 'Rehabilitación y Mejoramiento de la Carretera Puerto Bermúdez – San Alejandro, Tramo: Puerto Súngaro – Dv. San Alejandro',
      periodos: [{ desde: '2016-05-01', hasta: '2018-05-31' }],
    },
    candidato_id: 'CAN-0026', resultado: 'OTRA_OBRA',
    nota: 'El registro propuesto es el tramo vecino, Ciudad Constitución – Puerto Súngaro.',
  },
  {
    experiencia_id: 'EXP-0056', fuente_id: 'FTE-0002', pagina: 154,
    certificado: {
      emite: 'Consorcio Supervisor Puerto Súngaro', cargo: 'Ingeniero Supervisor e Ingeniero de Metrados, Costos y Valorizaciones',
      obra: 'Supervisión de la Obra Rehabilitación y Mejoramiento de la Carretera Puerto Bermúdez – San Alejandro, Tramo: Puerto Súngaro – Dv. San Alejandro',
      periodos: [{ desde: '2016-05-02', hasta: '2018-06-05' }],
    },
    candidato_id: 'CAN-0033', resultado: 'OTRA_OBRA',
    nota: 'El registro propuesto es el tramo vecino, Ciudad Constitución – Puerto Súngaro.',
  },
  {
    experiencia_id: 'EXP-0048', fuente_id: 'FTE-0002', pagina: 142,
    certificado: {
      emite: 'Consorcio Supervisor Chotano', cargo: 'Especialista en Suelos y Pavimentos',
      obra: 'Supervisión de la Obra Rehabilitación y Mejoramiento de la Carretera Chongoyape – Cochabamba – Cajamarca, Tramo Cochabamba – Chota',
      periodos: [{ desde: '2013-05-27', hasta: '2013-10-17' }],
    },
    candidato_id: 'CAN-0019', resultado: 'OTRA_OBRA',
    nota: 'El registro propuesto es el tramo Chongoyape – Llama; el certificado acredita Cochabamba – Chota.',
  },
  {
    experiencia_id: 'EXP-0062', fuente_id: 'FTE-0002', pagina: 160,
    certificado: {
      emite: 'Consorcio Supervisor Chotano', cargo: 'Especialista en Hidrología y Drenaje Vial',
      obra: 'Supervisión de la Obra Rehabilitación y Mejoramiento de la Carretera Chongoyape – Cochabamba – Cajamarca, Tramo Cochabamba – Chota',
      periodos: [{ desde: '2012-03-06', hasta: '2013-02-28' }],
    },
    candidato_id: 'CAN-0043', resultado: 'OTRA_OBRA',
    nota: 'El registro propuesto es el tramo Chongoyape – Llama; el certificado acredita Cochabamba – Chota.',
  },
  {
    experiencia_id: 'EXP-0054', fuente_id: 'FTE-0002', pagina: 151,
    certificado: {
      emite: 'Consorcio Supervisor Cochabamba', cargo: 'Especialista en Trazo, Topografía y Diseño Vial',
      obra: 'Rehabilitación y Mejoramiento de la Carretera Chongoyape – Cochabamba – Cajamarca, Tramo: Lima – Cochabamba, km 58+600 al km 119+060',
      periodos: [{ desde: '2012-01-23', hasta: '2013-03-01' }],
    },
    candidato_id: 'CAN-0029', resultado: 'OTRA_OBRA',
    nota: 'El registro propuesto es el tramo Chongoyape – Llama; el certificado acredita el siguiente, del km 58+600 al 119+060.',
  },
  {
    experiencia_id: 'EXP-0050', fuente_id: 'FTE-0002', pagina: 144,
    certificado: {
      emite: 'Consorcio Supervisor Colpa', cargo: 'Especialista de Suelos y Pavimentos',
      obra: 'Proyecto Integración Vial Tacna – La Paz, Tramo: Tacna – Collpa, Subtramo: km 94+000 – km 144+262 (Dv. Tripartito)',
      periodos: [{ desde: '2016-08-31', hasta: '2018-01-27' }],
    },
    candidato_id: 'CAN-0022', resultado: 'OTRA_OBRA',
    nota: 'El registro propuesto es el subtramo contiguo, del km 146+180 a la frontera.',
  },
  {
    experiencia_id: 'EXP-0063', fuente_id: 'FTE-0002', pagina: 161,
    certificado: {
      emite: 'Consorcio Supervisor Las Balsas', cargo: 'Especialista en Hidrología y Drenaje Vial',
      obra: 'Supervisión de la Obra Rehabilitación y Mejoramiento de la Carretera Cajamarca – Celendín – Balsas, Tramo II: km 26+000 – km 52+000 (saldo de obra)',
      periodos: [{ desde: '2013-03-20', hasta: '2014-01-31' }],
    },
    candidato_id: 'CAN-0045', resultado: 'OTRA_OBRA',
    nota: 'El registro propuesto es el tramo siguiente, del km 52+000 a Celendín.',
  },
  {
    experiencia_id: 'EXP-0044', fuente_id: 'FTE-0002', pagina: 137,
    certificado: {
      emite: 'Alpha Consult S.A.', cargo: 'Especialista en Seguridad y Salud Ocupacional',
      obra: 'Mejoramiento de la Carretera Rodríguez de Mendoza – Empalme Ruta PE-5N (La Calzada)',
      periodos: [{ desde: '2015-05-18', hasta: '2016-01-31' }],
    },
    candidato_id: 'CAN-0011', resultado: 'OTRA_OBRA',
    nota: 'El registro propuesto es el contrato de culminación de 2022 a 2025, no la obra de 2015.',
  },
  {
    experiencia_id: 'EXP-0055', fuente_id: 'FTE-0002', pagina: 152,
    certificado: {
      emite: 'Consorcio Supervisor Yupash', cargo: 'Especialista en Trazo, Topografía y Diseño Vial',
      obra: 'Rehabilitación y Mejoramiento de la Carretera Casma – Yaután – Huaraz, Tramo: Pariacoto – Yupash',
      periodos: [{ desde: '2010-06-01', hasta: '2011-07-31' }],
    },
    candidato_id: 'CAN-0031', resultado: 'OTRA_OBRA',
    nota: 'El registro propuesto es un servicio de conservación de 2019 en el mismo corredor, no la rehabilitación de 2010.',
  },
  {
    experiencia_id: 'EXP-0047', fuente_id: 'FTE-0002', pagina: 140,
    certificado: {
      emite: 'Consorcio Vial Loreto', cargo: 'Responsable de Seguridad y Salud Ocupacional',
      obra: 'Mejoramiento y Construcción de la Carretera Saramiriza – Borja, Datem del Marañón, Loreto',
      periodos: [{ desde: '2021-10-11', hasta: '2022-05-31' }],
    },
    candidato_id: 'CAN-0016', resultado: 'OTRA_OBRA',
    nota: 'El registro propuesto es Nuevo Siasme – Saramiriza, otra vía.',
  },
];

export interface RegistroOficial {
  codigo: string | null;
  cui: string | null;
  nombre: string;
  entidad: string | null;
  estado: string | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  contratista: string | null;
  ubicacion: string | null;
}

/** Cómo cae el periodo del certificado frente al plazo oficial. */
export type Plazo =
  | { tipo: 'DENTRO' }
  | { tipo: 'FUERA'; antes: number; despues: number }
  | { tipo: 'SIN_PLAZO' }
  | { tipo: 'NO_SE_COMPARA' };

export type Decision = 'CORRESPONDE' | 'OBSERVACION' | 'OTRA_OBRA';

/** Lo que una persona decidió sobre este certificado, con su nombre y el día. */
export interface Confirmado {
  decision: Decision;
  autor: string | null;
  fecha: string;
  nota: string | null;
}

export interface Contraste extends Revisado {
  profesional_id: string;
  profesional: string;
  oficial: RegistroOficial | null;
  plazo: Plazo;
  confirmado: Confirmado | null;
}

/**
 * La decisión guardada, leída de lo que quedó en la base.
 *
 * Las tres decisiones se guardan con dos piezas que ya existían: la marca de revisión del registro
 * oficial y el registro oficial pegado a la obra. Corresponde es marca conforme con registro;
 * observación es marca observada con registro; otra obra es marca observada sin registro, porque
 * esa obra sigue sin contrastar hasta que aparezca el suyo.
 */
export function decisionDe(db: DB, experienciaId: string): Confirmado | null {
  const marca = comprobacionesDe(db, experienciaId).find((c) => c.clave === 'REGISTRO_OFICIAL');
  if (!marca) return null;
  const conRegistro = oficialDe(db, experienciaId) !== null;
  const decision: Decision = !conRegistro ? 'OTRA_OBRA' : marca.estado === 'CONFORME' ? 'CORRESPONDE' : 'OBSERVACION';
  return { decision, autor: marca.autor, fecha: marca.fecha, nota: marca.nota };
}

/** La propuesta del registro por su identificador, sea de la obra que sea: dos certificados pueden acreditar la misma obra. */
export function candidatoPorId(db: DB, id: string): (RegistroOficial & { snip: string | null; fuente: FuenteOficial }) | null {
  return (
    (db
      .prepare(
        `SELECT codigo, cui, snip, nombre, entidad, estado, fecha_inicio, fecha_fin, contratista, ubicacion, fuente
           FROM rep_oficial_candidatos WHERE id = ?`,
      )
      .get(id) as (RegistroOficial & { snip: string | null; fuente: FuenteOficial }) | undefined) ?? null
  );
}

const dias = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Tolerancia de borde: un día de diferencia es cómo se escriben las fechas de un contrato. */
const BORDE = 1;

export function compararPlazo(periodos: Periodo[], o: RegistroOficial | null, resultado: Resultado): Plazo {
  if (resultado === 'OTRA_OBRA') return { tipo: 'NO_SE_COMPARA' };
  if (!o?.fecha_inicio || !o.fecha_fin) return { tipo: 'SIN_PLAZO' };
  const desde = periodos.map((p) => p.desde).sort()[0]!;
  const hasta = periodos.map((p) => p.hasta).sort().at(-1)!;
  const antes = Math.max(0, dias(desde, o.fecha_inicio));
  const despues = Math.max(0, dias(o.fecha_fin, hasta));
  return antes <= BORDE && despues <= BORDE ? { tipo: 'DENTRO' } : { tipo: 'FUERA', antes, despues };
}

export function contrasteDeCertificados(db: DB): Contraste[] {
  const cand = db.prepare(
    `SELECT codigo, cui, nombre, entidad, estado, fecha_inicio, fecha_fin, contratista, ubicacion
       FROM rep_oficial_candidatos WHERE id = ?`,
  );
  const prof = db.prepare(
    `SELECT p.id, p.nombres FROM rep_experiencias e JOIN rep_profesionales p ON p.id = e.profesional_id WHERE e.id = ?`,
  );
  return REVISADOS.map((r) => {
    const oficial = (cand.get(r.candidato_id) as RegistroOficial | undefined) ?? null;
    const p = prof.get(r.experiencia_id) as { id: string; nombres: string } | undefined;
    return {
      ...r,
      profesional_id: p?.id ?? '',
      profesional: p?.nombres ?? '',
      oficial,
      plazo: compararPlazo(r.certificado.periodos, oficial, r.resultado),
      confirmado: decisionDe(db, r.experiencia_id),
    };
  });
}
