import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearRevision, documentosDe, evaluacionesDe, requisitosDe, obtenerCorrida } from '@/core/qc/repo';
import { aprobarRequisitos, clasificarDocumentos, corregirEvaluacion, ejecutarCorrida, extraerRequisitos, procesarPendientes, registrarArchivo } from '@/core/qc/etapas';
import { generarExcel } from '@/core/qc/excel';
import { estadoEfectivo, json, type Veredicto } from '@/core/qc/tipos';
import { BASES, EXPEDIENTE_CONTRATOS, EXPEDIENTE_CV, EXPEDIENTE_DJ, EXPEDIENTE_RNP, pdfConPaginas } from './fixtures';

const cfg = { proveedor: 'simulado' as const, modelo: 'simulado' };

describe('flujo completo en modo simulado', () => {
  let db: DB;
  let rev: string;
  let corrida: string;

  beforeAll(async () => {
    process.env.DATA_ROOT = mkdtempSync(path.join(tmpdir(), 'qc-data-'));
    delete process.env.LECTOR;
    db = abrirBase(':memory:');
    db.prepare("INSERT INTO users (id, email, nombre, hash, rol) VALUES ('U1','a@b.pe','Audit','x','ADMIN')").run();
    rev = crearRevision(db, { nombre: 'Prueba', objeto: 'consultoria', fecha_presentacion: '2026-11-12' }, 'U1').id;
    const subir = async (rol: 'bases' | 'expediente', nombre: string, pags: string[][]) =>
      registrarArchivo(db, rev, { nombre, rol, contenido: await pdfConPaginas(pags) }, 'U1');
    expect((await subir('bases', 'bases.pdf', BASES)).ok).toBe(true);
    await subir('expediente', 'rnp.pdf', EXPEDIENTE_RNP);
    await subir('expediente', 'anexo1.pdf', EXPEDIENTE_DJ);
    await subir('expediente', 'contratos.pdf', EXPEDIENTE_CONTRATOS);
    await subir('expediente', 'cv.pdf', EXPEDIENTE_CV);
  });

  it('detecta duplicados por huella', async () => {
    const r = registrarArchivo(db, rev, { nombre: 'copia.pdf', rol: 'expediente', contenido: await pdfConPaginas(EXPEDIENTE_RNP) }, 'U1');
    expect(r.duplicado_de).toBeTruthy();
  });

  it('lee, clasifica y extrae requisitos', async () => {
    await procesarPendientes(db, rev);
    await clasificarDocumentos(db, rev, cfg);
    const docs = documentosDe(db, rev);
    expect(docs.every((d) => d.estado === 'procesado')).toBe(true);
    const r = await extraerRequisitos(db, rev, cfg, 'U1');
    expect(r.total).toBeGreaterThanOrEqual(4);
    expect(requisitosDe(db, rev).length).toBe(r.total);
  });

  it('exige aprobar antes de analizar', async () => {
    await expect(ejecutarCorrida(db, rev, cfg, 'U1')).rejects.toThrow(/aprobar/);
  });

  it('analiza y calcula el veredicto', async () => {
    aprobarRequisitos(db, rev, 'U1');
    corrida = await ejecutarCorrida(db, rev, cfg, 'U1');
    const c = obtenerCorrida(db, corrida)!;
    const v = json<Veredicto | null>(c.veredicto, null);
    expect(v).toBeTruthy();
    const evs = evaluacionesDe(db, corrida);
    expect(evs.length).toBe(requisitosDe(db, rev).length);
    console.log(v!.veredicto, v!.cumplimiento_pct, evs.map((e) => `${e.requisito}:${e.estado}`).join(' '));
  });

  it('corregir exige motivo y queda registrado', () => {
    const e = evaluacionesDe(db, corrida)[0]!;
    expect(() => corregirEvaluacion(db, corrida, e.requisito, 'CUMPLE', '', 'U1')).toThrow();
    corregirEvaluacion(db, corrida, e.requisito, 'CUMPLE', 'Verificado en el original', 'U1');
    const despues = evaluacionesDe(db, corrida).find((x) => x.requisito === e.requisito)!;
    expect(estadoEfectivo(despues)).toBe('CUMPLE');
  });

  it('genera el Excel', async () => {
    const b = await generarExcel(db, corrida);
    expect(b.length).toBeGreaterThan(3000);
    expect(b.subarray(0, 2).toString()).toBe('PK');
  });
});
