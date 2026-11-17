import { describe, expect, it } from 'vitest';
import { cuando, dia, diaDe, diaLargo, diaSinMes, fechaHora, relativo } from '@/core/formato/fecha';
import { conSeparadores, leerMonto, millones, monto } from '@/core/formato/dinero';

describe('fechas', () => {
  it('escribe los días sin que la zona horaria los mueva', () => {
    expect(dia('2026-11-17')).toBe('mar 17 nov');
    expect(dia('2026-01-01')).toBe('jue 1 ene');
    expect(diaSinMes('2026-11-17')).toBe('mar 17');
    expect(diaLargo('2026-11-17')).toBe('martes 17 de noviembre');
    // Una fecha con hora pegada detrás se lee igual: el día no cambia por la hora.
    expect(dia('2026-11-17T23:30:00Z')).toBe('mar 17 nov');
  });

  it('usa setiembre, como se escribe en los documentos del Estado peruano', () => {
    expect(diaLargo('2026-09-04')).toBe('viernes 4 de setiembre');
    expect(dia('2026-09-04')).toBe('vie 4 set');
  });

  it('dice lo vacío sin inventar una fecha', () => {
    expect(dia(null)).toBe('—');
    expect(dia('')).toBe('—');
    expect(diaLargo(undefined, 'sin fecha')).toBe('sin fecha');
    expect(fechaHora('no es una fecha')).toBe('—');
  });

  it('cuenta la distancia en palabras', () => {
    expect(relativo('2026-11-17', '2026-11-17')).toBe('hoy');
    expect(relativo('2026-11-18', '2026-11-17')).toBe('mañana');
    expect(relativo('2026-11-20', '2026-11-17')).toBe('en 3 días');
    expect(relativo('2026-11-16', '2026-11-17')).toBe('ayer');
    expect(relativo('2026-11-15', '2026-11-17')).toBe('hace 2 días');
    expect(cuando('2026-11-17', '2026-11-17')).toBe('hoy');
    expect(cuando('2026-11-27', '2026-11-17')).toBe('vie 27 nov');
  });

  it('el día de Lima de un instante, que es el que ve el equipo', () => {
    expect(diaDe('2026-11-17T04:30:00Z')).toBe('2026-11-16'); // 23:30 del 16 en Lima
    expect(diaDe('2026-11-17T13:06:00Z')).toBe('2026-11-17');
  });
});

describe('dinero', () => {
  it('separa los miles para que un dígito de más se vea', () => {
    expect(monto(2400316.52)).toBe('S/ 2,400,317');
    expect(monto(950)).toBe('S/ 950');
    expect(monto(1234567, 'USD')).toBe('US$ 1,234,567');
  });

  it('resume en millones solo cuando los hay', () => {
    expect(millones(2400316.52)).toBe('S/ 2.4 M');
    expect(millones(39280000)).toBe('S/ 39.3 M');
    expect(millones(257094000)).toBe('S/ 257.1 M');
    expect(millones(950000)).toBe('S/ 950,000');
    expect(millones(null)).toBe('—');
  });

  it('lee lo que el usuario escribe, con separadores o sin ellos', () => {
    expect(leerMonto('2,400,316.52')).toBe(2400316.52);
    expect(leerMonto('S/ 2400316')).toBe(2400316);
    expect(leerMonto('')).toBeNull();
    expect(leerMonto('   ')).toBeNull();
  });

  it('va poniendo los separadores mientras se escribe', () => {
    expect(conSeparadores('2400316')).toBe('2,400,316');
    expect(conSeparadores('2400316.5')).toBe('2,400,316.5');
    expect(conSeparadores('')).toBe('');
  });
});
