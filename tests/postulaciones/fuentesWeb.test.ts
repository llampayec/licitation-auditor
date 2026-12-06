import { describe, expect, it, beforeEach } from 'vitest';
import { abrirBase, type DB } from '@/lib/db';
import {
  buscarEnFuentesWeb,
  fuentesActivas,
  identificador,
  enTrozos,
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
const soloPrimeros = (cuantos: number) =>
  db
    .prepare(
      `UPDATE fuentes_web SET estado = 'SIN_UTILIDAD'
        WHERE id NOT IN (SELECT id FROM fuentes_web WHERE estado = 'ACTIVA' ORDER BY id LIMIT ?)`,
    )
    .run(cuantos);
const unSoloPortal = () => soloPrimeros(1);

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

/** Devuelve la misma convocatoria en cada trozo, para comprobar que no se duplica. */
const lectorRepetido = (texto: string, salida: Convocatoria[]): Lector => ({
  traer: async () => texto,
  extraer: async () => ({ convocatorias: salida }),
});

describe('los portales que no publican en el SEACE', () => {
  // Cada fila dice por qué está donde está: una fuente en cero sin explicación es
  // indistinguible de una que nadie revisó.
  it('toda fuente que no está activa dice por qué', () => {
    const filas = db.prepare('SELECT nombre, estado, nota FROM fuentes_web').all() as {
      nombre: string; estado: string; nota: string | null;
    }[];
    const estados = ['ACTIVA', 'CAIDA_ORIGEN', 'BLOQUEADA_POR_DISENO', 'SIN_UTILIDAD', 'PENDIENTE_DECISION'];
    for (const f of filas) {
      expect(estados, `${f.nombre} tiene un estado desconocido`).toContain(f.estado);
      if (f.estado !== 'ACTIVA') expect(f.nota?.length ?? 0, `${f.nombre} no explica su estado`).toBeGreaterThan(40);
    }
  });

  // Las fuentes vienen de migraciones, no de inserciones a mano en una base: si no, funcionan
  // en la máquina de quien las escribió y no existen en el servidor.
  it('la migración deja sembradas las fuentes activas, OxI incluidas', () => {
    const fs = fuentesActivas(db);
    expect(fs.length).toBeGreaterThanOrEqual(5);
    const clases = new Set(fs.map((f) => f.clase));
    for (const c of ['OXI', 'MULTILATERAL']) expect(clases).toContain(c);
    expect(fs.filter((f) => f.clase === 'OXI').length).toBeGreaterThanOrEqual(3);
    for (const f of fs) expect(f.url).toMatch(/^https?:\/\//);
  });

  it('las fuentes con adaptador leen datos; las demás, páginas', () => {
    const fs = fuentesActivas(db);
    for (const f of fs.filter((x) => x.clase === 'MULTILATERAL')) expect(f.adaptador).not.toBe('PAGINA');
    for (const f of fs.filter((x) => x.clase === 'OXI')) expect(f.adaptador).toBe('PAGINA');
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

  it('conserva el enlace de los títulos largos y no el de los botones del menú', () => {
    const t = textoDePagina(
      '<a href="/inicio">Inicio</a><a href="/institucion/munirioja/informes-publicaciones/8762768">Convocatoria del proceso de selección N° 001-2026-MPR/OXI</a>',
    );
    expect(t).not.toContain('[/inicio]');
    expect(t).toContain('[/institucion/munirioja/informes-publicaciones/8762768]');
  });

  // Truncar perdía el resto de la página: el 2026-12-04 un tope de 7.000 caracteres dejó una
  // sola convocatoria donde había doce.
  it('reparte la página en trozos en vez de tirar lo que no entra', () => {
    const renglones = Array.from({ length: 60 }, (_, i) => `convocatoria numero ${i} ${'x'.repeat(80)}`).join('\n');
    const trozos = enTrozos(renglones, 1000);
    expect(trozos.length).toBeGreaterThan(3);
    expect(trozos.join('')).toBe(renglones);
    for (const t of trozos) expect(t.length).toBeLessThanOrEqual(1000);
  });

  it('una página que entra en una llamada no se trocea', () => {
    expect(enTrozos('corto', 1000)).toEqual(['corto']);
  });

  // No saber cuándo vence no es haber vencido: el prompt manda dejarlo en «por confirmar».
  it('descarta lo vencido y conserva lo que no declara fecha', () => {
    const cs = [conv({ presentacion: '2026-11-01' }), conv({ presentacion: '2026-12-20' }), conv({ presentacion: null })];
    expect(vigentes(cs, '2026-12-03')).toHaveLength(2);
  });

  // El mismo aviso difundido por dos portales es un solo proceso. Si el portal entrara en la
  // llave, entraría una vez por portal, que es lo que pasaba antes.
  // Los buscadores de las entidades devuelven años de historial mezclados: el primer corte
  // contra gob.pe trajo convocatorias de mayo de 2025 sin fecha de presentación.
  it('sin fecha de presentación, descarta lo publicado fuera de la ventana de barrido', () => {
    const cs = [
      conv({ presentacion: null, publicada: '2025-05-16' }),
      conv({ presentacion: null, publicada: '2026-10-29' }),
      conv({ presentacion: null, publicada: null }),
    ];
    const r = vigentes(cs, '2026-12-03');
    expect(r).toHaveLength(2);
    expect(r.some((c) => c.publicada === '2025-05-16')).toBe(false);
  });

  it('el mismo aviso da el mismo identificador aunque cambie el texto alrededor', () => {
    const a = identificador(conv());
    const b = identificador(conv({ objeto: conv().objeto + ' — segunda publicación' }));
    expect(a).toBe(b);
  });

  // Dos búsquedas distintas dan con la misma publicación y cada buscador escribe la entidad a
  // su manera: «MUNIRIOJA - Municipalidad Provincial de Rioja» y «Municipalidad Provincial de
  // Rioja» entraban dos veces. El enlace propio es la identidad del aviso.
  it('manda el enlace: la misma publicación hallada por dos búsquedas es una', () => {
    const uno = conv({ entidad: 'MUNIRIOJA - Municipalidad Provincial de Rioja', codigo: '001-2026-EPS-MPR' });
    const otro = conv({ entidad: 'Municipalidad Provincial de Rioja', codigo: '001-2026-EPS-MPR/OXI' });
    expect(identificador(uno)).toBe(identificador(otro));
  });

  it('sin enlace propio vuelve a la entidad y el código', () => {
    const portal = 'https://www.gob.pe/busquedas?term=x';
    const a = identificador(conv({ enlace: portal, codigo: 'A-1' }), portal);
    const b = identificador(conv({ enlace: portal, codigo: 'B-2' }), portal);
    expect(a).not.toBe(b);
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
    soloPrimeros(2);
    const r = await buscarEnFuentesWeb(db, caprichoso, { ahora: '2026-12-03T12:00:00.000Z' });
    expect(r.por_fuente.filter((f) => f.error)).toHaveLength(1);
    expect(r.nuevas).toBe(1);
    const fila = db.prepare('SELECT ultimo_error FROM fuentes_web WHERE ultimo_error IS NOT NULL').get() as { ultimo_error: string };
    expect(fila.ultimo_error).toContain('503');
  });

  it('la misma convocatoria repetida en dos trozos entra una sola vez', async () => {
    unSoloPortal();
    const largo = Array.from({ length: 400 }, (_, i) => `renglon ${i} ${'y'.repeat(60)}`).join('\n');
    const r = await buscarEnFuentesWeb(db, lectorRepetido(largo, [conv()]), { ahora: '2026-12-03T12:00:00.000Z' });
    expect(r.nuevas).toBe(1);
  });

  it('una página sin convocatorias es una respuesta válida, no un error', async () => {
    const r = await buscarEnFuentesWeb(db, lector('<p>nada por aquí</p>', []), { ahora: '2026-12-03T12:00:00.000Z' });
    expect(r.nuevas).toBe(0);
    expect(r.por_fuente.every((f) => !f.error)).toBe(true);
  });
});
