/**
 * Feriados nacionales del Perú (Ley 30030 y modificatorias, incluidos 7 de junio y 23 de julio).
 * Es la carga inicial de `configuracion.feriados`; desde ahí la mantiene el administrador.
 * Los días no laborables que el Gobierno declare para el sector público se agregan en la
 * pantalla de configuración cuando se publique el decreto.
 */
export interface Feriado {
  fecha: string; // AAAA-MM-DD
  nombre: string;
}

const fijos: [string, string][] = [
  ['01-01', 'Año Nuevo'],
  ['05-01', 'Día del Trabajo'],
  ['06-07', 'Batalla de Arica y Día de la Bandera'],
  ['06-29', 'San Pedro y San Pablo'],
  ['07-23', 'Día de la Fuerza Aérea del Perú'],
  ['07-28', 'Fiestas Patrias'],
  ['07-29', 'Fiestas Patrias'],
  ['08-06', 'Batalla de Junín'],
  ['08-30', 'Santa Rosa de Lima'],
  ['10-08', 'Combate de Angamos'],
  ['11-01', 'Día de Todos los Santos'],
  ['12-08', 'Inmaculada Concepción'],
  ['12-09', 'Batalla de Ayacucho'],
  ['12-25', 'Navidad'],
];

const semanaSanta: Record<number, [string, string]> = {
  2026: ['04-02', '04-03'],
  2027: ['03-25', '03-26'],
  2028: ['04-13', '04-14'],
};

export const FERIADOS_NACIONALES: Feriado[] = [2026, 2027, 2028]
  .flatMap((anio) => [
    ...fijos.map(([md, nombre]) => ({ fecha: `${anio}-${md}`, nombre })),
    { fecha: `${anio}-${semanaSanta[anio]![0]}`, nombre: 'Jueves Santo' },
    { fecha: `${anio}-${semanaSanta[anio]![1]}`, nombre: 'Viernes Santo' },
  ])
  .sort((a, b) => a.fecha.localeCompare(b.fecha));
