import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { abrirBase } from '@/lib/db';
import { aniosDe, crearEmpresa, crearExperiencia, crearProfesional, facturacionDe, guardarCandidato, listarDocumentos, resumenPostor } from '@/core/repositorio/repo';
import { cargarSemilla, type Semilla } from '@/core/repositorio/semilla';

const carpeta = mkdtempSync(path.join(tmpdir(), 'repo-test-'));
beforeAll(() => {
  process.env.DATA_ROOT = path.join(carpeta, 'revisiones');
});

function procesoDe(db: ReturnType<typeof abrirBase>, vr: number) {
  db.prepare(`INSERT INTO procesos (id, nomenclatura, origen, entidad, objeto, valor_referencial, moneda, creado_en, creado_por, actualizado_en) VALUES ('PRO-0001', 'CP-X-1', 'MANUAL', 'GR', 'Supervisión', ?, 'PEN', '2026-11-01', 'prueba', '2026-11-01')`).run(vr);
  return 'PRO-0001';
}

describe('repositorio', () => {
  it('la facturación acreditable pondera por participación y solo suma soles', () => {
    const db = abrirBase(':memory:');
    const e = crearEmpresa(db, { nombre: 'Tongji', ruc: '99000037296' }, null);
    crearExperiencia(db, { empresa_id: e, objeto: 'A', monto: 1_000_000 }, null);
    crearExperiencia(db, { empresa_id: e, objeto: 'B', monto: 2_000_000, participacion_pct: 50 }, null);
    crearExperiencia(db, { empresa_id: e, objeto: 'C', monto: 9_000_000, moneda: 'CNY' }, null);
    expect(facturacionDe(db, e)).toBe(2_000_000);
  });

  it('los años de un profesional no cuentan dos veces los periodos que se cruzan', () => {
    const db = abrirBase(':memory:');
    const p = crearProfesional(db, { nombres: 'Carla Cruz Rojas' }, null);
    crearExperiencia(db, { profesional_id: p, objeto: 'A', fecha_inicio: '2022-01-01', fecha_fin: '2022-12-31' }, null);
    crearExperiencia(db, { profesional_id: p, objeto: 'B', fecha_inicio: '2022-07-01', fecha_fin: '2023-06-30' }, null);
    crearExperiencia(db, { profesional_id: p, objeto: 'Sin fechas' }, null);
    expect(aniosDe(db, p)).toBeCloseTo(1.5, 1);
  });

  it('resume la lógica del postor: piso 90 %, experiencia exigida = VR y si alcanza', () => {
    const db = abrirBase(':memory:');
    const proc = procesoDe(db, 3_000_000);
    const a = crearEmpresa(db, { nombre: 'A' }, null);
    const b = crearEmpresa(db, { nombre: 'B' }, null);
    crearExperiencia(db, { empresa_id: a, objeto: 'x', monto: 2_000_000 }, null);
    crearExperiencia(db, { empresa_id: b, objeto: 'y', monto: 500_000 }, null);
    guardarCandidato(db, proc, a, 80, 'CONFIRMADO', null);
    let r = resumenPostor(db, proc);
    expect(r.piso).toBe(2_700_000);
    expect(r.exigida).toBe(3_000_000);
    expect(r.exigidaPorDefecto).toBe(true);
    expect(r.alcanza).toBe(false);
    expect(r.falta).toBe(1_000_000);
    guardarCandidato(db, proc, b, 20, 'POR_CONFIRMAR', null);
    db.prepare('UPDATE procesos SET experiencia_exigida = 2500000 WHERE id = ?').run(proc);
    r = resumenPostor(db, proc);
    expect(r.alcanza).toBe(true);
    guardarCandidato(db, proc, b, 20, 'DESCARTADO', null);
    expect(resumenPostor(db, proc).alcanza).toBe(false);
  });

  it('la semilla de las ofertas es coherente y se carga sin duplicar', () => {
    const s = JSON.parse(readFileSync(path.resolve('docs/repositorio_semilla.json'), 'utf8')) as Semilla;
    const claves = new Set([...s.empresas.map((e) => e.clave), ...s.profesionales.map((p) => p.clave)]);
    for (const x of s.experiencias) expect(claves.has((x.empresa ?? x.profesional)!)).toBe(true);
    for (const f of s.fuentes) writeFileSync(path.join(carpeta, f.archivo), '%PDF-1.4 prueba');
    const db = abrirBase(':memory:');
    const r = cargarSemilla(db, s, carpeta, null);
    expect(r.avisos).toEqual([]);
    expect(r.empresas).toBe(s.empresas.length);
    expect(r.experiencias).toBe(s.experiencias.length);
    const tongji = db.prepare("SELECT id FROM rep_empresas WHERE ruc = '99000037296'").get() as { id: string };
    expect(facturacionDe(db, tongji.id)).toBeCloseTo(5_704_106.39 + 15_466_543.88, 2);
    expect(listarDocumentos(db, { empresa: tongji.id }).every((d) => d.fuente_id && d.pagina_desde)).toBe(true);
    const otra = cargarSemilla(db, s, carpeta, null);
    expect(otra.documentos + otra.experiencias + otra.empresas).toBe(0);
  });
});
