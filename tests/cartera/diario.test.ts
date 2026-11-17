import { describe, it, expect, beforeEach } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso, obtenerProceso, hitosDe } from '@/core/cartera/db/repo';
import { ejecutarCarteraDiario } from '@/core/cartera/engine/run';
import { ClienteOcds } from '@/core/cartera/ocds/client';
import { hoyLima, limitesDiaLima } from '@/core/cartera/engine/deadlines';
import { generarAsuntoCorreo, generarHtmlCorreo, type DatosResumenCorreo } from '@/core/cartera/notify/email';

let db: DB;
const usuario = 'u-admin';

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'admin@gbo.pe', 'Admin', 'x', 'ADMIN')`).run(usuario);
});

describe('ejecución diaria (ejecutarCarteraDiario)', () => {
  it('candado: dos ejecuciones simultáneas rechazan la segunda', async () => {
    // Insertamos una fila en estado EN_CURSO
    db.prepare(
      `INSERT INTO ejecuciones (id, inicio, resultado, modo, usuario, consultados, actualizados, sin_cambios, no_verificados, no_encontrados, diferencias, cobertura)
       VALUES ('EJEC-BLOQUEO', datetime('now'), 'EN_CURSO', 'PROGRAMADA', 'test', 0, 0, 0, 0, 0, 0, 0)`,
    ).run();

    await expect(
      ejecutarCarteraDiario(db, { modo: 'A_PEDIDO', usuario: 'willy' }),
    ).rejects.toThrow(/Ya existe una ejecución en curso/);
  });

  it('modo RESPALDO se omite si ya existe una ejecución OK hoy', async () => {
    // Ejecución OK de hoy, anclada al día de Lima: «hace 10 minutos» cae en el día anterior entre las 00:00 y las 00:10.
    const inicio = limitesDiaLima(hoyLima()).desde;
    db.prepare(
      `INSERT INTO ejecuciones (id, inicio, fin, resultado, modo, usuario, consultados, actualizados, sin_cambios, no_verificados, no_encontrados, diferencias, cobertura)
       VALUES ('EJEC-PREVIA-OK', ?, ?, 'OK', 'PROGRAMADA', 'sistema', 80, 2, 78, 0, 0, 0, 1.0)`,
    ).run(inicio, new Date().toISOString());

    const res = await ejecutarCarteraDiario(db, { modo: 'RESPALDO' });
    expect(res.resultado).toBe('OMITIDA_POR_RESPALDO');
  });

  it('actualiza proceso y detecta cambios con mock de OCDS', async () => {
    const id = db.transaction(() =>
      crearProceso(db, {
        nomenclatura: 'CP CON-SM-5-2026-CS-GRP-1',
        origen: 'SEACE',
        linea: 'CARRETERAS',
        ocid: 'ocds-mock-1',
      }, usuario),
    )();

    const clienteMock = {
      obtenerRecord: async (ocid: string) => ({
        records: [
          {
            ocid,
            compiledRelease: {
              ocid,
              tender: {
                title: 'CP CON-SM-5-2026-CS-GRP-1',
                description: 'Servicio de mantenimiento',
                procuringEntity: { name: 'GOBIERNO REGIONAL DE PASCO' },
                procurementMethodDetails: 'Concurso Público',
                value: { amount: 1500000, currency: 'PEN' },
                datePublished: '2026-11-01T00:00:00Z',
                enquiryPeriod: { endDate: '2026-11-15T00:00:00Z' },
                items: [{ statusDetails: 'CONVOCADO' }],
                documents: [
                  {
                    documentType: 'biddingDocuments',
                    title: 'Bases Integradas Definitivas',
                    datePublished: '2026-11-20T00:00:00Z',
                  },
                ],
              },
            },
          },
        ],
      }),
    } as unknown as ClienteOcds;

    const res = await ejecutarCarteraDiario(db, {
      modo: 'PROGRAMADA',
      cliente: clienteMock,
      enviarCorreo: false,
    });

    expect(res.resultado).toBe('OK');
    expect(res.actualizados).toBe(1);

    const procActualizado = obtenerProceso(db, id)!;
    expect(procActualizado.entidad).toBe('GOBIERNO REGIONAL DE PASCO');
    expect(procActualizado.valor_referencial).toBe(1500000);
    expect(procActualizado.verificado).toBe('SI');

    const hitos = hitosDe(db, id);
    expect(hitos.some((h) => h.tipo === 'CONVOCATORIA' && h.fecha === '2026-11-01')).toBe(true);
    expect(hitos.some((h) => h.tipo === 'INTEGRACION' && h.fecha === '2026-11-20')).toBe(true);
  });

  it('maneja fallas de conexión sin borrar datos existentes', async () => {
    const id = db.transaction(() =>
      crearProceso(db, {
        nomenclatura: 'CP CON-SM-10-2026-MTC/21-1',
        origen: 'SEACE',
        linea: 'CARRETERAS',
        ocid: 'ocds-mock-caido',
        entidad: 'MTC',
      }, usuario),
    )();

    const clienteMockFalla = {
      obtenerRecord: async () => {
        throw new Error('Timeout de red 20s');
      },
    } as unknown as ClienteOcds;

    const res = await ejecutarCarteraDiario(db, {
      modo: 'PROGRAMADA',
      cliente: clienteMockFalla,
      enviarCorreo: false,
    });

    expect(res.resultado).toBe('OK');
    expect(res.no_verificados).toBe(1);

    const proc = obtenerProceso(db, id)!;
    expect(proc.entidad).toBe('MTC'); // conservado
    expect(proc.verificado).toBe('NO');
  });
});

describe('notificaciones por correo', () => {
  const mockDatos: DatosResumenCorreo = {
    fecha: '2026-11-05',
    ejecucionId: 'EJEC-TEST-1',
    cobertura: 0.95,
    appPublicUrl: 'https://licitaciones.gbo.pe',
    porRevisarCount: 3,
    vencenEstaSemana: [
      {
        id: 'PRO-0001',
        nomenclatura: 'CP CON-SM-5-2026-CS-GRP-1',
        entidad: 'GR PASCO',
        objeto: 'Estudio de suelos',
        proximo_hito: 'PRESENTACION',
        proximo_plazo: '2026-11-07',
        dias_habiles: 2,
        semaforo: 'ROJO',
        etapa: 'PRESENTACION',
        cliente: 'Maximize',
        responsable_id: 'u-admin',
        decision: 'PARTICIPAR',
        revision_pendiente: 0,
        motivo_revision: null,
      },
    ],
    cambiosCronograma: [
      {
        proceso: {
          id: 'PRO-0001',
          nomenclatura: 'CP CON-SM-5-2026-CS-GRP-1',
          entidad: 'GR PASCO',
          objeto: 'Estudio de suelos',
          proximo_hito: 'PRESENTACION',
          proximo_plazo: '2026-11-07',
          dias_habiles: 2,
          semaforo: 'ROJO',
          etapa: 'PRESENTACION',
          cliente: 'Maximize',
          responsable_id: 'u-admin',
          decision: 'PARTICIPAR',
          revision_pendiente: 0,
          motivo_revision: null,
        },
        campo: 'hito.PRESENTACION',
        valor_anterior: '2026-11-04',
        valor_nuevo: '2026-11-07',
      },
    ],
    buenasPro: [],
    cerradosReconvocatoriasReactivaciones: [],
    confirmarEnSeace: [],
    diferenciasYManuales: [],
    estadisticas: {
      consultados: 87,
      actualizados: 1,
      sinCambios: 86,
      noVerificados: 0,
      noEncontrados: 0,
      errores: [],
    },
  };

  it('asunto refleja plazos de la semana y alerta si cobertura es baja', () => {
    const asuntoNormal = generarAsuntoCorreo(mockDatos);
    expect(asuntoNormal).toBe('Cartera de procesos — 2026-11-05 — 1 plazo esta semana');

    const asuntoBaja = generarAsuntoCorreo({ ...mockDatos, cobertura: 0.85 });
    expect(asuntoBaja).toBe('ATENCIÓN — cobertura 85% — Cartera de procesos — 2026-11-05 — 1 plazo esta semana');
  });

  it('cuerpo HTML incluye los bloques requeridos', () => {
    const html = generarHtmlCorreo(mockDatos);
    expect(html).toContain('Resumen diario de cartera — 2026-11-05');
    expect(html).toContain('Plazos que vencen esta semana (1)');
    expect(html).toContain('CP CON-SM-5-2026-CS-GRP-1');
    expect(html).toContain('Cambios de cronograma detectados (1)');
    expect(html).toContain('2026-11-04');
    expect(html).toContain('2026-11-07');
    expect(html).toContain('Hay <strong>3 convocatorias</strong> en la bandeja');
  });
});
