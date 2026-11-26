'use server';

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { escribirSectores } from '@/core/cartera/clasificacion';
import { ejecutarVerificacion } from '@/core/repositorio/verificaciones';
import { loQueDiceElPapel } from '@/core/repositorio/papel';
import { candidatosDe } from '@/core/repositorio/candidatos';
import { guardarOficial, quitarOficial } from '@/core/repositorio/oficial';
import { candidatoPorId } from '@/core/repositorio/contrasteCertificados';
import { sello } from '@/core/repositorio/lecturaIA';
import { CLAVES_MANUALES, ESTADOS_MANUALES, desmarcar, marcar } from '@/core/repositorio/comprobaciones';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import {
  ROLES_EMPRESA,
  crearDocumento,
  crearEmpresa,
  crearExperiencia,
  crearProfesional,
  editarEmpresa,
  editarProfesional,
  eliminar,
  registrarFuente,
} from '@/core/repositorio/repo';
import { accion, errorDeUso, SESION_VENCIDA, type Resultado } from '@/core/resultado';

async function usuario() {
  const s = await requerirSesion();
  if (!s) errorDeUso(SESION_VENCIDA);
  return s!.user.id;
}

/**
 * Quién firma una revisión hecha a mano.
 *
 * Se guarda el nombre y no el identificador: el reporte acredita quién revisó, y un UUID no
 * acredita nada ante nadie. Además el reporte archivado es una copia congelada, de modo que el
 * nombre tiene que quedar escrito en ella y no depender de una consulta posterior.
 */
async function quienRevisa() {
  const s = await requerirSesion();
  if (!s) errorDeUso(SESION_VENCIDA);
  return s!.user.name?.trim() || s!.user.email || s!.user.id;
}

const texto = (max = 300) => z.string().trim().max(max).optional().transform((v) => v || null);
const numero = z
  .string()
  .optional()
  .transform((v) => {
    const limpio = (v ?? '').replace(/[^\d.,-]/g, '').replace(/,/g, '');
    return limpio ? Number(limpio) : null;
  })
  .refine((v) => v === null || Number.isFinite(v), 'Número no válido');
const fecha = z.string().optional().transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null));
const datos = (f: FormData) => Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === 'string'));

function refrescar() {
  revalidatePath('/repositorio', 'layout');
  revalidatePath('/');
}

const esquemaEmpresa = z.object({
  nombre: z.string().trim().min(2, 'Escriba el nombre').max(200),
  ruc: texto(20),
  pais: texto(60),
  rol: z.enum(ROLES_EMPRESA).default('CLIENTE'),
  representante: texto(200),
  domicilio: texto(300),
  notas: texto(2000),
});

export async function guardarEmpresa(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const id = form.get('id');
    const d = esquemaEmpresa.parse(datos(form));
    let destino: string;
    if (typeof id === 'string' && id) {
      editarEmpresa(db(), id, d);
      destino = id;
    } else {
      try {
        destino = crearEmpresa(db(), d, u);
      } catch (e) {
        if (String(e).includes('UNIQUE')) errorDeUso('Ya existe una empresa con ese RUC.');
        throw e;
      }
    }
    refrescar();
    redirect(`/repositorio/empresas/${destino}`);
  });
}

const esquemaProfesional = z.object({
  nombres: z.string().trim().min(3, 'Escriba el nombre completo').max(200),
  profesion: texto(120),
  colegiatura: texto(60),
  fecha_colegiatura: fecha,
  especialidad: texto(200),
  notas: texto(2000),
});

export async function guardarProfesional(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const id = form.get('id');
    // Los sectores llegan como varias casillas con el mismo nombre; se normalizan al orden de la lista.
    const d = { ...esquemaProfesional.parse(datos(form)), sectores: escribirSectores(form.getAll('sectores').map(String)) };
    let destino: string;
    if (typeof id === 'string' && id) {
      editarProfesional(db(), id, d);
      destino = id;
    } else destino = crearProfesional(db(), d, u);
    refrescar();
    redirect(`/repositorio/profesionales/${destino}`);
  });
}

export async function nuevaExperiencia(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z
      .object({
        empresa_id: texto(20),
        profesional_id: texto(20),
        contratante: texto(200),
        objeto: z.string().trim().min(3, 'Describa el servicio u obra').max(600),
        cargo: texto(200),
        monto: numero,
        moneda: z.enum(['PEN', 'USD', 'CNY']).default('PEN'),
        participacion_pct: numero,
        fecha_inicio: fecha,
        fecha_fin: fecha,
        sustento: texto(200),
        notas: texto(1000),
      })
      .parse(datos(form));
    crearExperiencia(db(), d, u);
    refrescar();
  });
}

export async function subirDocumento(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z
      .object({
        tipo: z.string().trim().min(2, 'Elija el tipo').max(80),
        titulo: z.string().trim().min(2, 'Escriba un título').max(200),
        empresa_id: texto(20),
        profesional_id: texto(20),
        vigencia_hasta: fecha,
        pagina_desde: numero,
        pagina_hasta: numero,
        fuente_id: texto(20),
      })
      .parse(datos(form));
    const base = db();
    let fuenteId = d.fuente_id;
    const archivo = form.get('archivo');
    if (archivo instanceof File && archivo.size > 0) {
      const max = Number(process.env.MAX_UPLOAD_MB ?? 100) * 1024 * 1024;
      if (archivo.size > max) errorDeUso('El archivo supera el tamaño máximo permitido.');
      const tmp = mkdtempSync(path.join(tmpdir(), 'repo-'));
      try {
        const ruta = path.join(tmp, path.basename(archivo.name).replace(/[^\w.\- ]/g, '_') || 'documento.pdf');
        writeFileSync(ruta, Buffer.from(await archivo.arrayBuffer()));
        fuenteId = registrarFuente(base, ruta, { nombre: archivo.name, descripcion: d.titulo }, u);
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    }
    crearDocumento(base, { ...d, fuente_id: fuenteId, pagina_hasta: d.pagina_hasta ?? d.pagina_desde }, u);
    refrescar();
  });
}

/**
 * Ata un certificado a la obra que acredita y anota el periodo que certifica.
 *
 * Es el dato que ninguna extracción automática puede adivinar: un certificado dice "de enero a
 * marzo" y el cargo registrado dice otra cosa, y solo quien tiene el papel delante sabe cuál
 * manda. Sin esto la verificación no puede comparar fechas.
 *
 * El cargo tiene que ser del mismo profesional que el documento: así nadie acredita con la
 * experiencia de otro.
 */
export async function atarCertificado(form: FormData): Promise<Resultado> {
  return accion(async () => {
    await usuario();
    const d = z
      .object({
        documento: z.string().trim().min(1, 'Falta el documento'),
        experiencia: texto(40),
        periodo_desde: fecha,
        periodo_hasta: fecha,
      })
      .parse(datos(form));
    const base = db();
    const doc = base
      .prepare('SELECT profesional_id FROM rep_documentos WHERE id = ?')
      .get(d.documento) as { profesional_id: string | null } | undefined;
    if (!doc) errorDeUso('El documento ya no existe.');
    if (d.experiencia) {
      const cargo = base
        .prepare('SELECT profesional_id FROM rep_experiencias WHERE id = ?')
        .get(d.experiencia) as { profesional_id: string | null } | undefined;
      if (!cargo || !doc!.profesional_id || cargo.profesional_id !== doc!.profesional_id) {
        errorDeUso('Ese cargo es de otro profesional.');
      }
    }
    if (d.periodo_desde && d.periodo_hasta && d.periodo_hasta < d.periodo_desde) {
      errorDeUso('El periodo termina antes de empezar.');
    }
    // Escrito a mano queda confirmado: deja de ser una lectura de la plataforma y pasa a pesar.
    base
      .prepare(
        `UPDATE rep_documentos SET experiencia_id = ?, periodo_desde = ?, periodo_hasta = ?,
         periodo_origen = CASE WHEN ? IS NULL AND ? IS NULL THEN periodo_origen ELSE 'PERSONA' END WHERE id = ?`,
      )
      .run(d.experiencia, d.periodo_desde, d.periodo_hasta, d.periodo_desde, d.periodo_hasta, d.documento);
    refrescar();
  });
}

/**
 * Corre la verificación de un profesional y la guarda con su fecha.
 *
 * Lleva a la hoja guardada y no a la de trabajo: lo que acaba de quedar registrado es eso, y es lo
 * que la persona tiene que ver para saber qué se guardó.
 */
export async function ejecutarVerificacionProfesional(form: FormData): Promise<Resultado> {
  let destino: string | null = null;
  const r = await accion(async () => {
    const u = await usuario();
    const d = z
      .object({ profesional: z.string().trim().min(3).max(40), documento: texto(40) })
      .parse(datos(form));
    const hecha = ejecutarVerificacion(db(), d.profesional, u, d.documento);
    if (!hecha) errorDeUso('No se pudo verificar: el profesional o el certificado ya no existen.');
    destino = `/repositorio/profesionales/${d.profesional}/verificacion/${hecha!.id}`;
    refrescar();
  });
  if (destino) redirect(destino);
  return r;
}

/**
 * Archiva un certificado ya analizado como documento de un profesional, atado a su obra.
 *
 * El análisis propone y esto escribe: llega con el profesional y la obra que una persona confirmó,
 * de modo que no vuelve a adivinar nada. El periodo que se guarda es el que dice el papel, no el de
 * la obra, porque la diferencia entre los dos es justamente lo que hay que poder ver después.
 */
export async function archivarCertificado(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await usuario();
    const d = z
      .object({
        fuente: z.string().trim().min(3).max(40),
        profesional: z.string().trim().min(3).max(40),
        experiencia: texto(40),
        obra_leida: texto(600),
        cargo_leido: texto(200),
        titulo: z.string().trim().min(3, 'Escriba un título').max(200),
        periodo_desde: fecha,
        periodo_hasta: fecha,
        paginas: numero,
      })
      .parse(datos(form));
    const base = db();
    if (!base.prepare('SELECT 1 FROM rep_profesionales WHERE id = ?').get(d.profesional)) {
      errorDeUso('Ese profesional ya no está en el repositorio.');
    }
    // Un certificado de una obra que la persona todavía no tenía registrada: la obra se crea con lo
    // que dice el papel, sin fechas. Las fechas quedan en el certificado como lectura de máquina,
    // para que alguien las confirme; la obra no hereda nada que nadie haya mirado.
    if (d.experiencia === 'NUEVA') {
      if (!d.obra_leida) errorDeUso('No se leyó la obra del certificado: elija una obra existente.');
      d.experiencia = crearExperiencia(base, { profesional_id: d.profesional, objeto: d.obra_leida!, cargo: d.cargo_leido }, u);
    } else if (d.experiencia) {
      const cargo = base.prepare('SELECT profesional_id FROM rep_experiencias WHERE id = ?').get(d.experiencia) as
        | { profesional_id: string | null }
        | undefined;
      if (!cargo || cargo.profesional_id !== d.profesional) errorDeUso('Esa obra es de otro profesional.');
    }
    const id = crearDocumento(
      base,
      {
        tipo: 'Certificado de trabajo',
        titulo: d.titulo,
        profesional_id: d.profesional,
        fuente_id: d.fuente,
        pagina_desde: 1,
        pagina_hasta: d.paginas ?? 1,
      },
      u,
    );
    base
      .prepare(
        `UPDATE rep_documentos SET experiencia_id = ?, periodo_desde = ?, periodo_hasta = ?,
           periodo_origen = CASE WHEN ? IS NULL AND ? IS NULL THEN NULL ELSE 'OCR' END
         WHERE id = ?`,
      )
      .run(d.experiencia, d.periodo_desde, d.periodo_hasta, d.periodo_desde, d.periodo_hasta, id);
    refrescar();
    redirect(`/repositorio/profesionales/${d.profesional}?t=certificados`);
  });
}

/**
 * Deja constancia de que una persona revisó a mano uno de los puntos que la plataforma no comprueba.
 *
 * «Con observación» pesa igual que «conforme»: quien revisa a veces encuentra algo que ninguna
 * regla sabe mirar, y eso tiene que entrar al reporte en vez de quedarse fuera por no ser un sí.
 */
export async function marcarComprobacion(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await quienRevisa();
    const d = z
      .object({
        experiencia: z.string().trim().min(3).max(40),
        clave: z.enum(CLAVES_MANUALES),
        estado: z.string().trim(),
        nota: texto(500),
      })
      .parse(datos(form));
    const base = db();
    if (d.estado === 'QUITAR') {
      desmarcar(base, d.experiencia, d.clave, u);
      refrescar();
      return;
    }
    if (!(ESTADOS_MANUALES as readonly string[]).includes(d.estado)) errorDeUso('Estado no válido.');
    if (!marcar(base, d.experiencia, d.clave, d.estado as (typeof ESTADOS_MANUALES)[number], d.nota, u)) {
      errorDeUso('Esa obra ya no está en el repositorio.');
    }
    refrescar();
  });
}

/**
 * Da por buena una de las obras que el registro oficial propuso.
 *
 * El lote de búsqueda deja candidatos esperando; esto es el acto que los convierte en contraste.
 * Importa quién lo hace y cuándo: el Acuerdo de Sala Plena 004-2026 no pregunta si el sistema
 * encontró la obra, pregunta si lo que la oferta afirma corresponde a la realidad, y lo que
 * sostiene esa respuesta es que una persona identificable miró y dijo que sí.
 *
 * Por eso guarda las dos cosas de una vez: el registro contrastado y la marca de quién lo
 * confirmó. Los demás candidatos se quedan donde están, como constancia de lo que se descartó.
 */
export async function confirmarCandidato(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await quienRevisa();
    const d = z
      .object({ experiencia: z.string().trim().min(3).max(40), candidato: z.string().trim().min(3).max(40) })
      .parse(datos(form));
    const base = db();
    const c = candidatosDe(base, d.experiencia).find((x) => x.id === d.candidato);
    if (!c) errorDeUso('Esa propuesta ya no está disponible; vuelva a buscar.');
    const ok = guardarOficial(
      base,
      d.experiencia,
      {
        codigo: c!.codigo, cui: c!.cui, snip: c!.snip, nombre: c!.nombre, estado: c!.estado,
        fecha_inicio: c!.fecha_inicio, fecha_fin: c!.fecha_fin, contratista: c!.contratista,
        entidad: c!.entidad, fuente: c!.fuente,
      },
      u,
    );
    if (!ok) errorDeUso('Esa obra ya no está en el repositorio.');
    marcar(base, d.experiencia, 'REGISTRO_OFICIAL', 'CONFORME', `Confirmada contra ${c!.fuente}: ${c!.nombre.slice(0, 160)}`, u);
    refrescar();
  });
}

/**
 * Ninguna de las propuestas es la obra.
 *
 * Se borran para que no vuelvan a ofrecerse, y la obra queda marcada como mirada y sin encontrar.
 * Decir «se buscó y no está» es información, y distinta de «nadie buscó»: la primera se puede
 * sostener delante de un comité, la segunda no.
 */
export async function descartarCandidatos(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await quienRevisa();
    const d = z.object({ experiencia: z.string().trim().min(3).max(40), nota: texto(500) }).parse(datos(form));
    const base = db();
    base.prepare('DELETE FROM rep_oficial_candidatos WHERE experiencia_id = ?').run(d.experiencia);
    if (!marcar(base, d.experiencia, 'REGISTRO_OFICIAL', 'OBSERVADA', d.nota || 'Se buscó en el registro y la obra no aparece', u)) {
      errorDeUso('Esa obra ya no está en el repositorio.');
    }
    refrescar();
  });
}

/**
 * Adopta como periodo de la obra el que dice su certificado.
 *
 * Es el atajo para las obras que llegaron sin fechas y cuyo papel sí las trae: en vez de copiarlas
 * a mano de la página, un clic. Solo funciona sobre una obra sin fechas propias —nunca pisa lo que
 * GBO ya registró— y deja el periodo del papel como confirmado, porque adoptarlo es justamente el
 * acto de darlo por bueno.
 */
export async function adoptarPeriodoDelPapel(form: FormData): Promise<Resultado> {
  return accion(async () => {
    await usuario();
    const d = z
      .object({ experiencia: z.string().trim().min(3).max(40), documento: z.string().trim().min(3).max(40) })
      .parse(datos(form));
    const base = db();
    // El periodo del papel puede venir de la lectura y no estar copiado en el documento: se pide
    // por el mismo camino que lo ven las reglas y la hoja, para que las tres digan lo mismo.
    const doc = base
      .prepare(
        `SELECT d.experiencia_id, d.fuente_id, d.pagina_desde, d.pagina_hasta,
                d.periodo_desde, d.periodo_hasta, d.periodo_origen, p.nombres
           FROM rep_documentos d LEFT JOIN rep_profesionales p ON p.id = d.profesional_id
          WHERE d.id = ?`,
      )
      .get(d.documento) as
      | {
          experiencia_id: string | null; fuente_id: string | null; pagina_desde: number | null; pagina_hasta: number | null;
          periodo_desde: string | null; periodo_hasta: string | null; periodo_origen: string | null; nombres: string | null;
        }
      | undefined;
    if (!doc) errorDeUso('Ese certificado ya no existe.');
    if (doc!.experiencia_id !== d.experiencia) errorDeUso('Ese certificado no acredita esta obra.');
    const papel = loQueDiceElPapel(base, doc!, sello(), doc!.nombres);
    if (!papel.desde || !papel.hasta) errorDeUso('Ese certificado no tiene un periodo leído.');

    const obra = base
      .prepare('SELECT fecha_inicio, fecha_fin FROM rep_experiencias WHERE id = ?')
      .get(d.experiencia) as { fecha_inicio: string | null; fecha_fin: string | null } | undefined;
    if (!obra) errorDeUso('Esa obra ya no está en el repositorio.');
    if (obra!.fecha_inicio && obra!.fecha_fin) errorDeUso('Esa obra ya tiene fechas registradas; corríjalas a mano si no cuadran.');

    base
      .prepare('UPDATE rep_experiencias SET fecha_inicio = ?, fecha_fin = ? WHERE id = ?')
      .run(papel.desde, papel.hasta, d.experiencia);
    base
      .prepare("UPDATE rep_documentos SET periodo_desde = ?, periodo_hasta = ?, periodo_origen = 'PERSONA' WHERE id = ?")
      .run(papel.desde, papel.hasta, d.documento);
    refrescar();
  });
}

export async function borrar(form: FormData): Promise<Resultado> {
  return accion(async () => {
    await usuario();
    const d = z
      .object({ tabla: z.enum(['rep_empresas', 'rep_profesionales', 'rep_documentos', 'rep_experiencias']), id: z.string().regex(/^(EMP|PRF|RDO|EXP)-\d{4,}$/), volver: z.string().startsWith('/repositorio').optional() })
      .parse(datos(form));
    eliminar(db(), d.tabla, d.id);
    refrescar();
    if (d.volver) redirect(d.volver);
  });
}

/**
 * La decisión de una persona sobre un certificado frente al registro oficial.
 *
 * Es el paso que convierte el contraste en algo que se puede sostener: no que la plataforma haya
 * encontrado una obra parecida, sino que alguien identificable miró el papel y el registro uno al
 * lado del otro y dijo qué son. Se guarda quién y cuándo.
 *
 * Corresponde y con observación pegan el registro oficial a la obra; otra obra no, porque esa obra
 * sigue sin su registro y no puede contar como contrastada. Deshacer borra las dos cosas.
 */
export async function decidirContraste(form: FormData): Promise<Resultado> {
  return accion(async () => {
    const u = await quienRevisa();
    const d = z
      .object({
        experiencia: z.string().trim().min(3).max(40),
        candidato: z.string().trim().max(40).optional().transform((v) => v || null),
        decision: z.enum(['CORRESPONDE', 'OBSERVACION', 'OTRA_OBRA', 'DESHACER']),
        nota: texto(600),
      })
      .parse(datos(form));
    const base = db();

    if (d.decision === 'DESHACER') {
      desmarcar(base, d.experiencia, 'REGISTRO_OFICIAL', u);
      quitarOficial(base, d.experiencia);
      refrescar();
      return;
    }

    const c = d.candidato ? candidatoPorId(base, d.candidato) : null;
    if (!c) errorDeUso('Ese registro ya no está disponible.');
    const registro = `${c!.fuente} ${c!.codigo ?? ''}`.trim();

    if (d.decision === 'OTRA_OBRA') {
      quitarOficial(base, d.experiencia);
      const nota = `Registro descartado (${registro}): ${d.nota ?? 'es otra obra.'}`;
      if (!marcar(base, d.experiencia, 'REGISTRO_OFICIAL', 'OBSERVADA', nota, u)) errorDeUso('Esa obra ya no está en el repositorio.');
      refrescar();
      return;
    }

    if (d.decision === 'OBSERVACION' && !d.nota) errorDeUso('Escriba cuál es la observación.');
    const ok = guardarOficial(
      base,
      d.experiencia,
      {
        codigo: c!.codigo, cui: c!.cui, snip: c!.snip, nombre: c!.nombre, estado: c!.estado,
        fecha_inicio: c!.fecha_inicio, fecha_fin: c!.fecha_fin, contratista: c!.contratista,
        entidad: c!.entidad, fuente: c!.fuente,
      },
      u,
    );
    if (!ok) errorDeUso('Esa obra ya no está en el repositorio.');
    marcar(
      base,
      d.experiencia,
      'REGISTRO_OFICIAL',
      d.decision === 'CORRESPONDE' ? 'CONFORME' : 'OBSERVADA',
      d.decision === 'CORRESPONDE' ? `Corresponde a ${registro}: ${c!.nombre.slice(0, 160)}` : d.nota,
      u,
    );
    refrescar();
  });
}
