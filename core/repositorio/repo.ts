import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import type { DB } from '@/lib/db';
import { diasUnion } from '@/core/qc/puntaje';
import { normalizar } from '@/core/postulaciones/engine/busqueda';

/**
 * Repositorio de GBO: empresas, profesionales, experiencia y documentos que se reutilizan entre propuestas.
 * La facturación de una empresa y los años de un profesional se calculan desde su experiencia registrada,
 * nunca se escriben a mano: así el Centro de control puede decir quién alcanza lo que piden las bases.
 */

export const ahora = () => new Date().toISOString();

export const ROLES_EMPRESA = ['CLIENTE', 'GBO', 'SOCIO', 'OTRO'] as const;
export type RolEmpresa = (typeof ROLES_EMPRESA)[number];
export const NOMBRE_ROL: Record<RolEmpresa, string> = { CLIENTE: 'Cliente postor', GBO: 'GBO', SOCIO: 'Socio', OTRO: 'Otro' };

export const TIPOS_DOCUMENTO = [
  'Declaración jurada',
  'Promesa de consorcio',
  'RNP',
  'Vigencia de poder',
  'Constitución de empresa',
  'Contrato',
  'Conformidad',
  'Constancia de prestación',
  'Título profesional',
  'Colegiatura',
  'Certificado de trabajo',
  'Currículum',
  'Carta de compromiso',
  'Certificado ISO',
  'Pacto de integridad',
  'Otro',
] as const;

export interface Empresa {
  id: string;
  nombre: string;
  ruc: string | null;
  pais: string | null;
  rol: RolEmpresa;
  representante: string | null;
  domicilio: string | null;
  notas: string | null;
  creado_en: string;
}

export interface Profesional {
  id: string;
  nombres: string;
  profesion: string | null;
  colegiatura: string | null;
  fecha_colegiatura: string | null;
  especialidad: string | null;
  /** En qué tipo de obra ha trabajado: códigos de sector separados por coma. */
  sectores: string | null;
  /** Datos para armar el plantel y poder llamar a la persona. */
  dni: string | null;
  correo: string | null;
  telefono: string | null;
  /** El puesto que suele ocupar, independiente de la experiencia que tenga cargada. */
  cargo_habitual: string | null;
  disponible: number;
  notas: string | null;
  creado_en: string;
}

export interface Fuente {
  id: string;
  nombre: string;
  descripcion: string | null;
  ruta: string;
  paginas: number | null;
  proceso: string | null;
  creado_en: string;
}

export interface Documento {
  id: string;
  tipo: string;
  titulo: string;
  empresa_id: string | null;
  profesional_id: string | null;
  fuente_id: string | null;
  pagina_desde: number | null;
  pagina_hasta: number | null;
  vigencia_hasta: string | null;
  /** La obra que este certificado acredita, cuando se pudo identificar. */
  experiencia_id: string | null;
  /** El periodo que dice el papel, que no siempre es el del cargo registrado. */
  periodo_desde: string | null;
  periodo_hasta: string | null;
  /** 'OCR' si lo leyó la plataforma y nadie lo ha confirmado; 'PERSONA' si alguien lo escribió. */
  periodo_origen: string | null;
  notas: string | null;
  creado_en: string;
}

export interface Experiencia {
  id: string;
  empresa_id: string | null;
  profesional_id: string | null;
  contratante: string | null;
  objeto: string;
  cargo: string | null;
  monto: number | null;
  moneda: string | null;
  participacion_pct: number | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  sustento: string | null;
  documento_id: string | null;
  notas: string | null;
  creado_en: string;
}

function siguiente(db: DB, tabla: string, prefijo: string): string {
  const f = db.prepare(`SELECT MAX(CAST(SUBSTR(id, ${prefijo.length + 2}) AS INTEGER)) AS n FROM ${tabla}`).get() as { n: number | null };
  return `${prefijo}-${String((f.n ?? 0) + 1).padStart(4, '0')}`;
}

const vacio = (v: unknown) => (typeof v === 'string' ? v.trim() || null : (v ?? null));

// ----------------------------------------------------------------------------------------------- empresas

export function crearEmpresa(db: DB, d: Partial<Empresa> & { nombre: string }, usuario: string | null): string {
  const id = siguiente(db, 'rep_empresas', 'EMP');
  db.prepare(
    `INSERT INTO rep_empresas (id, nombre, ruc, pais, rol, representante, domicilio, notas, creado_en, creado_por) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, d.nombre.trim(), vacio(d.ruc), vacio(d.pais), d.rol ?? 'CLIENTE', vacio(d.representante), vacio(d.domicilio), vacio(d.notas), ahora(), usuario);
  return id;
}

export function editarEmpresa(db: DB, id: string, d: Partial<Empresa>) {
  db.prepare(`UPDATE rep_empresas SET nombre = COALESCE(?, nombre), ruc = ?, pais = ?, rol = COALESCE(?, rol), representante = ?, domicilio = ?, notas = ? WHERE id = ?`).run(
    vacio(d.nombre),
    vacio(d.ruc),
    vacio(d.pais),
    d.rol ?? null,
    vacio(d.representante),
    vacio(d.domicilio),
    vacio(d.notas),
    id,
  );
}

export const empresa = (db: DB, id: string) => db.prepare('SELECT * FROM rep_empresas WHERE id = ?').get(id) as Empresa | undefined;

export interface ResumenEmpresa extends Empresa {
  n_documentos: number;
  n_experiencias: number;
  facturacion: number; // en soles, acreditable (monto × participación)
}

export function listarEmpresas(db: DB, q = ''): ResumenEmpresa[] {
  const like = `%${q.trim()}%`;
  return db
    .prepare(
      `SELECT e.*,
        (SELECT COUNT(*) FROM rep_documentos d WHERE d.empresa_id = e.id) AS n_documentos,
        (SELECT COUNT(*) FROM rep_experiencias x WHERE x.empresa_id = e.id) AS n_experiencias,
        (SELECT IFNULL(SUM(x.monto * IFNULL(x.participacion_pct, 100) / 100.0), 0) FROM rep_experiencias x
          WHERE x.empresa_id = e.id AND IFNULL(x.moneda, 'PEN') = 'PEN') AS facturacion
       FROM rep_empresas e
       WHERE ? = '%%' OR e.nombre LIKE ? OR IFNULL(e.ruc, '') LIKE ?
       ORDER BY e.rol = 'GBO' DESC, e.nombre`,
    )
    .all(like, like, like) as ResumenEmpresa[];
}

/** Facturación acreditable de una empresa: suma de sus contratos en soles, por su participación. */
export function facturacionDe(db: DB, empresaId: string): number {
  const f = db
    .prepare(`SELECT IFNULL(SUM(monto * IFNULL(participacion_pct, 100) / 100.0), 0) AS t FROM rep_experiencias WHERE empresa_id = ? AND IFNULL(moneda, 'PEN') = 'PEN'`)
    .get(empresaId) as { t: number };
  return f.t;
}

// ----------------------------------------------------------------------------------------------- profesionales

export function crearProfesional(db: DB, d: Partial<Profesional> & { nombres: string }, usuario: string | null): string {
  const id = siguiente(db, 'rep_profesionales', 'PRF');
  db.prepare(
    `INSERT INTO rep_profesionales (id, nombres, profesion, colegiatura, fecha_colegiatura, especialidad, sectores, dni, correo, telefono, cargo_habitual, notas, creado_en, creado_por)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    d.nombres.trim(),
    vacio(d.profesion),
    vacio(d.colegiatura),
    vacio(d.fecha_colegiatura),
    vacio(d.especialidad),
    vacio(d.sectores),
    vacio(d.dni),
    vacio(d.correo),
    vacio(d.telefono),
    vacio(d.cargo_habitual),
    vacio(d.notas),
    ahora(),
    usuario,
  );
  return id;
}

export function editarProfesional(db: DB, id: string, d: Partial<Profesional>) {
  db.prepare(
    `UPDATE rep_profesionales SET nombres = COALESCE(?, nombres), profesion = ?, colegiatura = ?, fecha_colegiatura = ?, especialidad = ?,
     sectores = ?, dni = ?, correo = ?, telefono = ?, cargo_habitual = ?, disponible = COALESCE(?, disponible), notas = ? WHERE id = ?`,
  ).run(
    vacio(d.nombres),
    vacio(d.profesion),
    vacio(d.colegiatura),
    vacio(d.fecha_colegiatura),
    vacio(d.especialidad),
    vacio(d.sectores),
    vacio(d.dni),
    vacio(d.correo),
    vacio(d.telefono),
    vacio(d.cargo_habitual),
    d.disponible ?? null,
    vacio(d.notas),
    id,
  );
}

export const profesional = (db: DB, id: string) => db.prepare('SELECT * FROM rep_profesionales WHERE id = ?').get(id) as Profesional | undefined;

export interface ResumenProfesional extends Profesional {
  n_documentos: number;
  n_experiencias: number;
  anios: number; // años de experiencia sin contar dos veces los periodos que se traslapan
}

/** Años de experiencia de un profesional: unión de sus periodos, en años de 365 días. */
export function aniosDe(db: DB, profesionalId: string): number {
  const p = db.prepare('SELECT fecha_inicio, fecha_fin FROM rep_experiencias WHERE profesional_id = ?').all(profesionalId) as { fecha_inicio: string | null; fecha_fin: string | null }[];
  const dias = diasUnion(p.filter((x) => x.fecha_inicio && x.fecha_fin).map((x) => ({ inicio: x.fecha_inicio!, fin: x.fecha_fin! })));
  return Math.round((dias / 365) * 10) / 10;
}

export function listarProfesionales(db: DB, q = ''): ResumenProfesional[] {
  const like = `%${q.trim()}%`;
  const filas = db
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM rep_documentos d WHERE d.profesional_id = p.id) AS n_documentos,
        (SELECT COUNT(*) FROM rep_experiencias x WHERE x.profesional_id = p.id) AS n_experiencias
       FROM rep_profesionales p
       WHERE ? = '%%' OR p.nombres LIKE ? OR IFNULL(p.profesion, '') LIKE ? OR IFNULL(p.especialidad, '') LIKE ? OR IFNULL(p.colegiatura, '') LIKE ?
       ORDER BY p.nombres`,
    )
    .all(like, like, like, like, like) as Omit<ResumenProfesional, 'anios'>[];
  return filas.map((f) => ({ ...f, anios: aniosDe(db, f.id) }));
}

// ----------------------------------------------------------------------------------------------- fuentes y documentos

export const raizRepositorio = () => path.resolve(process.env.DATA_ROOT ?? './data/revisiones', '..', 'repositorio');

/** Copia un archivo completo (por ejemplo, una oferta presentada) al repositorio y lo registra como fuente. */
export function registrarFuente(db: DB, origen: string, d: { nombre: string; descripcion?: string; paginas?: number; proceso?: string }, usuario: string | null): string {
  const id = siguiente(db, 'rep_fuentes', 'FTE');
  const dir = path.join(raizRepositorio(), 'fuentes');
  mkdirSync(dir, { recursive: true });
  const ext = path.extname(origen).toLowerCase() || '.pdf';
  const relativa = path.join('fuentes', `${id}${ext}`);
  const destino = path.join(raizRepositorio(), relativa);
  if (!existsSync(destino)) copyFileSync(origen, destino);
  const sha = createHash('sha256').update(String(statSync(destino).size) + origen).digest('hex');
  db.prepare(`INSERT INTO rep_fuentes (id, nombre, descripcion, ruta, paginas, sha256, proceso, creado_en, creado_por) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    id,
    d.nombre,
    d.descripcion ?? null,
    relativa,
    d.paginas ?? null,
    sha,
    d.proceso ?? null,
    ahora(),
    usuario,
  );
  return id;
}

export const fuente = (db: DB, id: string) => db.prepare('SELECT * FROM rep_fuentes WHERE id = ?').get(id) as Fuente | undefined;
/** Cuántos hay en cada sección del repositorio: el menú de la barra superior los muestra en cada pantalla. */
export function cuentasRepositorio(db: DB): { personal: number; propuestas: number; empresas: number } {
  return db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM rep_profesionales) AS personal,
              (SELECT COUNT(*) FROM rep_fuentes) AS propuestas,
              (SELECT COUNT(*) FROM rep_empresas) AS empresas`,
    )
    .get() as { personal: number; propuestas: number; empresas: number };
}

export const listarFuentes = (db: DB) =>db.prepare('SELECT * FROM rep_fuentes ORDER BY creado_en DESC').all() as Fuente[];

/** Ruta absoluta de una fuente, sin permitir salir de la carpeta del repositorio. */
export function rutaFuente(f: Fuente): string {
  const raiz = raizRepositorio();
  const abs = path.resolve(raiz, f.ruta);
  if (!abs.startsWith(raiz + path.sep)) throw new Error('Ruta fuera del repositorio');
  return abs;
}

export function crearDocumento(db: DB, d: Partial<Documento> & { tipo: string; titulo: string }, usuario: string | null): string {
  const id = siguiente(db, 'rep_documentos', 'RDO');
  db.prepare(
    `INSERT INTO rep_documentos (id, tipo, titulo, empresa_id, profesional_id, fuente_id, pagina_desde, pagina_hasta, vigencia_hasta, notas, creado_en, creado_por)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    d.tipo,
    d.titulo.trim(),
    d.empresa_id ?? null,
    d.profesional_id ?? null,
    d.fuente_id ?? null,
    d.pagina_desde ?? null,
    d.pagina_hasta ?? d.pagina_desde ?? null,
    vacio(d.vigencia_hasta),
    vacio(d.notas),
    ahora(),
    usuario,
  );
  return id;
}

export interface FilaDocumento extends Documento {
  empresa: string | null;
  profesional: string | null;
  fuente: string | null;
}

export function listarDocumentos(db: DB, f: { q?: string; tipo?: string; empresa?: string; profesional?: string } = {}): FilaDocumento[] {
  const like = `%${(f.q ?? '').trim()}%`;
  return db
    .prepare(
      `SELECT d.*, e.nombre AS empresa, p.nombres AS profesional, ft.nombre AS fuente
       FROM rep_documentos d
       LEFT JOIN rep_empresas e ON e.id = d.empresa_id
       LEFT JOIN rep_profesionales p ON p.id = d.profesional_id
       LEFT JOIN rep_fuentes ft ON ft.id = d.fuente_id
       WHERE (? = '%%' OR d.titulo LIKE ? OR IFNULL(e.nombre, '') LIKE ? OR IFNULL(p.nombres, '') LIKE ?)
         AND (? IS NULL OR d.tipo = ?) AND (? IS NULL OR d.empresa_id = ?) AND (? IS NULL OR d.profesional_id = ?)
       ORDER BY d.tipo, d.titulo`,
    )
    .all(like, like, like, like, f.tipo ?? null, f.tipo ?? null, f.empresa ?? null, f.empresa ?? null, f.profesional ?? null, f.profesional ?? null) as FilaDocumento[];
}

export const documento = (db: DB, id: string) => db.prepare('SELECT * FROM rep_documentos WHERE id = ?').get(id) as Documento | undefined;

// ----------------------------------------------------------------------------------------------- experiencia

export function crearExperiencia(db: DB, d: Partial<Experiencia> & { objeto: string }, usuario: string | null): string {
  if (!d.empresa_id === !d.profesional_id) throw new Error('La experiencia es de una empresa o de un profesional.');
  const id = siguiente(db, 'rep_experiencias', 'EXP');
  db.prepare(
    `INSERT INTO rep_experiencias (id, empresa_id, profesional_id, contratante, objeto, cargo, monto, moneda, participacion_pct, fecha_inicio, fecha_fin, sustento, documento_id, notas, creado_en, creado_por)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    d.empresa_id ?? null,
    d.profesional_id ?? null,
    vacio(d.contratante),
    d.objeto.trim(),
    vacio(d.cargo),
    d.monto ?? null,
    d.moneda ?? 'PEN',
    d.participacion_pct ?? null,
    vacio(d.fecha_inicio),
    vacio(d.fecha_fin),
    vacio(d.sustento),
    d.documento_id ?? null,
    vacio(d.notas),
    ahora(),
    usuario,
  );
  return id;
}

export interface FilaExperiencia extends Experiencia {
  empresa: string | null;
  profesional: string | null;
  acreditable: number | null;
}

export function listarExperiencias(db: DB, f: { q?: string; empresa?: string; profesional?: string; tipo?: 'empresa' | 'profesional' } = {}): FilaExperiencia[] {
  const like = `%${(f.q ?? '').trim()}%`;
  return db
    .prepare(
      `SELECT x.*, e.nombre AS empresa, p.nombres AS profesional,
              CASE WHEN x.monto IS NULL THEN NULL ELSE x.monto * IFNULL(x.participacion_pct, 100) / 100.0 END AS acreditable
       FROM rep_experiencias x
       LEFT JOIN rep_empresas e ON e.id = x.empresa_id
       LEFT JOIN rep_profesionales p ON p.id = x.profesional_id
       WHERE (? = '%%' OR x.objeto LIKE ? OR IFNULL(x.contratante, '') LIKE ? OR IFNULL(e.nombre, '') LIKE ? OR IFNULL(p.nombres, '') LIKE ? OR IFNULL(x.cargo, '') LIKE ?)
         AND (? IS NULL OR x.empresa_id = ?) AND (? IS NULL OR x.profesional_id = ?)
         AND (? IS NULL OR (? = 'empresa' AND x.empresa_id IS NOT NULL) OR (? = 'profesional' AND x.profesional_id IS NOT NULL))
       ORDER BY IFNULL(x.fecha_fin, x.fecha_inicio) DESC`,
    )
    .all(
      like, like, like, like, like, like,
      f.empresa ?? null, f.empresa ?? null, f.profesional ?? null, f.profesional ?? null,
      f.tipo ?? null, f.tipo ?? null, f.tipo ?? null,
    ) as FilaExperiencia[];
}

export function eliminar(db: DB, tabla: 'rep_empresas' | 'rep_profesionales' | 'rep_documentos' | 'rep_experiencias', id: string) {
  db.prepare(`DELETE FROM ${tabla} WHERE id = ?`).run(id);
}

// ----------------------------------------------------------------------------------------------- candidatos a postor

export interface Candidato {
  proceso_id: string;
  empresa_id: string;
  empresa: string;
  participacion_pct: number | null;
  estado: 'POR_CONFIRMAR' | 'CONFIRMADO' | 'DESCARTADO';
  nota: string | null;
  facturacion: number;
}

export function candidatosDe(db: DB, procesoId: string): Candidato[] {
  const filas = db
    .prepare(
      `SELECT c.*, e.nombre AS empresa FROM candidatos_postor c JOIN rep_empresas e ON e.id = c.empresa_id
       WHERE c.proceso_id = ? ORDER BY c.estado = 'DESCARTADO', IFNULL(c.participacion_pct, 0) DESC, e.nombre`,
    )
    .all(procesoId) as Omit<Candidato, 'facturacion'>[];
  return filas.map((f) => ({ ...f, facturacion: facturacionDe(db, f.empresa_id) }));
}

export function guardarCandidato(db: DB, procesoId: string, empresaId: string, pct: number | null, estado: Candidato['estado'], usuario: string | null, nota?: string | null) {
  db.prepare(
    `INSERT INTO candidatos_postor (proceso_id, empresa_id, participacion_pct, estado, nota, creado_en, creado_por) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (proceso_id, empresa_id) DO UPDATE SET participacion_pct = excluded.participacion_pct, estado = excluded.estado, nota = COALESCE(excluded.nota, nota)`,
  ).run(procesoId, empresaId, pct, estado, nota ?? null, ahora(), usuario);
}

export function quitarCandidato(db: DB, procesoId: string, empresaId: string) {
  db.prepare('DELETE FROM candidatos_postor WHERE proceso_id = ? AND empresa_id = ?').run(procesoId, empresaId);
}

/**
 * ¿Alcanza el consorcio la experiencia exigida? Suma la facturación acreditable de los candidatos no descartados.
 * Es una lectura rápida para decidir; la verificación formal la hace el control de calidad contra las bases.
 */
export function coberturaExperiencia(cands: Candidato[], exigida: number | null): { suma: number; exigida: number | null; alcanza: boolean | null } {
  const suma = cands.filter((c) => c.estado !== 'DESCARTADO').reduce((t, c) => t + c.facturacion, 0);
  return { suma, exigida, alcanza: exigida ? suma >= exigida : null };
}

// ----------------------------------------------------------------------------------------------- lógica del postor (Excel de cartera)

export const PISO_OFERTA = 0.9; // la oferta económica no puede bajar del 90 % del valor referencial

export interface ResumenPostor {
  valorReferencial: number | null;
  moneda: string | null;
  piso: number | null;
  exigida: number | null;
  exigidaPorDefecto: boolean; // true cuando no se registró y se asume el valor referencial
  candidatos: Candidato[];
  suma: number;
  alcanza: boolean | null;
  falta: number | null;
  /** El «cliente o socio» que trae la ficha del proceso, tal como lo escribió Mónica en el Excel. */
  cliente: string | null;
  /** La empresa del repositorio que coincide con ese texto y todavía no es candidata, si la hay. */
  sugerida: { id: string; nombre: string } | null;
}

/** Lo que el Excel de Mónica calculaba por convocatoria: piso de la oferta, experiencia exigida y si los candidatos alcanzan. */
export function resumenPostor(db: DB, procesoId: string): ResumenPostor {
  const p = db.prepare('SELECT valor_referencial, moneda, experiencia_exigida, cliente FROM procesos WHERE id = ?').get(procesoId) as
    | { valor_referencial: number | null; moneda: string | null; experiencia_exigida: number | null; cliente: string | null }
    | undefined;
  const vr = p?.valor_referencial && p.valor_referencial > 0 ? p.valor_referencial : null;
  const exigida = p?.experiencia_exigida ?? vr;
  const candidatos = candidatosDe(db, procesoId);
  const c = coberturaExperiencia(candidatos, exigida);
  return {
    valorReferencial: vr,
    moneda: p?.moneda ?? null,
    piso: vr ? Math.round(vr * PISO_OFERTA * 100) / 100 : null,
    exigida,
    exigidaPorDefecto: p?.experiencia_exigida == null,
    candidatos,
    suma: c.suma,
    alcanza: c.alcanza,
    falta: exigida && !c.alcanza ? exigida - c.suma : null,
    cliente: p?.cliente?.trim() || null,
    sugerida: empresaQueCoincide(db, p?.cliente, new Set(candidatos.map((x) => x.empresa_id))),
  };
}

/**
 * El Excel traía el socio como texto libre y el repositorio tiene las empresas con su experiencia.
 * Si ese texto nombra a una empresa del repositorio que todavía no es candidata, se propone añadirla,
 * para que «cliente o socio» y «candidatos a postor» dejen de ser dos listas distintas de lo mismo.
 */
function empresaQueCoincide(db: DB, cliente: string | null | undefined, yaCandidatas: Set<string>) {
  const texto = normalizar(cliente);
  if (texto.length < 4) return null;
  const empresas = db.prepare('SELECT id, nombre FROM rep_empresas').all() as { id: string; nombre: string }[];
  const coincide = empresas.find((e) => {
    if (yaCandidatas.has(e.id)) return false;
    const n = normalizar(e.nombre);
    return n.length >= 4 && (n.includes(texto) || texto.includes(n));
  });
  return coincide ?? null;
}

export function fijarExperienciaExigida(db: DB, procesoId: string, monto: number | null) {
  db.prepare('UPDATE procesos SET experiencia_exigida = ? WHERE id = ?').run(monto, procesoId);
}
