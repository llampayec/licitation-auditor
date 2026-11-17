'use server';

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
  return s.user.id;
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
    const d = esquemaProfesional.parse(datos(form));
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
