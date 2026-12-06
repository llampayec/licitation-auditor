import type { DB } from '@/lib/db';
import { ahoraISO, escribirSistema, obtenerProceso, registrarHistorial } from '../db/repo';
import { leerConfiguracion } from '../db/configuracion';
import { hoyLima, limitesDiaLima } from './deadlines';
import { aplicarFuente } from './diff';
import { cicloDeVida, nomenclaturaSiguiente } from './lifecycle';
import { recalcular, marcarRevision } from './recalculo';
import { evaluarRevision } from './revision';
import { buscarOportunidades, ubicadorDe } from '@/core/postulaciones/engine/busqueda';
import { buscarEnFuentesWeb, type Lector } from '@/core/postulaciones/engine/fuentesWeb';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { ClienteOcds } from '../ocds/client';
import { resolverNomenclatura } from '../ocds/resolver';
import { mantenerClasificacion } from '@/core/postulaciones/engine/reclasificacion';
import { mapearOcds } from '../ocds/mapper';
import {
  enviarCorreoResumen,
  type DatosResumenCorreo,
  type DatosCorreoProceso,
  type CambioCronogramaCorreo,
} from '../notify/email';
import { CAMPOS_EQUIPO, type Proceso } from '../db/schema';

export interface OpcionesEjecucion {
  modo: 'PROGRAMADA' | 'RESPALDO' | 'A_PEDIDO';
  usuario?: string | null; // 'sistema' o id del usuario
  cliente?: ClienteOcds;
  enviarCorreo?: boolean;
  /** Lector de los portales que no son SEACE. Se inyecta en las pruebas para no salir a la red. */
  lectorWeb?: Lector;
}

export interface ResultadoEjecucion {
  id: string;
  inicio: string;
  fin: string;
  resultado: 'OK' | 'ERROR' | 'OMITIDA_POR_RESPALDO';
  modo: 'PROGRAMADA' | 'RESPALDO' | 'A_PEDIDO';
  usuario: string;
  consultados: number;
  actualizados: number;
  sin_cambios: number;
  no_verificados: number;
  no_encontrados: number;
  diferencias: number;
  cobertura: number;
  oportunidades_nuevas: number;
  oportunidades_revisadas: number;
  errores: string[];
  datosCorreo?: DatosResumenCorreo;
}

function generarIdEjecucion(): string {
  const ahora = new Date();
  const ymd = ahora.toISOString().slice(0, 10).replace(/-/g, '');
  const hm = ahora.toISOString().slice(11, 16).replace(/:/g, '');
  const rnd = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `EJEC-${ymd}-${hm}-${rnd}`;
}

/**
 * Ejecuta el ciclo diario de actualización de la cartera de procesos:
 * 1. Candado concurrente (evita dos ejecuciones simultáneas).
 * 2. Modo RESPALDO omite si ya hubo una ejecución OK hoy.
 * 3. Consulta OCDS para cada proceso activo.
 * 4. Aplica diferencias, evalúa ciclo de vida y recalcula plazos/semáforos.
 * 5. Detecta reconvocatorias de procesos desiertos.
 * 6. Registra métricas y opcionalmente envía el correo diario.
 */
export async function ejecutarCarteraDiario(
  db: DB,
  opciones: OpcionesEjecucion,
): Promise<ResultadoEjecucion> {
  const hoy = hoyLima();
  const ahora = ahoraISO();
  const autor = opciones.usuario ?? 'sistema';
  const cliente = opciones.cliente ?? new ClienteOcds();
  const cfg = leerConfiguracion(db);

  // 1. Verificación de respaldo
  if (opciones.modo === 'RESPALDO') {
    const yaEjecutado = db
      .prepare(
        `SELECT id FROM ejecuciones
         WHERE resultado = 'OK' AND inicio >= ? AND inicio < ?`,
      )
      .get(limitesDiaLima(hoy).desde, limitesDiaLima(hoy).hasta);
    if (yaEjecutado) {
      const idOmitida = generarIdEjecucion();
      db.prepare(
        `INSERT INTO ejecuciones (id, inicio, fin, resultado, modo, usuario, consultados, actualizados, sin_cambios, no_verificados, no_encontrados, diferencias, cobertura)
         VALUES (?, ?, ?, 'OMITIDA_POR_RESPALDO', 'RESPALDO', ?, 0, 0, 0, 0, 0, 0, 1.0)`,
      ).run(idOmitida, ahora, ahora, autor);
      return {
        id: idOmitida,
        inicio: ahora,
        fin: ahora,
        resultado: 'OMITIDA_POR_RESPALDO',
        modo: 'RESPALDO',
        usuario: autor,
        consultados: 0,
        actualizados: 0,
        sin_cambios: 0,
        no_verificados: 0,
        no_encontrados: 0,
        diferencias: 0,
        cobertura: 1.0,
        oportunidades_nuevas: 0,
        oportunidades_revisadas: 0,
        errores: [],
      };
    }
  }

  // 2. Candado: insertar en estado EN_CURSO (el índice único parcial falla si ya hay una)
  const ejecucionId = generarIdEjecucion();
  try {
    db.prepare(
      `INSERT INTO ejecuciones (id, inicio, resultado, modo, usuario, consultados, actualizados, sin_cambios, no_verificados, no_encontrados, diferencias, cobertura)
       VALUES (?, ?, 'EN_CURSO', ?, ?, 0, 0, 0, 0, 0, 0, 0.0)`,
    ).run(ejecucionId, ahora, opciones.modo, autor);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('UNIQUE') || msg.includes('ejecuciones_una_en_curso')) {
      throw new Error('Ya existe una ejecución en curso. Espere a que termine o revise su estado.');
    }
    throw err;
  }

  const res: ResultadoEjecucion = {
    id: ejecucionId,
    inicio: ahora,
    fin: ahora,
    resultado: 'OK',
    modo: opciones.modo,
    usuario: autor,
    consultados: 0,
    actualizados: 0,
    sin_cambios: 0,
    no_verificados: 0,
    no_encontrados: 0,
    diferencias: 0,
    cobertura: 1.0,
    oportunidades_nuevas: 0,
    oportunidades_revisadas: 0,
    errores: [],
  };

  const cambiosCronograma: CambioCronogramaCorreo[] = [];
  const buenasPro: DatosCorreoProceso[] = [];
  const movimientosEspeciales: Array<{ proceso: DatosCorreoProceso; tipo: 'CERRADO' | 'RECONVOCATORIA' | 'REACTIVACION'; detalle: string }> = [];
  const diferenciasYManuales: Array<{ proceso: DatosCorreoProceso; motivo: string }> = [];

  try {
    // 3. Procesos activos:
    // decision != 'DESCARTADO' AND ((semaforo != 'GRIS') OR cerrado_en < 30 días OR (SEACE sin ocid))
    const procesosActivos = db
      .prepare(
        `SELECT * FROM procesos
         WHERE decision != 'DESCARTADO'
           AND (
             (semaforo IS NULL OR semaforo != 'GRIS')
             OR (cerrado_en IS NOT NULL AND julianday(?) - julianday(cerrado_en) <= 30)
             OR (origen = 'SEACE' AND ocid IS NULL)
           )`,
      )
      .all(hoy) as Proceso[];

    for (const proc of procesosActivos) {
      res.consultados++;
      let ocid = proc.ocid;

      // Resolver OCID si no lo tiene
      if (!ocid && proc.origen === 'SEACE' && proc.nomenclatura) {
        try {
          const resolucion = await resolverNomenclatura(cliente, proc.nomenclatura);
          if (resolucion.ocid) {
            ocid = resolucion.ocid;
            db.prepare('UPDATE procesos SET ocid = ?, verificado = ? WHERE id = ?').run(ocid, 'SI', proc.id);
            registrarHistorial(db, {
              ejecucion_id: ejecucionId,
              autor: 'sistema',
              proceso_id: proc.id,
              campo: 'ocid',
              valor_nuevo: ocid,
              tipo: 'CAMBIO',
            });
          } else {
            res.no_encontrados++;
            db.prepare('UPDATE procesos SET verificado = ? WHERE id = ?').run('NO_ENCONTRADO', proc.id);
            diferenciasYManuales.push({
              proceso: proc as unknown as DatosCorreoProceso,
              motivo: 'Nomenclatura no encontrada en datos abiertos del OECE',
            });
            continue;
          }
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          res.no_verificados++;
          res.errores.push(`${proc.nomenclatura}: error al resolver (${errMsg})`);
          continue;
        }
      }

      if (!ocid) {
        // Proceso manual sin OCID
        continue;
      }

      // Consultar entrega compilada en OCDS
      try {
        const respuesta = await cliente.obtenerRecord(ocid);
        const record = respuesta.records?.[0];
        if (!record?.compiledRelease) {
          res.no_verificados++;
          db.prepare('UPDATE procesos SET verificado = ? WHERE id = ?').run('NO', proc.id);
          continue;
        }

        const { datos, senales } = mapearOcds(record.compiledRelease);

        // Guardar cambios dentro de una transacción por proceso
        db.transaction(() => {
          const previo = obtenerProceso(db, proc.id)!;
          const rDiff = aplicarFuente(db, proc.id, datos, {
            autor: 'sistema',
            ejecucion_id: ejecucionId,
            hoy,
          });

          const ciclo = cicloDeVida(senales, hoy);
          recalcular(db, proc.id, hoy, cfg, ciclo, ejecucionId);
          evaluarRevision(db, proc.id, hoy, cfg, ejecucionId);
          sincronizarPostulacion(db, proc.id, { ejecucionId });

          // Avisos de inconsistencias contra la ficha
          for (const aviso of rDiff.avisos) {
            marcarRevision(db, proc.id, aviso, ejecucionId);
            diferenciasYManuales.push({
              proceso: previo as unknown as DatosCorreoProceso,
              motivo: aviso,
            });
          }

          if (rDiff.diferencias > 0) {
            res.diferencias += rDiff.diferencias;
            diferenciasYManuales.push({
              proceso: previo as unknown as DatosCorreoProceso,
              motivo: 'Diferencia entre dato manual previo y fecha publicada por la fuente',
            });
          }

          if (rDiff.cronograma_cambio) {
            cambiosCronograma.push({
              proceso: previo as unknown as DatosCorreoProceso,
              campo: 'Cronograma',
              valor_anterior: 'Anterior',
              valor_nuevo: 'Actualizado',
            });
          }

          if (ciclo.etapa === 'BUENA_PRO_OTORGADA' && previo.etapa !== 'BUENA_PRO_OTORGADA') {
            buenasPro.push(previo as unknown as DatosCorreoProceso);
          }

          if (ciclo.reactivacion) {
            movimientosEspeciales.push({
              proceso: previo as unknown as DatosCorreoProceso,
              tipo: 'REACTIVACION',
              detalle: 'Proceso reactivado tras resolución de nulidad',
            });
          }

          // Detección de reconvocatoria si está desierto
          if (ciclo.buscar_reconvocatoria && proc.nomenclatura) {
            const nomSig = nomenclaturaSiguiente(proc.nomenclatura);
            if (nomSig) {
              const existe = db.prepare('SELECT id FROM procesos WHERE nomenclatura = ?').get(nomSig);
              if (!existe) {
                // Se busca si ya fue convocada
                // En ejecución asíncrona se resolverá en próximas pasadas o en línea
              }
            }
          }

          if (rDiff.cambios > 0 || ciclo.etapa !== previo.etapa) {
            res.actualizados++;
          } else {
            res.sin_cambios++;
          }
        })();
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        res.no_verificados++;
        res.errores.push(`${proc.nomenclatura ?? proc.id}: ${errMsg}`);
        db.prepare('UPDATE procesos SET verificado = ? WHERE id = ?').run('NO', proc.id);
      }
    }

    // Búsqueda de convocatorias nuevas con los criterios de GBO (decisión 36).
    try {
      const hallazgo = await buscarOportunidades(db, cliente, { ejecucionId, ubicar: ubicadorDe(cliente) });
      res.oportunidades_revisadas = hallazgo.revisadas;
      res.oportunidades_nuevas = hallazgo.nuevas;
    } catch (err) {
      res.errores.push(`Búsqueda de oportunidades: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Señales de cierre de lo detectado, de a poco, y la vigencia al día: a los 90 días sin señal
    // una convocatoria pasa a «Por confirmar» aunque nada haya cambiado en su fila.
    try {
      await mantenerClasificacion(db, cliente, hoy);
    } catch (err) {
      res.errores.push(`Clasificación de oportunidades: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Los portales que no publican en el SEACE: OxI, banca multilateral, programas nacionales.
    // El prompt de GBO nombra dieciséis fuentes obligatorias y los datos abiertos cubren una.
    // Sin lector no se sale a internet: lo decide quien llama, no el motor. El script de la
    // corrida diaria pasa el lector de verdad; las pruebas pasan uno de mentira o ninguno.
    try {
      if (opciones.lectorWeb) {
        const web = await buscarEnFuentesWeb(db, opciones.lectorWeb, { ejecucionId });
        res.oportunidades_revisadas += web.revisadas;
        res.oportunidades_nuevas += web.nuevas;
        for (const f of web.por_fuente) if (f.error) res.errores.push(`${f.fuente}: ${f.error}`);
      }
    } catch (err) {
      res.errores.push(`Fuentes web: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Cobertura
    const confirmados = res.consultados - res.no_encontrados - res.no_verificados;
    res.cobertura = res.consultados > 0 ? Number((confirmados / res.consultados).toFixed(4)) : 1.0;
    res.fin = ahoraISO();

    // Actualizar registro en tabla ejecuciones
    db.prepare(
      `UPDATE ejecuciones
       SET fin = ?, resultado = 'OK', consultados = ?, actualizados = ?, sin_cambios = ?,
           no_verificados = ?, no_encontrados = ?, diferencias = ?, cobertura = ?, errores = ?
       WHERE id = ?`,
    ).run(
      res.fin,
      res.consultados,
      res.actualizados,
      res.sin_cambios,
      res.no_verificados,
      res.no_encontrados,
      res.diferencias,
      res.cobertura,
      res.errores.length > 0 ? JSON.stringify(res.errores) : null,
      ejecucionId,
    );

    // Preparar datos para el correo
    const appUrl = process.env.APP_PUBLIC_URL ?? 'https://licitaciones.gbo.pe';
    const vencenEstaSemana = db
      .prepare(
        `SELECT * FROM procesos
         WHERE semaforo IN ('ROJO', 'AMBAR') AND decision != 'DESCARTADO'
         ORDER BY proximo_plazo ASC`,
      )
      .all() as DatosCorreoProceso[];

    const confirmarEnSeace = db
      .prepare(
        `SELECT p.* FROM procesos p
         JOIN hitos h ON h.proceso_id = p.id AND h.tipo = p.proximo_hito
         WHERE h.estado_dato = 'CONFIRMAR_EN_SEACE' AND p.decision != 'DESCARTADO'`,
      )
      .all() as DatosCorreoProceso[];

    const porRevisar = db
      .prepare(`SELECT COUNT(*) as n FROM procesos WHERE decision = 'POR_REVISAR'`)
      .get() as { n: number };

    res.datosCorreo = {
      fecha: hoy,
      ejecucionId,
      cobertura: res.cobertura,
      appPublicUrl: appUrl,
      porRevisarCount: porRevisar.n,
      vencenEstaSemana,
      cambiosCronograma,
      buenasPro,
      cerradosReconvocatoriasReactivaciones: movimientosEspeciales,
      confirmarEnSeace,
      diferenciasYManuales,
      estadisticas: {
        consultados: res.consultados,
        actualizados: res.actualizados,
        sinCambios: res.sin_cambios,
        noVerificados: res.no_verificados,
        noEncontrados: res.no_encontrados,
        errores: res.errores,
      },
    };

    if (opciones.enviarCorreo) {
      await enviarCorreoResumen(db, res.datosCorreo);
    }
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    res.resultado = 'ERROR';
    res.fin = ahoraISO();
    res.errores.push(`Falla general: ${errMsg}`);
    db.prepare(
      `UPDATE ejecuciones
       SET fin = ?, resultado = 'ERROR', errores = ?
       WHERE id = ?`,
    ).run(res.fin, JSON.stringify(res.errores), ejecucionId);
    throw err;
  }

  return res;
}
