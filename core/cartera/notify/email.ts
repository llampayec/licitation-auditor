import nodemailer from 'nodemailer';
import type { DB } from '@/lib/db';
import type { Proceso, Hito } from '../db/schema';
import { leerConfiguracion } from '../db/configuracion';

export interface DatosCorreoProceso {
  id: string;
  nomenclatura: string | null;
  entidad: string | null;
  objeto: string | null;
  proximo_hito: string | null;
  proximo_plazo: string | null;
  dias_habiles: number | null;
  semaforo: string | null;
  etapa: string | null;
  cliente: string | null;
  responsable_id: string | null;
  decision: string;
  revision_pendiente: number;
  motivo_revision: string | null;
}

export interface CambioCronogramaCorreo {
  proceso: DatosCorreoProceso;
  campo: string;
  valor_anterior: string | null;
  valor_nuevo: string | null;
}

export interface DatosResumenCorreo {
  fecha: string; // YYYY-MM-DD
  ejecucionId: string;
  cobertura: number; // 0.0 - 1.0
  errorEjecucion?: string | null;
  appPublicUrl: string;
  // Bloques
  porRevisarCount: number;
  vencenEstaSemana: DatosCorreoProceso[]; // ROJO y AMBAR
  cambiosCronograma: CambioCronogramaCorreo[];
  buenasPro: DatosCorreoProceso[];
  cerradosReconvocatoriasReactivaciones: Array<{
    proceso: DatosCorreoProceso;
    tipo: 'CERRADO' | 'RECONVOCATORIA' | 'REACTIVACION';
    detalle: string;
  }>;
  confirmarEnSeace: DatosCorreoProceso[]; // dias_habiles <= 1 o estado_dato CONFIRMAR_EN_SEACE
  diferenciasYManuales: Array<{
    proceso: DatosCorreoProceso;
    motivo: string;
  }>;
  estadisticas: {
    consultados: number;
    actualizados: number;
    sinCambios: number;
    noVerificados: number;
    noEncontrados: number;
    errores: string[];
  };
}

const colorSemaforo = (s: string | null) => {
  switch (s) {
    case 'ROJO':
      return '#dc2626';
    case 'AMBAR':
      return '#d97706';
    case 'VERDE':
      return '#16a34a';
    case 'SUSPENDIDO':
      return '#9333ea';
    default:
      return '#6b7280';
  }
};

/**
 * Genera el asunto del correo según §9 de la especificación:
 * Cartera de procesos — <fecha> — <n> plazos esta semana
 * Prefijo 'ATENCIÓN — cobertura <n> %' si cobertura < 90 %
 * Prefijo 'ERROR — ...' si la ejecución falló
 */
export function generarAsuntoCorreo(datos: DatosResumenCorreo): string {
  if (datos.errorEjecucion) {
    return `ERROR en ejecución — Cartera de procesos — ${datos.fecha}`;
  }
  const pct = Math.round(datos.cobertura * 100);
  const prefijo = pct < 90 ? `ATENCIÓN — cobertura ${pct}% — ` : '';
  const nPlazos = datos.vencenEstaSemana.length;
  return `${prefijo}Cartera de procesos — ${datos.fecha} — ${nPlazos} plazo${nPlazos === 1 ? '' : 's'} esta semana`;
}

/**
 * Genera el cuerpo HTML completo del correo según los 7 bloques del §9.
 */
export function generarHtmlCorreo(datos: DatosResumenCorreo): string {
  const urlProceso = (id: string) => `${datos.appPublicUrl}/cartera/procesos?id=${encodeURIComponent(id)}`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1f2937; line-height: 1.5; margin: 0; padding: 20px; background-color: #f9fafb; }
    .card { background: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; max-width: 720px; margin: 0 auto; padding: 24px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
    h1 { font-size: 20px; margin: 0 0 8px 0; color: #111827; }
    h2 { font-size: 15px; margin: 20px 0 8px 0; color: #374151; border-bottom: 2px solid #f3f4f6; padding-bottom: 4px; text-transform: uppercase; letter-spacing: 0.05em; }
    p { margin: 6px 0; font-size: 14px; }
    .badge { display: inline-block; padding: 2px 8px; font-size: 11px; font-weight: 600; border-radius: 4px; color: #fff; }
    .tabla { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
    .tabla th { text-align: left; background: #f9fafb; padding: 6px 8px; border-bottom: 1px solid #e5e7eb; color: #4b5563; font-weight: 600; }
    .tabla td { padding: 6px 8px; border-bottom: 1px solid #f3f4f6; vertical-align: top; }
    .link { color: #2563eb; text-decoration: none; font-weight: 500; }
    .link:hover { text-decoration: underline; }
    .footer { margin-top: 24px; padding-top: 16px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; }
    .alerta { background-color: #fef2f2; border: 1px solid #fee2e2; border-radius: 6px; padding: 12px; margin-bottom: 16px; color: #991b1b; }
    .aviso { background-color: #fffbeb; border: 1px solid #fef3c7; border-radius: 6px; padding: 10px; margin-bottom: 16px; color: #92400e; font-size: 13px; }
  </style>
</head>
<body>
<div class="card">
  <h1>Resumen diario de cartera — ${datos.fecha}</h1>
  <p style="color: #6b7280; font-size: 13px;">Ejecución: ${datos.ejecucionId} · Cobertura OECE: ${Math.round(datos.cobertura * 100)}%</p>

  ${
    datos.errorEjecucion
      ? `<div class="alerta"><strong>Error en la ejecución:</strong> ${datos.errorEjecucion}</div>`
      : ''
  }

  ${
    datos.porRevisarCount > 0
      ? `<div class="aviso">Hay <strong>${datos.porRevisarCount} convocatoria${datos.porRevisarCount === 1 ? '' : 's'}</strong> en la bandeja <a class="link" href="${datos.appPublicUrl}/cartera/procesos?decision=POR_REVISAR">«Por revisar»</a> pendientes de evaluación.</div>`
      : ''
  }

  <!-- Bloque 1: Vence esta semana -->
  <h2>1. Plazos que vencen esta semana (${datos.vencenEstaSemana.length})</h2>
  ${
    datos.vencenEstaSemana.length === 0
      ? '<p style="color: #6b7280; font-size: 13px;">No hay plazos en rojo o ámbar programados para esta semana.</p>'
      : `<table class="tabla">
      <thead>
        <tr>
          <th>Fecha</th>
          <th>Hito</th>
          <th>Nomenclatura y Entidad</th>
          <th>Días</th>
          <th>Semáforo</th>
        </tr>
      </thead>
      <tbody>
        ${datos.vencenEstaSemana
          .map(
            (p) => `<tr>
            <td style="white-space: nowrap; font-weight: 600;">${p.proximo_plazo ?? '—'}</td>
            <td>${p.proximo_hito ?? '—'}</td>
            <td>
              <a class="link" href="${urlProceso(p.id)}">${p.nomenclatura ?? p.id}</a><br>
              <span style="color: #6b7280; font-size: 12px;">${p.entidad ?? ''}</span>
            </td>
            <td style="text-align: center; font-weight: 600;">${p.dias_habiles ?? '—'}</td>
            <td><span class="badge" style="background-color: ${colorSemaforo(p.semaforo)}">${p.semaforo ?? ''}</span></td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>`
  }

  <!-- Bloque 2: Cambios de cronograma -->
  <h2>2. Cambios de cronograma detectados (${datos.cambiosCronograma.length})</h2>
  ${
    datos.cambiosCronograma.length === 0
      ? '<p style="color: #6b7280; font-size: 13px;">No se registraron cambios de fechas en esta ejecución.</p>'
      : `<table class="tabla">
      <thead>
        <tr>
          <th>Proceso</th>
          <th>Hito modificado</th>
          <th>Fecha anterior</th>
          <th>Fecha nueva</th>
        </tr>
      </thead>
      <tbody>
        ${datos.cambiosCronograma
          .map(
            (c) => `<tr>
            <td>
              <a class="link" href="${urlProceso(c.proceso.id)}">${c.proceso.nomenclatura ?? c.proceso.id}</a><br>
              <span style="color: #6b7280; font-size: 12px;">${c.proceso.entidad ?? ''}</span>
            </td>
            <td><strong>${c.campo.replace('hito.', '')}</strong></td>
            <td style="color: #991b1b; text-decoration: line-through;">${c.valor_anterior ?? '—'}</td>
            <td style="color: #16a34a; font-weight: 600;">${c.valor_nuevo ?? '—'}</td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>`
  }

  <!-- Bloque 3: Buenas pro otorgadas -->
  <h2>3. Buenas pro otorgadas (${datos.buenasPro.length})</h2>
  ${
    datos.buenasPro.length === 0
      ? '<p style="color: #6b7280; font-size: 13px;">No hay nuevas buenas pro otorgadas.</p>'
      : `<table class="tabla">
      <thead><tr><th>Proceso</th><th>Entidad</th><th>Responsable</th></tr></thead>
      <tbody>
        ${datos.buenasPro
          .map(
            (p) => `<tr>
            <td><a class="link" href="${urlProceso(p.id)}">${p.nomenclatura ?? p.id}</a></td>
            <td>${p.entidad ?? '—'}</td>
            <td>${p.responsable_id ?? '—'}</td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>`
  }

  <!-- Bloque 4: Procesos cerrados, reconvocatorias y reactivaciones -->
  <h2>4. Cierres, reconvocatorias y reactivaciones (${datos.cerradosReconvocatoriasReactivaciones.length})</h2>
  ${
    datos.cerradosReconvocatoriasReactivaciones.length === 0
      ? '<p style="color: #6b7280; font-size: 13px;">Sin movimientos de cierre o reconvocatoria.</p>'
      : `<table class="tabla">
      <thead><tr><th>Tipo</th><th>Proceso</th><th>Detalle</th></tr></thead>
      <tbody>
        ${datos.cerradosReconvocatoriasReactivaciones
          .map(
            (item) => `<tr>
            <td><strong>${item.tipo}</strong></td>
            <td><a class="link" href="${urlProceso(item.proceso.id)}">${item.proceso.nomenclatura ?? item.proceso.id}</a></td>
            <td>${item.detalle}</td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>`
  }

  <!-- Bloque 5: Confirmar en el SEACE -->
  <h2>5. Confirmar en el SEACE (plazo a ≤ 1 día hábil) (${datos.confirmarEnSeace.length})</h2>
  ${
    datos.confirmarEnSeace.length === 0
      ? '<p style="color: #6b7280; font-size: 13px;">No hay plazos críticos sin confirmar desde la ficha.</p>'
      : `<table class="tabla">
      <thead><tr><th>Proceso</th><th>Próximo plazo</th><th>Hito</th><th>Acción requerida</th></tr></thead>
      <tbody>
        ${datos.confirmarEnSeace
          .map(
            (p) => `<tr>
            <td><a class="link" href="${urlProceso(p.id)}">${p.nomenclatura ?? p.id}</a></td>
            <td style="font-weight: 600; color: #dc2626;">${p.proximo_plazo ?? '—'} (${p.dias_habiles ?? 0} días)</td>
            <td>${p.proximo_hito ?? '—'}</td>
            <td>Abrir en SEACE y capturar cronograma vigente</td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>`
  }

  <!-- Bloque 6: Diferencias y verificación manual -->
  <h2>6. Verificación manual y diferencias (${datos.diferenciasYManuales.length})</h2>
  ${
    datos.diferenciasYManuales.length === 0
      ? '<p style="color: #6b7280; font-size: 13px;">No se registraron diferencias con la fuente.</p>'
      : `<table class="tabla">
      <thead><tr><th>Proceso</th><th>Motivo</th></tr></thead>
      <tbody>
        ${datos.diferenciasYManuales
          .map(
            (item) => `<tr>
            <td><a class="link" href="${urlProceso(item.proceso.id)}">${item.proceso.nomenclatura ?? item.proceso.id}</a></td>
            <td style="color: #b45309;">${item.motivo}</td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>`
  }

  <!-- Bloque 7: Pie de resumen -->
  <div class="footer">
    <p><strong>Estadísticas de la ejecución:</strong> Consultados: ${datos.estadisticas.consultados} | Actualizados: ${datos.estadisticas.actualizados} | Sin cambios: ${datos.estadisticas.sinCambios} | No verificados: ${datos.estadisticas.noVerificados} | No encontrados: ${datos.estadisticas.noEncontrados}</p>
    ${
      datos.estadisticas.errores.length > 0
        ? `<p style="color: #dc2626;"><strong>Errores detectados:</strong> ${datos.estadisticas.errores.join('; ')}</p>`
        : ''
    }
    <p style="margin-top: 12px;"><a class="link" href="${datos.appPublicUrl}/cartera/plazos">Ir al tablero de plazos y calendario →</a></p>
  </div>
</div>
</body>
</html>`;
}

/**
 * Envía el correo resumen vía SMTP con nodemailer a la lista de destinatarios configurada.
 */
export async function enviarCorreoResumen(
  db: DB,
  datos: DatosResumenCorreo,
): Promise<{ enviado: boolean; destinatarios: string[]; error?: string }> {
  const cfg = leerConfiguracion(db);
  const destinatarios = cfg.destinatarios ?? [];

  if (destinatarios.length === 0) {
    return { enviado: false, destinatarios: [], error: 'No hay destinatarios configurados en la tabla configuracion.' };
  }

  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_APP_PASSWORD;

  if (!host || !user || !pass) {
    return {
      enviado: false,
      destinatarios,
      error: 'Credenciales SMTP incompletas en variables de entorno (SMTP_HOST, SMTP_USER, SMTP_APP_PASSWORD).',
    };
  }

  const asunto = generarAsuntoCorreo(datos);
  const html = generarHtmlCorreo(datos);

  const transporter = nodemailer.createTransport({
    host,
    port: 465,
    secure: true,
    auth: { user, pass },
  });

  try {
    await transporter.sendMail({
      from: `"Seguimiento de Cartera - GBO" <${user}>`,
      to: destinatarios.join(', '),
      subject: asunto,
      html,
    });
    return { enviado: true, destinatarios };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return { enviado: false, destinatarios, error: errorMsg };
  }
}
