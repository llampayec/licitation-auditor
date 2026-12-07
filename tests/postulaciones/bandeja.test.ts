import { describe, it, expect, beforeEach } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { bandejaOportunidades, contarBandeja } from '@/core/postulaciones/db/consultas';
import { crearOportunidad } from '@/core/postulaciones/db/repo';

let db: DB;
const usuario = 'u-monica';

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(usuario);
});

describe('bandeja', () => {
  /** Por defecto, radar principal: fuera de Lima y más de S/ 900 mil. */
  function oportunidad(ocid: string, x: { presentacion?: string | null; monto?: number | null; region?: string } = {}) {
    return crearOportunidad(
      db,
      {
        ocid,
        nomenclatura: `CP CON-SM-${ocid}-2026-X-1`,
        objeto: 'SUPERVISION DE LA OBRA DEL HOSPITAL',
        tipo: 'Concurso Público para Consultoría',
        presentacion: x.presentacion ?? null,
        region: x.region ?? 'PUNO',
        valor_referencial: x.monto === undefined ? 2_000_000 : x.monto,
        linea_sugerida: 'HOSPITALES',
        criterio_id: 1,
      },
      '2026-11-09T12:00:00.000Z',
    )!;
  }

  it('separa lo pendiente de lo decidido y cuenta cada estado', () => {
    oportunidad('1', { presentacion: '2026-11-30' });
    const b = oportunidad('2');
    // Un descarte en la bandeja de antes de la cartera única: ya no se puede hacer, pero el registro queda.
    db.prepare(`UPDATE oportunidades SET estado = 'DESCARTADA', motivo_descarte = 'Plazo insuficiente', decidida_en = ?, decidida_por = ? WHERE id = ?`).run(
      '2026-11-09T15:00:00.000Z',
      usuario,
      b.id,
    );
    expect(bandejaOportunidades(db).map((o) => o.ocid)).toEqual(['1']);
    const decididas = bandejaOportunidades(db, { estado: 'decididas' });
    expect(decididas).toHaveLength(1);
    expect(decididas[0]!.motivo_descarte).toBe('Plazo insuficiente');
    expect(decididas[0]!.decidida_por_nombre).toBe('Mónica');
    expect(decididas[0]!.criterio_nombre).toContain('Consultoría de obra');
    expect(contarBandeja(db)).toMatchObject({ nuevas: 1, enCartera: 0, descartadas: 1, total: 1 });
  });

  it('primero siempre el monto mayor; sin monto, al final (decisión de Willy, 6/12)', () => {
    oportunidad('chica-lima', { monto: 97_500, region: 'LIMA' }); // Lima: radar principal con cualquier monto
    oportunidad('grande', { monto: 9_600_000, presentacion: '2026-12-30' });
    oportunidad('mediana', { monto: 1_500_000, presentacion: '2026-11-12' });
    expect(bandejaOportunidades(db).map((o) => o.ocid)).toEqual(['grande', 'mediana', 'chica-lima']);
  });

  it('cada fila sin decidir cae en una sola vista, y las cuentas suman todo', () => {
    oportunidad('principal');
    oportunidad('complementaria', { monto: 450_000 });
    oportunidad('de-75-mil', { monto: 75_000 });
    oportunidad('sin-monto', { monto: null });
    const cerrada = oportunidad('cerrada');
    db.prepare("UPDATE oportunidades SET senal_cierre = 'BUENA_PRO', vigencia = 'CERRADA' WHERE id = ?").run(cerrada.id);
    const vista = (v: string) => bandejaOportunidades(db, { vista: v }).map((o) => o.ocid);
    expect(vista('radar')).toEqual(['principal']);
    expect(vista('complementario')).toEqual(['complementaria']);
    expect(vista('menores')).toEqual(['de-75-mil']);
    expect(vista('sin_dato')).toEqual(['sin-monto']);
    expect(vista('cerradas')).toEqual(['cerrada']);
    const c = contarBandeja(db);
    expect(c.vistas).toEqual({ radar: 1, complementario: 1, sin_dato: 1, menores: 1, cerradas: 1 });
    expect(Object.values(c.vistas).reduce((a, b) => a + b, 0)).toBe(c.nuevas);
  });

  it('filtra por tipo y sector, y pagina de 50 en 50', () => {
    for (let i = 0; i < 52; i++) oportunidad(`c${i}`, { monto: 1_000_000 + i });
    crearOportunidad(db, { ocid: 'obra', objeto: 'MEJORAMIENTO DE LA CARRETERA', categoria: 'works', region: 'PUNO', valor_referencial: 50_000_000 }, '2026-11-09T12:00:00.000Z');
    expect(bandejaOportunidades(db)).toHaveLength(50);
    expect(bandejaOportunidades(db)[0]!.ocid).toBe('obra');
    expect(bandejaOportunidades(db, { pagina: '2' }).map((o) => o.ocid)).toEqual(['c2', 'c1', 'c0']); // 53 filas: 50 y 3
    expect(bandejaOportunidades(db, { rol: 'EJECUCION' }).map((o) => o.ocid)).toEqual(['obra']);
    expect(bandejaOportunidades(db, { sector: 'CARRETERAS Y TRANSPORTE' }).map((o) => o.ocid)).toEqual(['obra']);
    expect(contarBandeja(db, { rol: 'CONSULTORIA' })).toMatchObject({ roles: { CONSULTORIA: 52, EJECUCION: 1, OTRO: 0 }, total: 52 });
  });
});
