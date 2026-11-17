import { describe, it, expect } from 'vitest';
import { abrirBase } from '@/lib/db';
import { crearOportunidad } from '@/core/postulaciones/db/repo';
import { postularOportunidad } from '@/core/postulaciones/engine/oportunidades';

describe('licitación registrada a mano que pasa por Oportunidades', () => {
  it('al postular aplica el cronograma, el cliente y las bases al proceso', () => {
    const db = abrirBase(':memory:');
    db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES ('u1', 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run();
    const o = crearOportunidad(db, { ocid: 'MANUAL-1', nomenclatura: 'CP-MAN-1-2026', objeto: 'Obra de prueba', linea_sugerida: 'Colegios', presentacion: '2026-12-01' }, '2026-11-10T10:00:00.000Z')!;
    db.prepare('UPDATE oportunidades SET manual = ? WHERE id = ?').run(
      JSON.stringify({ origen: 'MANUAL', cronograma: { PRESENTACION: '2026-12-01', BUENA_PRO: '2026-12-05', CONSULTAS: null }, cliente: 'Cliente X', enlace_bases: 'https://x.pe' }),
      o.id,
    );
    const procesoId = postularOportunidad(db, o.id, 'u1');
    const p = db.prepare('SELECT origen, cliente, enlace_bases, decision FROM procesos WHERE id = ?').get(procesoId) as Record<string, string>;
    expect(p).toMatchObject({ origen: 'MANUAL', cliente: 'Cliente X', enlace_bases: 'https://x.pe', decision: 'PARTICIPAR' });
    const hitos = db.prepare('SELECT tipo, fecha FROM hitos WHERE proceso_id = ? ORDER BY tipo').all(procesoId);
    expect(hitos).toEqual([{ tipo: 'BUENA_PRO', fecha: '2026-12-05' }, { tipo: 'PRESENTACION', fecha: '2026-12-01' }]);
  });
});
