import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { claveNomenclatura, resolverNomenclatura } from '@/core/cartera/ocds/resolver';
import { mapearOcds, recolectarDocumentos } from '@/core/cartera/ocds/mapper';
import { ClienteOcds, type OcdsCompiledRelease, type OcdsRecordResponse } from '@/core/cartera/ocds/client';

describe('normalización y resolución OCDS', () => {
  it('claveNomenclatura normaliza variantes con ceros y espacios', () => {
    const k1 = claveNomenclatura('CP N° 04-2026-CS-GR CUSCO-1');
    const k2 = claveNomenclatura('CP CON-SM-4-2026-CS- GR CUSCO-1');
    expect(k1).toBe('CP|4|2026|CS-GRCUSCO-1');
    expect(k2).toBe('CP|4|2026|CS-GRCUSCO-1');
    expect(k1).toBe(k2);
  });

  it('resolverNomenclatura encuentra coincidencia exacta', async () => {
    const clienteMock = {
      buscar: async (texto: string) => ({
        results: [
          {
            compiledRelease: {
              ocid: 'ocds-test-1',
              tender: { title: 'CP CON-SM-5-2026-CS-GRP-1' },
            },
          },
        ],
      }),
    } as unknown as ClienteOcds;

    const res = await resolverNomenclatura(clienteMock, 'CP CON-SM-5-2026-CS-GRP-1');
    expect(res).toEqual({
      ocid: 'ocds-test-1',
      metodo: 'EXACTO',
      titulo: 'CP CON-SM-5-2026-CS-GRP-1',
    });
  });

  it('resolverNomenclatura resuelve por clave normalizada si no es idéntica', async () => {
    const clienteMock = {
      buscar: async (texto: string) => {
        if (texto.includes('CUSCO')) {
          return {
            results: [
              {
                compiledRelease: {
                  ocid: 'ocds-cusco-4',
                  tender: { title: 'CP CON-SM-4-2026-CS- GR CUSCO-1' },
                },
              },
            ],
          };
        }
        return { results: [] };
      },
    } as unknown as ClienteOcds;

    const res = await resolverNomenclatura(clienteMock, 'CP N° 04-2026-CS-GR CUSCO-1');
    expect(res.ocid).toBe('ocds-cusco-4');
    expect(res.metodo).toBe('NORMALIZADO');
  });

  it('resolverNomenclatura reporta NO_ENCONTRADO con candidatos', async () => {
    const clienteMock = {
      buscar: async () => ({
        results: [
          { compiledRelease: { ocid: 'ocds-otro', tender: { title: 'OTRO-PROCESO-1' } } },
        ],
      }),
    } as unknown as ClienteOcds;

    const res = await resolverNomenclatura(clienteMock, 'INEXISTENTE-2026');
    expect(res.ocid).toBeNull();
    expect(res.metodo).toBe('NO_ENCONTRADO');
    expect(res.candidatos).toContain('OTRO-PROCESO-1');
  });

  it('con la misma nomenclatura convocada dos veces, resolverNomenclatura elige la más reciente', async () => {
    // GRL/UELS anuló su convocatoria de marzo y volvió a convocar en septiembre con la misma
    // nomenclatura; la API devolvía primero la de marzo.
    const titulo = 'CP CON-SM-1-2026-GRL/UELS/CS-1';
    const clienteMock = {
      buscar: async () => ({
        results: [
          { compiledRelease: { ocid: 'ocds-marzo', date: '2026-04-02', tender: { title: titulo, tenderPeriod: { startDate: '2026-03-06T00:00:00Z' } } } },
          { compiledRelease: { ocid: 'ocds-septiembre', date: '2026-11-20', tender: { title: titulo, tenderPeriod: { startDate: '2026-09-29T00:00:00Z' } } } },
          { compiledRelease: { ocid: 'ocds-marzo-bis', date: '2026-05-10', tender: { title: titulo, tenderPeriod: { startDate: '2026-03-06T00:00:00Z' } } } },
        ],
      }),
    } as unknown as ClienteOcds;

    const res = await resolverNomenclatura(clienteMock, titulo);
    expect(res.ocid).toBe('ocds-septiembre');
    expect(res.metodo).toBe('EXACTO');
  });
});

describe('mapeo de datos OCDS desde fixtures reales', () => {
  it('mapea correctamente campos e hitos de un proceso real', () => {
    const fixturePath = path.join(process.cwd(), 'tests', 'cartera', 'fixtures', 'ocds', 'CP-ABR-4-2025-GRA_C-1.json');
    const contenido = JSON.parse(readFileSync(fixturePath, 'utf8')) as OcdsRecordResponse;
    const compiled = contenido.records?.[0]?.compiledRelease;
    expect(compiled).toBeDefined();
    if (!compiled) return;

    const { datos, senales } = mapearOcds(compiled);

    expect(datos.fuente).toBe('SEACE');
    expect(datos.campos.entidad).toBe('GOBIERNO REGIONAL DE AMAZONAS SEDE CENTRAL');
    expect(datos.campos.valor_referencial).toBe(3856086.63);
    expect(datos.campos.moneda).toBe('PEN');
    expect(datos.campos.ocid).toBe('ocds-dgv273-seacev3-1200967');

    // Convocatoria debe estar presente
    const hitoConvocatoria = datos.hitos.find((h) => h.tipo === 'CONVOCATORIA');
    expect(hitoConvocatoria).toBeDefined();
    expect(hitoConvocatoria?.fecha).toBe('2026-04-01');

    // Consultas: no se publica como hito (fecha original sin prórrogas), solo como señal
    expect(datos.hitos.find((h) => h.tipo === 'CONSULTAS')).toBeUndefined();
    expect(senales.consultas_fin).toBe('2026-04-08');

    // Señales
    expect(senales.estados.length).toBeGreaterThan(0);
    expect(senales.documentos.length).toBeGreaterThan(0);
  });
});
