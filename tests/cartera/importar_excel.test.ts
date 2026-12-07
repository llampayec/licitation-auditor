import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { abrirBase } from '@/lib/db';
import { cronogramaDe, importarFilas, type FilaExcel } from '@/core/cartera/importar_excel';

const filas = JSON.parse(readFileSync('docs/cartera_excel.json', 'utf8')) as FilaExcel[];

describe('importación del Excel de cartera', () => {
  it('lee el cronograma emparejando etiquetas y fechas', () => {
    const c = cronogramaDe({
      cronograma: '(Fecha Convocado)  (Formulación de consultas y observ)\n(Fecha a Integrar Base)\n(Fecha Integrado Base)\n(Fecha de presentación de Oferta)\n(Fecha de Buena Pro)\n(Fecha de contrato)',
      fechas: '10/04/2026\n11/04/2026 al 22/04/2026\n02/06/2026\nNO SE INTEGRA\n15/06/2026\n16/06/2026\n*ESPERA RESULTADOS*',
    });
    expect(c.hitos.find((h) => h.tipo === 'PRESENTACION')?.fecha).toBe('2026-06-15');
    expect(c.hitos.find((h) => h.tipo === 'CONSULTAS')?.fecha).toBe('2026-04-22');
    expect(c.notas).toEqual(['ESPERA RESULTADOS']);
  });

  it('carga todas las convocatorias con valor, experiencia y socios, y no duplica al repetir', () => {
    const db = abrirBase(':memory:');
    const r = importarFilas(db, filas, 'prueba', '2026-11-16');
    expect(r.creadas).toBeGreaterThan(90);
    const conValor = db.prepare('SELECT COUNT(*) AS n FROM procesos WHERE valor_referencial > 0').get() as { n: number };
    expect(conValor.n).toBeGreaterThan(80);
    expect((db.prepare('SELECT COUNT(*) AS n FROM candidatos_postor').get() as { n: number }).n).toBeGreaterThan(20);
    const otra = importarFilas(db, filas, 'prueba', '2026-11-16');
    expect(otra.creadas).toBe(0);
    expect(otra.socios).toBe(0);
  });

  it('al volver a importar actualiza las fechas del Excel y respeta las del SEACE y las decisiones tomadas aquí', () => {
    const db = abrirBase(':memory:');
    const base: FilaExcel = { ...filas.find((f) => f.nomenclatura && /Fecha de presentaci/i.test(f.cronograma))!, socios: [], notasSocio: [], observaciones: [] };
    const conFechas = (pres: string, nota = '') => ({
      ...base,
      cronograma: '(Fecha de presentación de Oferta)\n(Fecha de Buena Pro)',
      fechas: `${pres.split('-').reverse().join('/')}\n30/12/2026${nota ? `\n*${nota}*` : ''}`,
    });
    importarFilas(db, [conFechas('2026-11-20')], 'prueba', '2026-11-16');
    const id = (db.prepare('SELECT id FROM procesos').get() as { id: string }).id;
    const pres = () => (db.prepare(`SELECT fecha FROM hitos WHERE proceso_id = ? AND tipo = 'PRESENTACION'`).get(id) as { fecha: string }).fecha;

    // La fecha venía del Excel: el Excel nuevo la cambia.
    let r = importarFilas(db, [conFechas('2026-11-24', 'PRÓXIMO A PRESENTAR')], 'prueba', '2026-11-16');
    expect(pres()).toBe('2026-11-24');
    expect(r.fechasCambiadas).toBe(1);
    expect(r.estadosCambiados).toBe(1);
    expect((db.prepare('SELECT decision FROM procesos WHERE id = ?').get(id) as { decision: string }).decision).toBe('PARTICIPAR');

    // Si la pasada sin GBO la había cerrado, la nota del Excel la vuelve a abrir, como «Preparar propuesta» en la ficha.
    db.prepare(`UPDATE procesos SET decision = 'POR_REVISAR', cerrado_en = '2026-11-10' WHERE id = ?`).run(id);
    r = importarFilas(db, [conFechas('2026-11-24', 'PRÓXIMO A PRESENTAR')], 'prueba', '2026-11-16');
    expect(db.prepare('SELECT decision, cerrado_en FROM procesos WHERE id = ?').get(id)).toEqual({ decision: 'PARTICIPAR', cerrado_en: null });

    // Leída del SEACE: se mantiene y queda el aviso.
    db.prepare(`UPDATE hitos SET fuente = 'FICHA_SEACE', estado_dato = 'CONFIRMADO' WHERE proceso_id = ? AND tipo = 'PRESENTACION'`).run(id);
    r = importarFilas(db, [conFechas('2026-11-27')], 'prueba', '2026-11-16');
    expect(pres()).toBe('2026-11-24');
    expect(r.avisos).toHaveLength(1);
  });
});
