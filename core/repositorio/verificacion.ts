import type { DB } from '@/lib/db';
import { loQueDiceElPapel } from './papel';
import { sello } from './lecturaIA';
import { parecido } from './analisis';

/**
 * Los reparos que la Ley 32069 puede ponerle a la experiencia de un profesional.
 *
 * GBO anunció esto como su cuello de botella: buscar los certificados y asegurarse de que valen.
 * El marco vigente —Ley 32069 y su reglamento— endureció tres cosas que antes se pasaban por alto:
 * la experiencia solo cuenta desde la colegiatura, solo cuenta la participación efectiva, y un
 * traslape sin justificar no se suma dos veces y además expone a un procedimiento sancionador por
 * información inexacta.
 *
 * Lo que este módulo hace es poner esas reglas sobre los datos del repositorio y decir qué falta,
 * qué acredita menos años y qué trae riesgo de descalificación. Lo que no hace es decidir: un traslape puede
 * estar perfectamente justificado y solo las personas saben si lo está.
 */

export type ClaveReparo =
  | 'SIN_COLEGIATURA'
  | 'ANTES_DE_COLEGIATURA'
  | 'TRASLAPE'
  | 'SIN_FIN'
  | 'SIN_INICIO'
  | 'CERTIFICADO_SIN_LEER'
  | 'SIN_PERIODO'
  | 'PERIODO_SIN_TRASLADAR'
  | 'SIN_RESPALDO'
  | 'CERTIFICADO_SIN_OBRA'
  | 'FECHAS_NO_COINCIDEN'
  | 'PERSONA_NO_COINCIDE'
  | 'CARGO_NO_COINCIDE'
  | 'FUERA_DEL_PLAZO_DE_OBRA'
  | 'OBRA_PARALIZADA';

/**
 * Qué tan grave es.
 *
 * BLOQUEA es lo que un comité puede usar para descalificar; RESTA solo recorta los años que se
 * pueden acreditar; FALTA_DATO es la plataforma admitiendo que no puede comprobar la regla.
 */
export type Gravedad = 'BLOQUEA' | 'RESTA' | 'FALTA_DATO';

/**
 * Contra qué se comparó.
 *
 * El Acuerdo de Sala Plena 004-2026 se apoya entero en esta distinción: lo que el Tribunal
 * corrobora no es que los papeles de GBO concuerden entre sí, sino que su contenido corresponda a
 * la realidad. Un reparo interno dice que la oferta se contradice; uno externo dice que el
 * registro público contradice a la oferta, y solo el segundo acredita inexactitud.
 */
export type Contraste = 'INTERNO' | 'EXTERNO';

export interface Reparo {
  clave: ClaveReparo;
  gravedad: Gravedad;
  contraste: Contraste;
  /** Qué pasa, en una frase. */
  que: string;
  /** La obra o el documento al que apunta, cuando apunta a uno. */
  sobre: string | null;
  /** La obra a la que pertenece, para agrupar los reparos en el reporte de verificación. */
  experiencia_id?: string;
  /** El certificado al que pertenece, cuando el reparo es de un papel y no de una obra. */
  documento_id?: string;
}

interface Experiencia {
  id: string;
  objeto: string | null;
  cargo: string | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  /** Lo que dice el registro oficial de la obra, cuando ya se consultó. */
  oficial_fecha_inicio: string | null;
  oficial_fecha_fin: string | null;
  oficial_estado: string | null;
}

interface Documento {
  id: string;
  tipo: string;
  titulo: string;
  experiencia_id: string | null;
  fuente_id: string | null;
  pagina_desde: number | null;
  pagina_hasta: number | null;
  periodo_desde: string | null;
  periodo_hasta: string | null;
  periodo_origen: string | null;
}

/** Lo que en la práctica acredita experiencia: un certificado de trabajo o una constancia. */
export const ACREDITAN = /certificado de (trabajo|servicios)|constancia/i;

/**
 * Hasta cuántos días de cruce se leen como el borde entre dos contratos y no como dedicación doble.
 *
 * Tres es un umbral elegido, no medido, y por eso está acá con nombre en vez de escondido en la
 * regla: el cruce real que vimos en los datos de GBO se cuenta en semanas —cuarenta días, veintiséis
 * días— y el falso se cuenta en uno.
 */
const DIAS_DE_BORDE = 3;

const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

const corto = (t: string | null, n = 60) => (t ? (t.length > n ? `${t.slice(0, n)}…` : t) : '');

export function reparosDe(db: DB, profesionalId: string): Reparo[] {
  const p = db.prepare('SELECT nombres, fecha_colegiatura FROM rep_profesionales WHERE id = ?').get(profesionalId) as
    | { nombres: string; fecha_colegiatura: string | null }
    | undefined;
  if (!p) return [];

  const exp = db
    .prepare(
      `SELECT id, objeto, cargo, fecha_inicio, fecha_fin, oficial_fecha_inicio, oficial_fecha_fin, oficial_estado
       FROM rep_experiencias WHERE profesional_id = ? ORDER BY fecha_inicio`,
    )
    .all(profesionalId) as Experiencia[];
  const docs = db
    .prepare(
      `SELECT id, tipo, titulo, experiencia_id, fuente_id, pagina_desde, pagina_hasta,
              periodo_desde, periodo_hasta, periodo_origen
         FROM rep_documentos WHERE profesional_id = ?`,
    )
    .all(profesionalId) as Documento[];

  const r: Reparo[] = [];
  const instruccion = sello();

  /** Certificados del profesional que todavía no se sabe qué obra acreditan. */
  const sueltos = docs.filter((d) => ACREDITAN.test(d.tipo) && !d.experiencia_id);


  // 1. Sin colegiatura no hay nada que computar: es la regla más citada del nuevo marco.
  if (!p.fecha_colegiatura && exp.length > 0) {
    r.push({
      clave: 'SIN_COLEGIATURA',
      gravedad: 'FALTA_DATO', contraste: 'INTERNO',
      que: `Sin fecha de colegiatura: sus ${exp.length} ${exp.length === 1 ? 'experiencia' : 'experiencias'} no se pueden computar según la norma`,
      sobre: null,
    });
  }

  for (const e of exp) {
    // 2. Lo trabajado antes de colegiarse no cuenta, salvo que las bases digan lo contrario.
    if (p.fecha_colegiatura && e.fecha_inicio && e.fecha_inicio < p.fecha_colegiatura) {
      r.push({
        clave: 'ANTES_DE_COLEGIATURA',
        gravedad: 'RESTA', contraste: 'INTERNO',
        que: `Empieza el ${e.fecha_inicio}, antes de la colegiatura del ${p.fecha_colegiatura}`,
        sobre: corto(e.objeto),
        experiencia_id: e.id,
      });
    }

    // Los papeles de esta experiencia y lo que cada uno dice, leído una sola vez: las reglas de
    // periodo necesitan saber qué dice el certificado antes de juzgar lo que la oferta calla.
    const suyos = docs.filter((d) => d.experiencia_id === e.id && ACREDITAN.test(d.tipo));
    const papeles = suyos.map((d) => ({ d, papel: loQueDiceElPapel(db, d, instruccion, p.nombres) }));
    const conPeriodo = papeles.find(({ papel }) => papel.desde || papel.hasta);

    // 3. Sin fechas no hay periodo que sumar, y callarlas no es lo mismo que no tener problema.
    //
    // Una fila sin ninguna fecha se escapaba de todas las reglas de periodo: no se podía comparar
    // con la colegiatura, no traslapaba con nada y no contradecía al papel, porque todas esas
    // comparaciones exigen una fecha para empezar. Quedaba en verde por no tener nada que
    // contradecir, que es la peor manera de pasar un control. Cuando el certificado sí trae el
    // periodo, lo que falta es trasladarlo, y eso lo dice la regla 5 con las fechas en la mano.
    if (!e.fecha_inicio && !e.fecha_fin) {
      if (!conPeriodo) {
        r.push({
          clave: 'SIN_PERIODO',
          gravedad: 'FALTA_DATO', contraste: 'INTERNO',
          que: 'La oferta no declara fecha de inicio ni de término, y el certificado tampoco: no hay periodo que computar',
          sobre: corto(e.objeto),
          experiencia_id: e.id,
        });
      }
    } else if (e.fecha_inicio && !e.fecha_fin) {
      // Sin término, la obra queda abierta: tampoco se puede descartar que se cruce con las que
      // empezaron después, y la regla de traslape no tiene con qué medirlo. Se dice aquí, con la
      // cuenta, en vez de callarlo allá.
      const despues = exp.filter((o) => o.id !== e.id && o.fecha_inicio && o.fecha_inicio > e.fecha_inicio!).length;
      r.push({
        clave: 'SIN_FIN',
        gravedad: 'FALTA_DATO', contraste: 'INTERNO',
        que: despues > 0
          ? `Sin fecha de término: no se puede calcular el tiempo ni descartar que se cruce con ${despues === 1 ? 'la obra que empezó después' : `las ${despues} obras que empezaron después`}`
          : 'Sin fecha de término: no se puede calcular el tiempo',
        sobre: corto(e.objeto),
        experiencia_id: e.id,
      });
    } else if (!e.fecha_inicio && e.fecha_fin) {
      // El caso simétrico, que antes no tenía regla: con solo el término no hay periodo que sumar,
      // ni colegiatura contra la cual medir el inicio, ni traslape que calcular.
      r.push({
        clave: 'SIN_INICIO',
        gravedad: 'FALTA_DATO', contraste: 'INTERNO',
        que: `Sin fecha de inicio (termina el ${e.fecha_fin}): no se puede calcular el tiempo, ni compararla con la colegiatura ni con otras obras`,
        sobre: corto(e.objeto),
        experiencia_id: e.id,
      });
    }

    // 4. Una experiencia sin papel que la respalde no se puede presentar.
    //
    // Salvo que el papel esté ahí y no se haya sabido cuál va con cuál. El emparejamiento se niega
    // a elegir cuando dos certificados del mismo empleador puntúan igual —cuatro certificados de
    // la misma constructora para cuatro obras distintas— y eso es correcto: adivinar mal es peor.
    // Pero entonces lo que falta es la asignación, no el sustento, y decir «sin certificado que la
    // acredite» cuando el certificado está en la misma carpeta afirma algo que no corresponde a la
    // realidad. Mientras haya papeles sin asignar, esto manda a asignarlos, no detiene la oferta.
    if (suyos.length === 0) {
      const porAsignar = sueltos.length > 0;
      r.push({
        clave: 'SIN_RESPALDO',
        gravedad: porAsignar ? 'FALTA_DATO' : 'BLOQUEA',
        contraste: 'INTERNO',
        que: porAsignar
          ? `Sin certificado asignado, y hay ${sueltos.length} sin obra en su carpeta: falta decir cuál la acredita`
          : 'Sin certificado ni constancia que la acredite',
        sobre: corto(e.objeto),
        experiencia_id: e.id,
      });
    }

    // 5. Lo que dice el papel contra lo que declara la oferta.
    //
    // Son los mismos cuatro campos de los dos lados, así que es una sola comparación repetida y no
    // cuatro reglas. Ninguna de estas bloquea mientras la lectura sea automática: el lector acierta
    // mucho pero no siempre, y una lectura sin confirmar manda a mirar el papel, no a detener el
    // expediente. Lo que una persona confirmó sí pesa.
    for (const { d, papel } of papeles) {
      // 5.0 Un certificado sin leer no produce ningún otro reparo, y por eso parecía sano.
      //
      // Si el documento tiene páginas y ninguna lectura vigente encontró en ellas un certificado,
      // nada de lo que dice se comparó con la oferta: ni la persona, ni el cargo, ni el periodo.
      // Cuenta también la lectura hecha con una instrucción anterior, que las reglas no ven.
      if (papel.sinLeer.length > 0 && papel.pagina === null) {
        const pags = papel.sinLeer.length === 1 ? `la página ${papel.sinLeer[0]}` : `las páginas ${papel.sinLeer[0]} a ${papel.sinLeer[papel.sinLeer.length - 1]}`;
        r.push({
          clave: 'CERTIFICADO_SIN_LEER',
          gravedad: 'FALTA_DATO', contraste: 'INTERNO',
          que: `Nadie ha leído ${pags} de este certificado: no se ha comparado lo que dice con la oferta`,
          sobre: corto(d.titulo),
          experiencia_id: e.id,
          documento_id: d.id,
        });
      }

      // Solo una lectura de máquina deja la duda: lo que se registró a mano al armar el
      // repositorio no lo leyó nadie automáticamente, y vale como dato de la casa.
      const sinConfirmar = papel.periodoDe === 'AUTOMATICA';

      if (papel.desde || papel.hasta) {
        const desdeMal = papel.desde && e.fecha_inicio && papel.desde !== e.fecha_inicio;
        const hastaMal = papel.hasta && e.fecha_fin && papel.hasta !== e.fecha_fin;

        // Que la oferta no declare nada no es que coincida. La comparación de arriba exige las dos
        // fechas, así que una experiencia en blanco frente a un certificado con periodo pasaba
        // callada. Aquí el papel ya trae las fechas: lo que falta es trasladarlas.
        if (!e.fecha_inicio && !e.fecha_fin) {
          r.push({
            clave: 'PERIODO_SIN_TRASLADAR',
            gravedad: 'FALTA_DATO',
            contraste: 'INTERNO',
            que: `El certificado dice ${papel.desde ?? '—'} a ${papel.hasta ?? '—'} y la experiencia no declara periodo: falta trasladarlo`,
            sobre: corto(d.titulo),
            experiencia_id: e.id,
            documento_id: d.id,
          });
        } else if (desdeMal || hastaMal) {
          r.push({
            clave: 'FECHAS_NO_COINCIDEN',
            gravedad: sinConfirmar ? 'FALTA_DATO' : 'BLOQUEA',
            contraste: 'INTERNO',
            que: `El certificado dice ${papel.desde ?? '—'} a ${papel.hasta ?? '—'} y la experiencia registrada dice ${e.fecha_inicio ?? '—'} a ${e.fecha_fin ?? '—'}${sinConfirmar ? ', según la lectura automática: hay que mirar el papel' : ''}`,
            sobre: corto(d.titulo),
            experiencia_id: e.id,
            documento_id: d.id,
          });
        }
      }

      // El papel nombra a alguien, y tiene que ser quien lo presenta. Un certificado que acredita a
      // otra persona es la forma más limpia de información inexacta que existe.
      if (papel.persona && parecido(papel.persona, p.nombres) < 0.5) {
        r.push({
          clave: 'PERSONA_NO_COINCIDE',
          gravedad: 'FALTA_DATO',
          contraste: 'INTERNO',
          que: `El certificado nombra a «${papel.persona}»${papel.sinLeer.length > 0 ? `, y quedan ${papel.sinLeer.length} páginas del documento sin leer` : ''}`,
          sobre: corto(d.titulo),
          experiencia_id: e.id,
          documento_id: d.id,
        });
      }

      // El cargo se escribe de mil maneras —«Especialista en calidad» y «Ingeniero especialista en
      // control de calidad, suelos, concreto y pavimentos» son el mismo puesto—, de modo que se
      // exige alguna palabra significativa en común y no igualdad.
      if (papel.cargo && e.cargo && parecido(papel.cargo, e.cargo) === 0) {
        r.push({
          clave: 'CARGO_NO_COINCIDE',
          gravedad: 'FALTA_DATO',
          contraste: 'INTERNO',
          que: `El certificado dice «${corto(papel.cargo, 44)}» y la oferta lo presenta como «${corto(e.cargo, 44)}»`,
          sobre: corto(d.titulo),
          experiencia_id: e.id,
          documento_id: d.id,
        });
      }
    }

    // 5.bis El registro oficial de la obra dice otra cosa que el repositorio.
    //
    // Nadie supervisó una obra antes de que empezara. Sin traslape ninguno entre lo registrado y
    // el plazo oficial, lo que hay es una contradicción con el registro público, que es donde
    // mira el comité.
    if (e.oficial_fecha_inicio && e.oficial_fecha_fin && e.fecha_inicio && e.fecha_fin) {
      const traslapa = e.fecha_inicio <= e.oficial_fecha_fin && e.oficial_fecha_inicio <= e.fecha_fin;
      if (!traslapa) {
        r.push({
          clave: 'FUERA_DEL_PLAZO_DE_OBRA',
          gravedad: 'BLOQUEA', contraste: 'EXTERNO',
          que: `La experiencia va del ${e.fecha_inicio} al ${e.fecha_fin} y el registro oficial dice que la obra fue del ${e.oficial_fecha_inicio} al ${e.oficial_fecha_fin}: no se tocan`,
          sobre: corto(e.objeto),
          experiencia_id: e.id,
        });
      } else if (e.fecha_inicio < e.oficial_fecha_inicio || e.fecha_fin > e.oficial_fecha_fin) {
        r.push({
          clave: 'FUERA_DEL_PLAZO_DE_OBRA',
          gravedad: 'RESTA', contraste: 'EXTERNO',
          que: `Parte del periodo queda fuera del plazo oficial de la obra (${e.oficial_fecha_inicio} al ${e.oficial_fecha_fin}): ese tiempo puede no acreditarse`,
          sobre: corto(e.objeto),
          experiencia_id: e.id,
        });
      }
    }

    // 5.ter Una obra paralizada no suma el tiempo parado, y el registro no dice cuánto fue.
    if (/paraliz/i.test(e.oficial_estado ?? '')) {
      r.push({
        clave: 'OBRA_PARALIZADA',
        gravedad: 'FALTA_DATO', contraste: 'EXTERNO',
        que: `El registro oficial da la obra como «${e.oficial_estado}»: hay que descontar el tiempo parado, que no suma experiencia`,
        sobre: corto(e.objeto),
        experiencia_id: e.id,
      });
    }
  }

  // 6. Dos obras a la vez: no se suman dos veces y hay que poder justificar la dedicación.
  for (let i = 0; i < exp.length; i++) {
    for (let j = i + 1; j < exp.length; j++) {
      const a = exp[i]!;
      const b = exp[j]!;
      if (!a.fecha_inicio || !a.fecha_fin || !b.fecha_inicio || !b.fecha_fin) continue;
      if (a.fecha_inicio < b.fecha_fin && b.fecha_inicio < a.fecha_fin) {
        const desde = a.fecha_inicio > b.fecha_inicio ? a.fecha_inicio : b.fecha_inicio;
        const hasta = a.fecha_fin < b.fecha_fin ? a.fecha_fin : b.fecha_fin;
        const dias = diasEntre(desde, hasta);
        // Un contrato que termina el 31 y otro que empieza el 30 no es trabajar en dos sitios a la
        // vez: es cómo se escriben las fechas de dos contratos seguidos. Llamar a eso algo que
        // trae riesgo de descalificación le quita credibilidad a los traslapes que sí lo son, que se
        // cuentan en semanas. Se avisa igual, porque puede ser real; lo que no hace es detener.
        const borde = dias < DIAS_DE_BORDE;
        r.push({
          clave: 'TRASLAPE',
          gravedad: borde ? 'FALTA_DATO' : 'BLOQUEA',
          contraste: 'INTERNO',
          que: borde
            ? `Las dos obras se pisan ${dias === 1 ? 'un día' : `${dias} días`} (${desde} al ${hasta}): parece el borde entre dos contratos seguidos, conviene mirarlo`
            : `Figura en dos obras a la vez del ${desde} al ${hasta}: hay que justificar la dedicación`,
          sobre: `${corto(a.objeto, 34)} · ${corto(b.objeto, 34)}`,
          experiencia_id: a.id,
        });
      }
    }
  }

  // 7. Un certificado que no se sabe qué obra acredita no sirve para comparar fechas.
  if (sueltos.length > 0) {
    r.push({
      clave: 'CERTIFICADO_SIN_OBRA',
      gravedad: 'FALTA_DATO', contraste: 'INTERNO',
      que: `${sueltos.length} ${sueltos.length === 1 ? 'certificado sin la obra que acredita' : 'certificados sin la obra que acreditan'}: no se pueden contrastar sus fechas`,
      sobre: null,
    });
  }

  const orden: Gravedad[] = ['BLOQUEA', 'RESTA', 'FALTA_DATO'];
  return r.sort((a, b) => orden.indexOf(a.gravedad) - orden.indexOf(b.gravedad));
}

/** Cuántos reparos tiene cada profesional, para la lista del repositorio. */
export function reparosPorProfesional(db: DB): Map<string, { bloquean: number; total: number }> {
  const ids = (db.prepare('SELECT id FROM rep_profesionales').all() as { id: string }[]).map((x) => x.id);
  return new Map(
    ids.map((id) => {
      const r = reparosDe(db, id);
      return [id, { bloquean: r.filter((x) => x.gravedad === 'BLOQUEA').length, total: r.length }];
    }),
  );
}
