import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { auth } from '@/auth';
import { registrarFuente } from '@/core/repositorio/repo';
import { extraerPaginas } from '@/core/qc/extraccion';
import { leerCertificado } from '@/core/repositorio/lecturaCertificado';
import { analizar } from '@/core/repositorio/analisis';

/**
 * Analiza un certificado suelto: lo lee, dice qué encontró y a quién del repositorio se parece.
 *
 * El archivo se guarda como fuente antes de analizarlo, porque el resultado no sirve de nada si
 * después no se puede abrir el papel para comprobar lo que el lector dijo. Archivarlo como
 * documento de un profesional es un paso aparte, que decide una persona.
 */
export async function POST(req: Request) {
  const sesion = await auth();
  if (!sesion?.user?.id) return NextResponse.json({ error: 'Inicie sesión para analizar un certificado.' }, { status: 401 });

  const form = await req.formData().catch(() => null);
  const archivo = form?.get('archivo');
  if (!(archivo instanceof File) || archivo.size === 0) {
    return NextResponse.json({ error: 'Adjunte el certificado en PDF.' }, { status: 400 });
  }
  const max = Number(process.env.MAX_UPLOAD_MB ?? 100) * 1024 * 1024;
  if (archivo.size > max) return NextResponse.json({ error: 'El archivo supera el tamaño máximo permitido.' }, { status: 400 });

  const extension = (path.extname(archivo.name).replace('.', '').toLowerCase() || 'pdf');
  const tmp = mkdtempSync(path.join(tmpdir(), 'cert-'));
  try {
    const nombre = path.basename(archivo.name).replace(/[^\w.\- ]/g, '_') || 'certificado.pdf';
    const ruta = path.join(tmp, nombre);
    writeFileSync(ruta, Buffer.from(await archivo.arrayBuffer()));

    const paginas = await extraerPaginas(ruta, extension);
    const texto = paginas.map((p) => p.texto).join('\n');
    const porOcr = paginas.filter((p) => p.origen === 'ocr').length;
    const confianzas = paginas.map((p) => p.confianza_ocr).filter((c): c is number => c !== null);
    const legibilidad = {
      paginas: paginas.length,
      porOcr,
      confianza: confianzas.length ? confianzas.reduce((a, b) => a + b, 0) / confianzas.length : null,
      ilegibles: paginas.filter((p) => !p.legible).length,
    };

    const base = db();
    const fuente = registrarFuente(base, ruta, { nombre: archivo.name, descripcion: 'Certificado para análisis', paginas: paginas.length }, sesion.user.id);
    const analisis = analizar(base, leerCertificado(texto), legibilidad);
    return NextResponse.json({ ok: true, fuente, analisis });
  } catch (e) {
    return NextResponse.json({ error: `No se pudo leer el archivo (${e instanceof Error ? e.message : 'error desconocido'}).` }, { status: 400 });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
