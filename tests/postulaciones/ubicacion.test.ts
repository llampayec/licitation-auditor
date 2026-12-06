import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  departamentoDeConvocante,
  lugarDeConvocante,
  normalizarLugar,
} from '@/core/postulaciones/engine/ubicacion';
import type { OcdsCompiledRelease } from '@/core/cartera/ocds/client';

const FIXTURES = path.join(process.cwd(), 'tests/cartera/fixtures/ocds');
const registro = (archivo: string): OcdsCompiledRelease =>
  JSON.parse(readFileSync(path.join(FIXTURES, archivo), 'utf8')).records[0].compiledRelease;

/** Una municipalidad distrital: los tres niveles son distintos y es donde se ve el enredo. */
const HUACLLAN = {
  ocid: 'x',
  parties: [
    { roles: ['tenderer'], name: 'Un postor' },
    {
      roles: ['buyer', 'procuringEntity'],
      name: 'MUNICIPALIDAD DISTRITAL DE HUACLLAN',
      address: { locality: 'HUACLLAN', region: 'AIJA', department: 'ANCASH', countryName: 'PERU' },
    },
  ],
} as OcdsCompiledRelease;

describe('de dónde es una convocatoria', () => {
  it('el departamento sale de department, no del campo llamado region', () => {
    // En el OCDS del OECE «region» es la provincia. Si esto devolviera AIJA, el umbral de GBO
    // dejaría fuera de Lima a cualquier municipalidad de Huaura o Cañete.
    expect(departamentoDeConvocante(HUACLLAN)).toBe('ANCASH');
  });

  it('separa los tres niveles en su sitio', () => {
    expect(lugarDeConvocante(HUACLLAN)).toEqual({
      departamento: 'ANCASH',
      provincia: 'AIJA',
      distrito: 'HUACLLAN',
    });
  });

  it('toma la parte que convoca, no el primer elemento del arreglo', () => {
    // El registro real trae la convocante primero y detrás ciento cincuenta postores sin dirección.
    expect(departamentoDeConvocante(registro('CP_CON-SM-9-2026-MTC_21-1.json'))).toBe('LIMA');
  });

  it('elige por rol aunque la convocante venga al final', () => {
    const c = {
      ocid: 'x',
      parties: [
        { roles: ['tenderer'], name: 'Un postor' },
        { roles: ['supplier'], name: 'Otro', address: { department: 'PIURA' } },
        { roles: ['buyer', 'procuringEntity'], address: { department: 'Áncash' } },
      ],
    } as OcdsCompiledRelease;
    expect(departamentoDeConvocante(c)).toBe('ANCASH');
  });

  it('acepta buyer cuando no hay procuringEntity', () => {
    const c = { ocid: 'x', parties: [{ roles: ['buyer'], address: { department: 'CUSCO' } }] } as OcdsCompiledRelease;
    expect(departamentoDeConvocante(c)).toBe('CUSCO');
  });

  it('antes nulo que una provincia haciéndose pasar por departamento', () => {
    const soloProvincia = {
      ocid: 'x',
      parties: [{ roles: ['procuringEntity'], address: { region: 'CELENDIN', locality: 'CORTEGANA' } }],
    } as OcdsCompiledRelease;
    expect(departamentoDeConvocante(soloProvincia)).toBeNull();
    expect(lugarDeConvocante(soloProvincia).provincia).toBe('CELENDIN');
  });

  it('no inventa nada cuando el registro no trae partes', () => {
    expect(departamentoDeConvocante({ ocid: 'x', parties: [] } as OcdsCompiledRelease)).toBeNull();
    expect(departamentoDeConvocante({ ocid: 'x' } as OcdsCompiledRelease)).toBeNull();
    const sinDireccion = { ocid: 'x', parties: [{ roles: ['procuringEntity'] }] } as OcdsCompiledRelease;
    expect(departamentoDeConvocante(sinDireccion)).toBeNull();
  });

  it('normaliza tildes, espacios y mayúsculas', () => {
    expect(normalizarLugar('  Áncash ')).toBe('ANCASH');
    expect(normalizarLugar('madre  de   dios')).toBe('MADRE DE DIOS');
    expect(normalizarLugar('')).toBeNull();
    expect(normalizarLugar(null)).toBeNull();
  });
});
