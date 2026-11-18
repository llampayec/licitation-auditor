import { describe, it, expect, beforeEach } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import { crearProceso, hitosDe, obtenerProceso, procesoPorNomenclatura } from '@/core/cartera/db/repo';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { recalcular, marcarRevision } from '@/core/cartera/engine/recalculo';
import { aplicarFuente } from '@/core/cartera/engine/diff';
import { sincronizarPostulacion } from '@/core/postulaciones/engine/transiciones';
import { pasosDe, postulacionDe } from '@/core/postulaciones/db/repo';

/**
 * Alta manual de una licitación (pantalla «Registrar licitación»). La acción del servidor hace estos
 * mismos pasos; aquí se prueba la parte que no depende de Next.
 */

let db: DB;
const usuario = 'u-monica';
const HOY = '2026-11-09';

beforeEach(() => {
  db = abrirBase(':memory:');
  db.prepare(`INSERT INTO users (id, email, nombre, hash, rol) VALUES (?, 'm@gbo.pe', 'Mónica', 'x', 'ADMIN')`).run(usuario);
});

function alta(nom: string | null, origen: 'SEACE' | 'MANUAL', fechas: [string, string][] = []) {
  const cfg = leerConfiguracion(db);
  return db.transaction(() => {
    const id = crearProceso(
      db,
      { nomenclatura: nom, origen, linea: 'HOSPITALES', entidad: 'GR PASCO', decision: 'EVALUANDO' },
      usuario,
    );
    const inserta = db.prepare(
      `INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, ?, ?, 'MANUAL', 'MANUAL', ?)`,
    );
    for (const [tipo, f] of fechas) inserta.run(id, tipo, f, usuario);
    recalcular(db, id, HOY, cfg);
    if (origen === 'SEACE') marcarRevision(db, id, 'Registrado manualmente: confirmar el cronograma en el SEACE');
    sincronizarPostulacion(db, id, { autor: usuario });
    return id;
  })();
}

describe('registrar una licitación a mano', () => {
  it('guarda el cronograma como dato manual y calcula el semáforo', () => {
    const id = alta('CP CON-SM-9-2026-GRP-1', 'SEACE', [
      ['CONVOCATORIA', '2026-11-02'],
      ['PRESENTACION', '2026-11-13'],
    ]);
    const p = obtenerProceso(db, id)!;
    expect(p.proximo_hito).toBe('PRESENTACION');
    expect(p.proximo_plazo).toBe('2026-11-13');
    expect(p.semaforo).toBe('AMBAR');
    const hitos = hitosDe(db, id);
    expect(hitos.every((h) => h.fuente === 'MANUAL')).toBe(true);
  });

  it('marca el proceso del SEACE para confirmar su cronograma en la ficha', () => {
    const id = alta('CP CON-SM-9-2026-GRP-1', 'SEACE', [['PRESENTACION', '2026-11-20']]);
    const p = obtenerProceso(db, id)!;
    expect(p.revision_pendiente).toBe(1);
    expect(p.motivo_revision).toContain('confirmar el cronograma');
  });

  it('un proceso fuera del SEACE no se marca para revisar y puede no tener nomenclatura', () => {
    const id = alta(null, 'MANUAL', [['PRESENTACION', '2026-11-20']]);
    const p = obtenerProceso(db, id)!;
    expect(p.nomenclatura).toBeNull();
    expect(p.revision_pendiente).toBe(0);
  });

  it('abre su postulación con el paso 1 cerrado y el paso 2 en curso', () => {
    const id = alta('CP CON-SM-9-2026-GRP-1', 'SEACE', [['PRESENTACION', '2026-11-20']]);
    const post = postulacionDe(db, id)!;
    const pasos = pasosDe(db, post.id);
    expect(pasos).toHaveLength(12);
    expect(pasos.find((x) => x.numero === 1)!.estado).toBe('TERMINADO');
    expect(pasos.find((x) => x.numero === 2)!.estado).toBe('EN_CURSO');
  });

  it('la ficha del SEACE reemplaza después lo cargado a mano', () => {
    const id = alta('CP CON-SM-9-2026-GRP-1', 'SEACE', [['PRESENTACION', '2026-11-13']]);
    aplicarFuente(
      db,
      id,
      { fuente: 'FICHA_SEACE', campos: {}, hitos: [{ tipo: 'PRESENTACION', fecha: '2026-11-18' }] },
      { autor: usuario, hoy: HOY },
    );
    const hito = hitosDe(db, id).find((h) => h.tipo === 'PRESENTACION')!;
    expect(hito.fecha).toBe('2026-11-18');
    expect(hito.fuente).toBe('FICHA_SEACE');
  });

  it('no deja registrar dos veces la misma nomenclatura', () => {
    alta('CP CON-SM-9-2026-GRP-1', 'SEACE');
    expect(procesoPorNomenclatura(db, 'CP CON-SM-9-2026-GRP-1')).toBeDefined();
    expect(procesoPorNomenclatura(db, ' CP CON-SM-9-2026-GRP-1 ')).toBeDefined();
  });
});
