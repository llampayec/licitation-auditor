#!/usr/bin/env tsx
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { db } from '@/lib/db';
import { hoyLima } from '@/core/cartera/engine/deadlines';
import { generarHtmlCorreo, type DatosResumenCorreo, type DatosCorreoProceso } from '@/core/cartera/notify/email';

async function main() {
  const base = db();
  const hoy = hoyLima();
  const appUrl = process.env.APP_PUBLIC_URL ?? 'https://licitaciones.gbo.pe';

  const vencenEstaSemana = base
    .prepare(
      `SELECT * FROM procesos
       WHERE semaforo IN ('ROJO', 'AMBAR') AND decision != 'DESCARTADO'
       ORDER BY proximo_plazo ASC`,
    )
    .all() as DatosCorreoProceso[];

  const confirmarEnSeace = base
    .prepare(
      `SELECT p.* FROM procesos p
       JOIN hitos h ON h.proceso_id = p.id AND h.tipo = p.proximo_hito
       WHERE h.estado_dato = 'CONFIRMAR_EN_SEACE' AND p.decision != 'DESCARTADO'`,
    )
    .all() as DatosCorreoProceso[];

  const porRevisar = base
    .prepare(`SELECT COUNT(*) as n FROM procesos WHERE decision = 'POR_REVISAR'`)
    .get() as { n: number };

  const datos: DatosResumenCorreo = {
    fecha: hoy,
    ejecucionId: 'EJEC-PREVIEW-001',
    cobertura: 0.98,
    appPublicUrl: appUrl,
    porRevisarCount: porRevisar.n,
    vencenEstaSemana,
    cambiosCronograma: [],
    buenasPro: [],
    cerradosReconvocatoriasReactivaciones: [],
    confirmarEnSeace,
    diferenciasYManuales: [],
    estadisticas: {
      consultados: 87,
      actualizados: 3,
      sinCambios: 84,
      noVerificados: 0,
      noEncontrados: 0,
      errores: [],
    },
  };

  const html = generarHtmlCorreo(datos);
  const salida = path.join(process.cwd(), 'docs', 'vista_correo_preview.html');
  await writeFile(salida, html, 'utf8');

  console.log(`Vista previa del correo generada exitosamente en:\n${salida}`);
}

main();
