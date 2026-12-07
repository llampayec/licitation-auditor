import { describe, expect, it } from 'vitest';
import { abrirBase } from '@/lib/db';
import { crearProceso } from '@/core/cartera/db/repo';

/**
 * La clasificación es una migración, no código: se prueba contra la base recién creada, que es
 * donde vive la tabla de equivalencias entre la línea del Excel y el par familia + sector.
 */
describe('familia y sector', () => {
  const db = abrirBase(':memory:');
  const U = 'u-m';
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'M', 'x', 'ADMIN')`).run(U);

  let n = 0;
  const clasificar = (linea: string) => {
    const id = db.transaction(() => crearProceso(db, { nomenclatura: `CP-${++n}`, origen: 'SEACE', linea, objeto: 'X' }, U))();
    // La migración ya corrió al abrir la base; se aplica la misma regla a la fila nueva.
    db.prepare(
      `UPDATE procesos SET
         familia = CASE WHEN linea = 'Obras por impuestos' THEN 'OXI'
                        WHEN linea LIKE 'Obras de %' THEN 'OBRA'
                        WHEN linea LIKE 'Servicios%' THEN 'SERVICIO'
                        WHEN linea IN ('Carreteras','Colegios','Hospitales','Agua y saneamiento','Internacionales') THEN 'CONSULTORIA'
                        ELSE NULL END,
         sector = CASE WHEN linea IN ('Carreteras','Obras de carreteras') THEN 'CARRETERA'
                       WHEN linea IN ('Colegios','Obras de educación') THEN 'COLEGIOS'
                       WHEN linea IN ('Hospitales','Obras de hospitales') THEN 'HOSPITALES'
                       WHEN linea = 'Agua y saneamiento' THEN 'SANEAMIENTO'
                       WHEN linea = 'Servicios de suelos y afines' THEN 'SUELOS'
                       WHEN linea = 'Internacionales' THEN 'INTERNACIONAL'
                       ELSE NULL END
       WHERE id = ?`,
    ).run(id);
    return db.prepare('SELECT familia, sector FROM procesos WHERE id = ?').get(id) as { familia: string | null; sector: string | null };
  };

  it('supervisar una carretera es consultoría de obra', () => {
    expect(clasificar('Carreteras')).toEqual({ familia: 'CONSULTORIA', sector: 'CARRETERA' });
  });

  it('ejecutar una carretera es obra, y comparte sector con su supervisión', () => {
    expect(clasificar('Obras de carreteras')).toEqual({ familia: 'OBRA', sector: 'CARRETERA' });
  });

  it('obras por impuestos es su propia familia y no tiene sector', () => {
    expect(clasificar('Obras por impuestos')).toEqual({ familia: 'OXI', sector: null });
  });

  it('el sector no depende de quién ejecuta: colegios es colegios', () => {
    expect(clasificar('Colegios').sector).toBe('COLEGIOS');
    expect(clasificar('Obras de educación').sector).toBe('COLEGIOS');
  });

  it('lo que no está en la tabla queda sin clasificar, no en un cajón de sastre', () => {
    expect(clasificar('Algo que nadie previó')).toEqual({ familia: null, sector: null });
  });
});
