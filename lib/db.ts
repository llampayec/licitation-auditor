import Database from 'better-sqlite3';
import { existsSync, readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { cargarSemilla, type Semilla } from '@/core/repositorio/semilla';
import { importarFilas, type FilaExcel } from '@/core/cartera/importar_excel';
import path from 'node:path';
import { FERIADOS_NACIONALES } from '@/config/feriados_nacionales';

export type DB = Database.Database;

const MIGRACIONES = path.join(process.cwd(), 'db', 'migrations');

/** Aplica, en orden, las migraciones SQL numeradas que aún no se aplicaron. */
export function migrar(db: DB): string[] {
  db.exec(`CREATE TABLE IF NOT EXISTS _migraciones (nombre TEXT PRIMARY KEY, aplicada_en TEXT NOT NULL)`);
  const hechas = new Set(
    (db.prepare('SELECT nombre FROM _migraciones').all() as { nombre: string }[]).map((r) => r.nombre),
  );
  const pendientes = readdirSync(MIGRACIONES)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f) && !hechas.has(f))
    .sort();
  for (const archivo of pendientes) {
    const sql = readFileSync(path.join(MIGRACIONES, archivo), 'utf8');
    // Reconstruir una tabla de la que cuelgan otras pide apagar las claves foráneas, como manda
    // SQLite (https://sqlite.org/lang_altertable.html, «otros cambios»): con ellas encendidas,
    // borrar la tabla vieja borra en cascada las filas hijas que tengan ON DELETE CASCADE. El
    // pragma no tiene efecto dentro de una transacción, así que se apaga antes y se comprueba la
    // integridad al final, todavía dentro de la transacción: si algo quedó colgando, no se aplica.
    const sinClaves = /^-- claves-foraneas: apagadas/.test(sql);
    if (sinClaves) db.pragma('foreign_keys = OFF');
    try {
      db.transaction(() => {
        db.exec(sql);
        if (sinClaves) {
          const rotas = db.pragma('foreign_key_check') as unknown[];
          if (rotas.length) throw new Error(`${archivo}: dejaría ${rotas.length} claves foráneas rotas; no se aplica.`);
        }
        db.prepare('INSERT INTO _migraciones (nombre, aplicada_en) VALUES (?, ?)').run(archivo, new Date().toISOString());
        if (archivo.endsWith('_cartera.sql')) {
          db.prepare(`INSERT OR IGNORE INTO configuracion (clave, valor) VALUES ('feriados', ?)`).run(
            JSON.stringify(FERIADOS_NACIONALES),
          );
        }
      })();
    } finally {
      if (sinClaves) db.pragma('foreign_keys = ON');
    }
  }
  return pendientes;
}

/**
 * Avisa si quedó más de una base en la carpeta que se está abriendo.
 *
 * Ya mordió una vez: con `demo.db` al lado de la real, un proceso escribió horas en la equivocada y
 * los datos aparecían y desaparecían según quién preguntara. Las bases que no están en uso van a
 * `data/_archivo/`. Esto solo avisa: nunca impide arrancar, porque dejar la plataforma caída por una
 * carpeta desordenada sería peor que el desorden.
 */
function avisarSiHayVariasBases(ruta: string): void {
  try {
    const carpeta = path.dirname(path.resolve(ruta));
    const bases = readdirSync(carpeta).filter((f) => f.endsWith('.db'));
    if (bases.length > 1) {
      console.warn(
        `Hay ${bases.length} bases en ${carpeta} (${bases.join(', ')}). Se abrió ${path.basename(ruta)}. ` +
          `Las que no están en uso hay que moverlas a data/_archivo/ antes de que alguien escriba en la equivocada.`,
      );
    }
  } catch {
    // Un listado fallido no es motivo para no abrir la base.
  }
}

/** Abre una base (archivo o ':memory:') con las opciones de la plataforma y aplica migraciones. */
export function abrirBase(ruta: string): DB {
  if (ruta !== ':memory:') mkdirSync(path.dirname(path.resolve(ruta)), { recursive: true });
  if (ruta !== ':memory:') avisarSiHayVariasBases(ruta);
  const db = new Database(ruta);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  migrar(db);
  return db;
}

let instancia: DB | undefined;
let ultimaRevision = 0;

/**
 * Conexión única del proceso de Node (servidor web o script).
 *
 * En desarrollo se vuelve a mirar si quedó alguna migración pendiente. El servidor abre la base una
 * sola vez al arrancar, pero el código se recarga solo al guardar un archivo: sin esta revisión, una
 * migración nueva deja al código pidiendo columnas que la base todavía no tiene y la aplicación se
 * cae entera hasta que alguien reinicia. La revisión es una lectura de `_migraciones` y un listado
 * del directorio, y solo cada pocos segundos.
 */
export function db(): DB {
  if (!instancia) {
    instancia = abrirBase(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');
    importarCarteraInicial(instancia);
    sembrarRepositorio(instancia);
    ultimaRevision = Date.now();
    return instancia;
  }
  if (process.env.NODE_ENV !== 'production' && Date.now() - ultimaRevision > 3000) {
    ultimaRevision = Date.now();
    try {
      const nuevas = migrar(instancia);
      if (nuevas.length) console.log(`Migraciones aplicadas sin reiniciar: ${nuevas.join(', ')}`);
    } catch (e) {
      console.error('No se pudieron aplicar las migraciones pendientes:', e);
    }
  }
  return instancia;
}

/**
 * La primera vez, carga la cartera del Excel de Mónica (docs/cartera_excel.json, leído del CARTERA_PROCESOS.xlsx).
 * Queda marcado en la configuración para no repetirlo; después se actualiza subiendo el Excel desde Convocatorias.
 */
function importarCarteraInicial(base: DB) {
  try {
    const hecho = base.prepare(`SELECT 1 FROM configuracion WHERE clave = 'excel_cartera_importado'`).get();
    const archivo = path.join(process.cwd(), 'docs', 'cartera_excel.json');
    if (hecho || !existsSync(archivo)) return;
    // Las dos ofertas cargadas antes con su nomenclatura abreviada pasan a la del SEACE, para no duplicarlas.
    for (const [antes, ahora] of [
      ['CP 01-2026-GOB.REG.HVCA/C-1', 'CP CON-SM-1-2026-GOB.REG.HVCA/C-1'],
      ['CP 04-2026-GRA-C', 'CP CON-SM-4-2026-GRA-C-1'],
    ])
      if (!base.prepare('SELECT 1 FROM procesos WHERE nomenclatura = ?').get(ahora)) base.prepare('UPDATE procesos SET nomenclatura = ? WHERE nomenclatura = ?').run(ahora, antes);
    const r = importarFilas(base, JSON.parse(readFileSync(archivo, 'utf8')) as FilaExcel[], 'sistema');
    base.prepare(`INSERT OR REPLACE INTO configuracion (clave, valor) VALUES ('excel_cartera_importado', ?)`).run(new Date().toISOString());
    console.log(`Cartera cargada desde el Excel: ${r.creadas} convocatorias nuevas, ${r.actualizadas} completadas.`);
  } catch (e) {
    console.error('No se pudo cargar la cartera del Excel:', e);
  }
}

/**
 * Si el repositorio está vacío y existen la semilla y los PDF de las ofertas, los carga al abrir la base.
 * Así lo extraído de las ofertas aparece sin tener que correr un comando aparte.
 */
function sembrarRepositorio(base: DB) {
  try {
    const n = (base.prepare('SELECT COUNT(*) AS n FROM rep_fuentes').get() as { n: number }).n;
    const semilla = path.join(process.cwd(), 'docs', 'repositorio_semilla.json');
    const carpeta = path.join(process.cwd(), 'data', 'repositorio', 'originales');
    if (n > 0 || !existsSync(semilla) || !existsSync(carpeta)) return;
    const r = cargarSemilla(base, JSON.parse(readFileSync(semilla, 'utf8')) as Semilla, carpeta, null);
    console.log(`Repositorio cargado desde las ofertas: ${r.empresas} empresas, ${r.profesionales} profesionales, ${r.documentos} documentos.`);
  } catch (e) {
    console.error('No se pudo cargar el repositorio inicial:', e);
  }
}
