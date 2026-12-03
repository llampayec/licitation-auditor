import { describe, expect, it, beforeEach } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import {
  buscarEnFuentesWeb,
  fuentesActivas,
  identificador,
  textoDePagina,
  vigentes,
  type Convocatoria,
  type Lector,
} from '@/core/postulaciones/engine/fuentesWeb';

let db: DB;
beforeEach(() => {
  db = abrirBase(':memory:');
});

/** Deja un solo portal activo: con nueve, un lector de mentira contesta lo mismo nueve veces. */
const unSoloPortal = () => db.prepare('UPDATE fuentes_web SET activo = 0 WHERE id > 1').run();

const conv = (x: Partial<Convocatoria> = {}): Convocatoria => ({
  codigo: 'RFI/2026/63693',
  entidad: 'UNOPS',
  objeto: 'Supervisión de la recuperación de la Central Hidroeléctrica Restitución, Mantaro',
  monto: null,
  moneda: null,
  publicada: null,
  presentacion: null,
  region: null,
  enlace: 'https://www.ungm.org/Public/Notice/63693',
  ...x,
});

/** Un lector de mentira: ni red ni modelo. */
const lector = (texto: string, salida: Convocatoria[]): Lector => ({
  traer: async () => texto,
  extraer: async () => ({ convocatorias: salida }),
});

describe('los portales que no publican en el SEACE', () => {
  it('la migración deja sembrados los portales del prompt de GBO', () => {
    const fs = fuentesActivas(db);
    expect(fs.length).toBeGreaterThanOrEqual(9);
    const clases = new Set(fs.map((f) => f.clase));
    for (const c of ['OXI', 'MULTILATERAL', 'PROGRAMA']) expect(clases).toContain(c);
    for (const f of fs) expect(f.url).toMatch(/^https?:\/\//);
  });

  it('del HTML se queda con el texto y descarta guiones y estilos', () => {
    const t = textoDePagina('<style>p{color:red}</style><div>Aviso <b>UNOPS</b></div><script>x()</script><!-- nota -->');
    expect(t).toContain('Aviso');
    expect(t).toContain('UNOPS');
    expect(t).not.toContain('color:red');
    expect(t).not.toContain('x()');
    expect(t).not.toContain('nota');
  });

  it('corta el texto para no gastar la ventana del modelo', () => {
    expect(textoDePagina('<p>' + 'a'.repeat(100_000) + '</p>', 500).length).toBe(500);
  });

  // No saber cuándo vence no es haber vencido: el prompt manda dejarlo en «por confirmar».
  it('descarta lo vencido y conserva lo que no declara fecha', () => {
    const cs = [conv({ presentacion: '2026-11-01' }), conv({ presentacion: '2026-12-20' }), conv({ presentacion: null })];
    expect(vigentes(cs, '2026-12-03')).toHaveLength(2);
  });

  // El mismo aviso difundido por dos portales es un solo proceso. Si el portal entrara en la
  // llave, entraría una vez por portal, que es lo que pasaba antes.
  it('el mismo aviso da el mismo identificador aunque cambie el texto alrededor', () => {
    const a = identificador(conv());
    const b = identificador(conv({ objeto: conv().objeto + ' — segunda publicación' }));
    expect(a).toBe(b);
  });

  it('guarda lo leído como oportunidad, con su portal y su enlace', async () => {
    unSoloPortal();
    const r = await buscarEnFuentesWeb(db, lector('<p>avisos</p>', [conv()]), { ahora: '2026-12-03T12:00:00.000Z' });
    expect(r.nuevas).toBe(1);
    const o = db.prepare('SELECT fuente, url, objeto, tipo FROM oportunidades').get() as Record<string, string>;
    expect(o.url).toBe('https://www.ungm.org/Public/Notice/63693');
    expect(o.objeto).toContain('Restitución');
    expect(['OXI', 'MULTILATERAL', 'PROGRAMA', 'REGULADOR']).toContain(o.fuente);
  });

  it('no repite el mismo aviso en dos corridas', async () => {
    const l = lector('<p>avisos</p>', [conv()]);
    const a = await buscarEnFuentesWeb(db, l, { ahora: '2026-12-03T12:00:00.000Z' });
    const b = await buscarEnFuentesWeb(db, l, { ahora: '2026-12-04T12:00:00.000Z' });
    expect(a.nuevas).toBeGreaterThan(0);
    expect(b.nuevas).toBe(0);
  });

  // Nueve portales y uno caído no puede costar los otros ocho.
  it('un portal que falla queda anotado y no detiene a los demás', async () => {
    let primera = true;
    const caprichoso: Lector = {
      traer: async () => {
        if (primera) { primera = false; throw new Error('el portal respondió 503'); }
        return '<p>avisos</p>';
      },
      extraer: async () => ({ convocatorias: [conv()] }),
    };
    db.prepare('UPDATE fuentes_web SET activo = 0 WHERE id > 2').run();
    const r = await buscarEnFuentesWeb(db, caprichoso, { ahora: '2026-12-03T12:00:00.000Z' });
    expect(r.por_fuente.filter((f) => f.error)).toHaveLength(1);
    expect(r.nuevas).toBe(1);
    const fila = db.prepare('SELECT ultimo_error FROM fuentes_web WHERE ultimo_error IS NOT NULL').get() as { ultimo_error: string };
    expect(fila.ultimo_error).toContain('503');
  });

  it('una página sin convocatorias es una respuesta válida, no un error', async () => {
    const r = await buscarEnFuentesWeb(db, lector('<p>nada por aquí</p>', []), { ahora: '2026-12-03T12:00:00.000Z' });
    expect(r.nuevas).toBe(0);
    expect(r.por_fuente.every((f) => !f.error)).toBe(true);
  });
});
