import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { DB } from "@/lib/db";
import { ahoraISO } from "@/core/cartera/db/repo";
import {
  FORMATOS,
  extensionDe,
  guardarOriginal,
  maxSubidaBytes,
  quitarOriginal,
  resolverRuta,
  sha256,
} from "./almacen";
import { exigirHerramientas, extraerPaginas } from "./extraccion";
import { cargarInstruccion } from "./ia/instrucciones";
import { caracteresPorLlamada, pedir, sumarUso, type ConfigIA, type Uso } from "./ia/cliente";
import {
  calcularVeredicto,
  chequeoNumerico,
  chequeoVigencia,
  reconciliar,
  type EvidenciaNumerica,
} from "./puntaje";
import { REGLAS } from "./reglas";
import {
  bitacora,
  documentosDe,
  evaluacion,
  evaluacionesDe,
  evidenciasDe,
  obtenerCorrida,
  obtenerRevision,
  paginaDe,
  paginasDe,
  requisitosDe,
  siguienteCodigoDocumento,
} from "./repo";
import { compararTraduccion } from "./traduccion";
import { detectarIdioma, fragmentoEnTexto, normalizar } from "./texto";
import {
  esquemaAnalisisFalla,
  esquemaClasificacion,
  esquemaEvaluacionIA,
  esquemaListaEvidencias,
  esquemaListaRequisitos,
  estadoEfectivo,
  json,
  type Categoria,
  type FilaCorrida,
  type FilaDocumento,
  type FilaRequisito,
  type Estado,
  type Numerico,
  type Vigencia,
} from "./tipos";

/**
 * Etapas del análisis. Cada etapa lee de la base y escribe su resultado al terminar cada ítem,
 * de modo que una falla se reanuda sin repetir lo ya hecho.
 *   1-3  Registro, extracción de texto (con OCR) y legibilidad          → código
 *   4    Clasificación documental                                      → IA
 *   5    Extracción de requisitos                                      → IA
 *   7    Aprobación de requisitos (bloqueante)                         → auditor
 *   8    Extracción de evidencias, una llamada por documento           → IA
 *   9-11 Evaluación por requisito, validación y comparaciones          → IA + código
 *   12   Veredicto y porcentajes                                       → código
 */

export type Avance = (texto: string) => void;
const sinAvance: Avance = () => {};

const UMBRAL_LOTE = 60_000; // caracteres por llamada
const PAGINAS_POR_LLAMADA = 25;

// ============================================================================================ registro

export interface ArchivoEntrante {
  nombre: string;
  contenido: Buffer;
  rol: "bases" | "expediente";
  traduccion_de?: string | null;
}

export interface ResultadoRegistro {
  ok: boolean;
  codigo?: string;
  duplicado_de?: string;
  error?: string;
  nombre: string;
}

export function registrarArchivo(
  db: DB,
  revisionId: string,
  a: ArchivoEntrante,
  usuario: string,
): ResultadoRegistro {
  const ext = extensionDe(a.nombre);
  if (!(ext in FORMATOS))
    return {
      ok: false,
      nombre: a.nombre,
      error: `Formato no admitido (.${ext || "?"}). Use PDF, DOCX, XLSX, MD, TXT, JPG o PNG.`,
    };
  if (a.contenido.length === 0)
    return { ok: false, nombre: a.nombre, error: "El archivo está vacío." };
  if (a.contenido.length > maxSubidaBytes())
    return {
      ok: false,
      nombre: a.nombre,
      error: `El archivo supera el tamaño máximo de ${Math.round(maxSubidaBytes() / 1048576)} MB.`,
    };

  const hash = sha256(a.contenido);
  const codigo = siguienteCodigoDocumento(db, revisionId);
  const previo = db
    .prepare(
      "SELECT * FROM qc_documentos WHERE revision_id = ? AND sha256 = ? ORDER BY id LIMIT 1",
    )
    .get(revisionId, hash) as FilaDocumento | undefined;
  const ahora = ahoraISO();

  let ruta: string;
  let duplicadoDe: string | null = null;
  if (previo) {
    ruta = previo.ruta;
    duplicadoDe = previo.duplicado_de ?? previo.codigo;
  } else {
    ruta = guardarOriginal(revisionId, a.rol, codigo, a.nombre, a.contenido);
  }
  try {
    db.prepare(
      `INSERT INTO qc_documentos (revision_id, codigo, rol, nombre_original, ruta, sha256, bytes, mime, traduccion_de, duplicado_de, estado, subido_por, subido_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      revisionId,
      codigo,
      a.rol,
      a.nombre,
      ruta,
      hash,
      a.contenido.length,
      FORMATOS[ext as keyof typeof FORMATOS],
      a.traduccion_de ?? null,
      duplicadoDe,
      duplicadoDe ? "procesado" : "registrado",
      usuario,
      ahora,
    );
  } catch (e) {
    if (!previo) quitarOriginal(revisionId, ruta);
    throw e;
  }
  bitacora(
    db,
    revisionId,
    null,
    "documento_cargado",
    "documento",
    codigo,
    null,
    a.nombre,
    duplicadoDe ? `Duplicado de ${duplicadoDe}` : null,
    usuario,
  );
  return {
    ok: true,
    codigo,
    duplicado_de: duplicadoDe ?? undefined,
    nombre: a.nombre,
  };
}

// ====================================================================== extracción y legibilidad (1-3)

export async function procesarDocumento(
  db: DB,
  documentoId: number,
  avance: Avance = sinAvance,
): Promise<void> {
  const doc = db
    .prepare("SELECT * FROM qc_documentos WHERE id = ?")
    .get(documentoId) as FilaDocumento | undefined;
  if (!doc || doc.duplicado_de) return;
  db.prepare(
    `UPDATE qc_documentos SET estado = 'procesando', error = NULL WHERE id = ?`,
  ).run(doc.id);
  try {
    const ruta = resolverRuta(doc.revision_id, doc.ruta);
    if (!existsSync(ruta))
      throw new Error("No se encuentra el archivo original");
    const paginas = await extraerPaginas(
      ruta,
      extensionDe(doc.nombre_original),
      (h, t) => avance(`${doc.codigo}: página ${h} de ${t}`),
    );
    const legibles = paginas.filter((p) => p.legible).length;
    const idioma = detectarIdioma(
      paginas
        .filter((p) => p.legible)
        .slice(0, 5)
        .map((p) => p.texto)
        .join("\n"),
    );
    db.transaction(() => {
      db.prepare("DELETE FROM qc_paginas WHERE documento_id = ?").run(doc.id);
      const ins = db.prepare(
        "INSERT INTO qc_paginas (documento_id, pagina, texto, origen, caracteres, legible, confianza_ocr) VALUES (?, ?, ?, ?, ?, ?, ?)",
      );
      for (const p of paginas)
        ins.run(
          doc.id,
          p.pagina,
          p.texto,
          p.origen,
          p.texto.replace(/\s+/g, "").length,
          p.legible ? 1 : 0,
          p.confianza_ocr,
        );
      db.prepare(
        `UPDATE qc_documentos SET paginas = ?, paginas_legibles = ?, legibilidad = ?, idioma = ?, estado = 'procesado' WHERE id = ?`,
      ).run(
        paginas.length,
        legibles,
        legibles === paginas.length && paginas.length > 0
          ? "legible"
          : legibles === 0
            ? "ilegible"
            : "parcial",
        idioma,
        doc.id,
      );
    })();
  } catch (e) {
    db.prepare(
      `UPDATE qc_documentos SET estado = 'error', error = ? WHERE id = ?`,
    ).run(e instanceof Error ? e.message : String(e), doc.id);
  }
}

/** Compara cada traducción con su original cuando ambos ya tienen texto. */
export function revisarTraducciones(db: DB, revisionId: string): void {
  const docs = documentosDe(db, revisionId);
  for (const t of docs) {
    if (!t.traduccion_de || t.estado !== "procesado") continue;
    const o = docs.find((d) => d.codigo === t.traduccion_de);
    if (!o || o.estado !== "procesado") continue;
    const unir = (d: FilaDocumento) =>
      paginasDe(db, d.id)
        .map((p) => p.texto)
        .join("\n");
    const dif = compararTraduccion(unir(o), unir(t));
    db.prepare("UPDATE qc_documentos SET discrepancias = ? WHERE id = ?").run(
      JSON.stringify(dif),
      t.id,
    );
  }
}

export async function procesarPendientes(
  db: DB,
  revisionId: string,
  avance: Avance = sinAvance,
): Promise<void> {
  await exigirHerramientas();
  const pendientes = documentosDe(db, revisionId).filter(
    (d) =>
      d.estado === "registrado" ||
      d.estado === "error" ||
      d.estado === "procesando",
  );
  for (let i = 0; i < pendientes.length; i++) {
    avance(
      `Leyendo documento ${i + 1} de ${pendientes.length}: ${pendientes[i]!.nombre_original}`,
    );
    await procesarDocumento(db, pendientes[i]!.id, avance);
  }
  revisarTraducciones(db, revisionId);
}

// ====================================================================== clasificación (4)

export async function clasificarDocumentos(
  db: DB,
  revisionId: string,
  cfg: ConfigIA,
  avance: Avance = sinAvance,
): Promise<Uso> {
  let uso: Uso = { llamadas: 0, entrada: 0, salida: 0, costo_usd: 0 };
  const docs = documentosDe(db, revisionId).filter(
    (d) => !d.duplicado_de && d.estado === "procesado" && !d.tipo,
  );
  for (let i = 0; i < docs.length; i++) {
    const d = docs[i]!;
    avance(`Clasificando ${i + 1} de ${docs.length}: ${d.nombre_original}`);
    const paginas = paginasDe(db, d.id)
      .slice(0, 3)
      .map((p) => ({
        pagina: p.pagina,
        texto: p.texto.slice(0, 3000),
        legible: !!p.legible,
      }));
    try {
      const r = await pedir(
        cfg,
        "document_classifier",
        { nombre_archivo: d.nombre_original, rol: d.rol, paginas },
        esquemaClasificacion,
      );
      uso = sumarUso(uso, cfg.modelo, r.uso);
      db.prepare(
        "UPDATE qc_documentos SET tipo = ?, fecha_doc = ?, emisor = ?, observaciones = ? WHERE id = ?",
      ).run(
        r.datos.doc_type,
        r.datos.date ?? null,
        r.datos.issuer ?? null,
        r.datos.observations ?? null,
        d.id,
      );
    } catch (e) {
      db.prepare(
        `UPDATE qc_documentos SET tipo = 'otros', observaciones = ? WHERE id = ?`,
      ).run(
        `No se pudo clasificar: ${e instanceof Error ? e.message : e}`,
        d.id,
      );
    }
  }
  return uso;
}

// ====================================================================== requisitos (5)

const textoPagina = (db: DB, d: FilaDocumento) =>
  paginasDe(db, d.id).filter((p) => p.legible && p.texto.trim());

function catalogoDe(objeto: string): unknown[] {
  try {
    const todo = JSON.parse(
      readFileSync(
        path.join(process.cwd(), "config", "qc_catalogos.json"),
        "utf8",
      ),
    ) as Record<string, unknown[]>;
    return todo[objeto] ?? [];
  } catch {
    return [];
  }
}

export async function extraerRequisitos(
  db: DB,
  revisionId: string,
  cfg: ConfigIA,
  usuario: string,
  avance: Avance = sinAvance,
): Promise<{ uso: Uso; total: number }> {
  const rev = obtenerRevision(db, revisionId);
  if (!rev) throw new Error("La revisión no existe");
  const bases = documentosDe(db, revisionId).filter(
    (d) => d.rol === "bases" && !d.duplicado_de && d.estado === "procesado",
  );
  if (bases.length === 0)
    throw new Error("Cargue y procese al menos un documento de las bases.");
  // Las bases integradas prevalecen: si hay, solo se envían ellas más la absolución de consultas.
  const hayIntegradas = bases.some((d) => d.tipo === "bases_integradas");
  const usables = hayIntegradas
    ? bases.filter((d) => d.tipo !== "bases_administrativas")
    : bases;

  // Lotes por tamaño
  const lotes: { document_id: string; pagina: number; texto: string }[][] = [];
  let actual: { document_id: string; pagina: number; texto: string }[] = [];
  let tam = 0;
  for (const d of usables) {
    for (const p of textoPagina(db, d)) {
      if (tam + p.texto.length > Math.min(UMBRAL_LOTE, caracteresPorLlamada(cfg)) && actual.length) {
        lotes.push(actual);
        actual = [];
        tam = 0;
      }
      actual.push({ document_id: d.codigo, pagina: p.pagina, texto: p.texto });
      tam += p.texto.length;
    }
  }
  if (actual.length) lotes.push(actual);
  if (lotes.length === 0)
    throw new Error("Las bases no tienen páginas legibles.");

  let uso: Uso = { llamadas: 0, entrada: 0, salida: 0, costo_usd: 0 };
  const acumulados: {
    req: ReturnType<
      typeof esquemaListaRequisitos.parse
    >["requirements"][number];
    doc: string;
  }[] = [];
  const inventario = bases.map((d) => ({
    document_id: d.codigo,
    tipo: d.tipo,
  }));
  const paginasPorDoc = new Map(bases.map((d) => [d.codigo, d.paginas ?? 0]));

  for (let i = 0; i < lotes.length; i++) {
    avance(`Extrayendo requisitos: parte ${i + 1} de ${lotes.length}`);
    const r = await pedir(
      cfg,
      "requirements_extractor",
      {
        objeto: rev.objeto,
        catalogo: catalogoDe(rev.objeto),
        documentos_bases: inventario,
        paginas: lotes[i],
      },
      esquemaListaRequisitos,
    );
    uso = sumarUso(uso, cfg.modelo, r.uso);
    for (const req of r.datos.requirements)
      acumulados.push({ req, doc: req.source_refs[0]?.document_id ?? "" });
  }

  // Deduplicación exacta por descripción normalizada; se conservan todas las referencias.
  const porClave = new Map<string, (typeof acumulados)[number]["req"]>();
  for (const { req } of acumulados) {
    const clave = normalizar(req.description);
    const previo = porClave.get(clave);
    if (previo) previo.source_refs.push(...req.source_refs);
    else porClave.set(clave, req);
  }

  db.transaction(() => {
    db.prepare(
      `DELETE FROM qc_requisitos WHERE revision_id = ? AND estado_revision != 'anadido_manual'`,
    ).run(revisionId);
    db.prepare(
      "UPDATE qc_revisiones SET requisitos_aprobados_en = NULL, requisitos_aprobados_por = NULL WHERE id = ?",
    ).run(revisionId);
    const manuales = db
      .prepare("SELECT COUNT(*) n FROM qc_requisitos WHERE revision_id = ?")
      .get(revisionId) as { n: number };
    const ins = db.prepare(
      `INSERT INTO qc_requisitos (revision_id, codigo, orden, categoria, eliminatorio, peso, descripcion, condicion, evidencia_pedida,
         documentos_esperados, criterio, numerico, vigencia, referencias, version_bases, estado_revision)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'borrador')`,
    );
    let n = manuales.n;
    for (const req of porClave.values()) {
      n++;
      // Referencias: se corrigen las que apuntan a un documento o a una página inexistentes.
      const refs = req.source_refs
        .map((r) => ({
          documento: paginasPorDoc.has(r.document_id)
            ? r.document_id
            : bases.length === 1
              ? bases[0]!.codigo
              : null,
          pagina: r.page,
          numeral: r.section ?? null,
        }))
        .filter(
          (r) =>
            r.documento &&
            r.pagina >= 1 &&
            r.pagina <= (paginasPorDoc.get(r.documento!) ?? 0),
        );
      const versionDoc = bases.find((d) => d.codigo === refs[0]?.documento);
      const cat = req.category as Categoria;
      ins.run(
        revisionId,
        `REQ-${String(n).padStart(3, "0")}`,
        n,
        cat,
        (req.eliminatory ?? REGLAS.eliminatorio_por_defecto[cat] ?? false)
          ? 1
          : 0,
        REGLAS.pesos_por_defecto[cat] ?? 1,
        req.description,
        req.condition,
        req.requested_evidence,
        JSON.stringify(req.expected_documents),
        req.compliance_criterion,
        req.numeric ? JSON.stringify(req.numeric) : null,
        req.validity ? JSON.stringify(req.validity) : null,
        JSON.stringify(refs),
        req.bases_version ?? versionDoc?.tipo ?? null,
      );
    }
    bitacora(
      db,
      revisionId,
      null,
      "requisitos_extraidos",
      "requisitos",
      null,
      null,
      String(porClave.size),
      `Proveedor ${cfg.proveedor}`,
      usuario,
    );
  })();
  return { uso, total: porClave.size };
}

export function aprobarRequisitos(
  db: DB,
  revisionId: string,
  usuario: string,
): number {
  const reqs = requisitosDe(db, revisionId);
  if (reqs.length === 0) throw new Error("No hay requisitos para aprobar.");
  const ahora = ahoraISO();
  db.transaction(() => {
    db.prepare(
      `UPDATE qc_requisitos SET estado_revision = 'aprobado' WHERE revision_id = ? AND estado_revision = 'borrador'`,
    ).run(revisionId);
    db.prepare(
      "UPDATE qc_revisiones SET requisitos_aprobados_en = ?, requisitos_aprobados_por = ? WHERE id = ?",
    ).run(ahora, usuario, revisionId);
    bitacora(
      db,
      revisionId,
      null,
      "requisitos_aprobados",
      "requisitos",
      null,
      null,
      String(reqs.length),
      null,
      usuario,
    );
  })();
  return reqs.length;
}

// ====================================================================== corrida (8-12)

const idCorrida = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `RUN-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

function versionesUsadas(): Record<string, string> {
  const v: Record<string, string> = { reglas: REGLAS.version };
  for (const id of [
    "document_classifier",
    "requirements_extractor",
    "evidence_extractor",
    "compliance_evaluator",
    "failure_analyzer",
  ]) {
    v[id] = cargarInstruccion(id).version;
  }
  return v;
}

function actualizarCorrida(
  db: DB,
  id: string,
  campos: Record<string, unknown>,
) {
  const claves = Object.keys(campos);
  db.prepare(
    `UPDATE qc_corridas SET ${claves.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`,
  ).run(
    ...claves.map((c) =>
      typeof campos[c] === "object" && campos[c] !== null
        ? JSON.stringify(campos[c])
        : campos[c],
    ),
    id,
  );
}

export function guardarVeredicto(db: DB, corridaId: string) {
  const c = obtenerCorrida(db, corridaId);
  if (!c) return;
  const v = calcularVeredicto(
    requisitosDe(db, c.revision_id),
    evaluacionesDe(db, corridaId),
    ahoraISO(),
  );
  actualizarCorrida(db, corridaId, { veredicto: v });
}

const numerico = (r: FilaRequisito) => json<Numerico | null>(r.numerico, null);
const vigencia = (r: FilaRequisito) => json<Vigencia | null>(r.vigencia, null);

export async function ejecutarCorrida(
  db: DB,
  revisionId: string,
  cfg: ConfigIA,
  usuario: string,
  opciones: { reanudar?: string } = {},
  avance: Avance = sinAvance,
): Promise<string> {
  const rev = obtenerRevision(db, revisionId);
  if (!rev) throw new Error("La revisión no existe");
  if (!rev.requisitos_aprobados_en)
    throw new Error(
      "Falta aprobar los requisitos antes de ejecutar el análisis.",
    );
  const reqs = requisitosDe(db, revisionId);

  let corrida: FilaCorrida | undefined;
  if (opciones.reanudar) {
    corrida = obtenerCorrida(db, opciones.reanudar);
    if (!corrida || corrida.revision_id !== revisionId)
      throw new Error("La corrida a reanudar no existe");
    actualizarCorrida(db, corrida.id, { estado: "en_curso", error: null });
  } else {
    const id = idCorrida();
    db.prepare(
      `INSERT INTO qc_corridas (id, revision_id, iniciada_en, estado, proveedor, modelo, usuario, versiones) VALUES (?, ?, ?, 'en_curso', ?, ?, ?, ?)`,
    ).run(
      id,
      revisionId,
      ahoraISO(),
      cfg.proveedor,
      cfg.modelo,
      usuario,
      JSON.stringify(versionesUsadas()),
    );
    corrida = obtenerCorrida(db, id)!;
  }
  const corridaId = corrida.id;
  let usoEtapas = json<Record<string, Uso>>(corrida.uso, {});
  const vacio = (): Uso => ({
    llamadas: 0,
    entrada: 0,
    salida: 0,
    costo_usd: 0,
  });
  const progreso = (etapa: string, texto: string) => {
    actualizarCorrida(db, corridaId, { etapa, progreso: texto });
    avance(texto);
  };

  try {
    const docs = documentosDe(db, revisionId);
    const expediente = docs.filter(
      (d) =>
        d.rol === "expediente" && !d.duplicado_de && d.estado === "procesado",
    );
    if (expediente.length === 0)
      throw new Error("Cargue y procese al menos un documento del expediente.");

    // ---- Etapa 8: evidencias, una llamada por documento (por lotes de páginas)
    const traducidos = new Set(
      docs.filter((d) => d.traduccion_de).map((d) => d.traduccion_de!),
    );
    const aExtraer = expediente.filter((d) => !traducidos.has(d.codigo)); // si hay traducción, la evidencia sale de ella
    const resumenReqs = reqs
      .filter(
        (r) =>
          r.categoria !== "informativo" &&
          r.categoria !== "obligacion_ejecucion",
      )
      .map((r) => ({
        requirement_id: r.codigo,
        condition: r.condicion || r.descripcion,
        expected_documents: json<string[]>(r.documentos_esperados, []),
      }));
    let n = (
      db
        .prepare("SELECT COUNT(*) n FROM qc_evidencias WHERE corrida_id = ?")
        .get(corridaId) as { n: number }
    ).n;
    const insEv = db.prepare(
      `INSERT INTO qc_evidencias (corrida_id, codigo, documento, pagina, extracto, datos, fecha_doc, emisor, requisitos, confianza, origen_ocr, contradicciones)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (let i = 0; i < aExtraer.length; i++) {
      const d = aExtraer[i]!;
      const ya = db
        .prepare(
          "SELECT COUNT(*) n FROM qc_evidencias WHERE corrida_id = ? AND documento = ?",
        )
        .get(corridaId, d.codigo) as { n: number };
      if (ya.n > 0) continue;
      const paginas = textoPagina(db, d);
      const porPagina = new Map(paginas.map((p) => [p.pagina, p]));
      // Trozos de hasta PAGINAS_POR_LLAMADA páginas y sin pasar el tamaño que admite el proveedor.
      const trozos: typeof paginas[] = [];
      for (const p of paginas) {
        const ultimo = trozos.at(-1);
        const tam = ultimo?.reduce((n, x) => n + x.texto.length, 0) ?? Infinity;
        if (!ultimo || ultimo.length >= PAGINAS_POR_LLAMADA || tam + p.texto.length > caracteresPorLlamada(cfg)) trozos.push([p]);
        else ultimo.push(p);
      }
      for (const trozo of trozos) {
        progreso(
          "evidencias",
          `Leyendo evidencias: documento ${i + 1} de ${aExtraer.length} (${d.nombre_original})`,
        );
        const r = await pedir(
          cfg,
          "evidence_extractor",
          {
            documento: {
              codigo: d.codigo,
              tipo: d.tipo,
              idioma: d.idioma,
              fecha: d.fecha_doc,
            },
            paginas: trozo.map((p) => ({
              pagina: p.pagina,
              texto: p.texto,
              origen: p.origen,
            })),
            requisitos: resumenReqs,
          },
          esquemaListaEvidencias,
        );
        usoEtapas = {
          ...usoEtapas,
          evidencias: sumarUso(
            usoEtapas.evidencias ?? vacio(),
            cfg.modelo,
            r.uso,
          ),
        };
        db.transaction(() => {
          for (const ev of r.datos.evidences) {
            const pg = porPagina.get(ev.page);
            if (
              !pg ||
              !fragmentoEnTexto(
                ev.excerpt,
                pg.texto,
                pg.origen === "ocr" ? REGLAS.coincidencia_minima : 0.98,
              )
            )
              continue; // cita no verificable: se descarta
            n++;
            insEv.run(
              corridaId,
              `EVI-${String(n).padStart(4, "0")}`,
              d.codigo,
              ev.page,
              ev.excerpt,
              JSON.stringify(ev.extracted_data),
              ev.document_date ?? d.fecha_doc ?? null,
              ev.issuer ?? d.emisor ?? null,
              JSON.stringify(ev.related_requirement_ids),
              ev.confidence,
              pg.origen === "ocr" ? 1 : 0,
              JSON.stringify(ev.contradictions),
            );
          }
        })();
        actualizarCorrida(db, corridaId, { uso: usoEtapas });
      }
    }

    // ---- Etapas 9 a 11: evaluación por requisito
    const evidencias = evidenciasDe(db, corridaId);
    const tipoDeDoc = new Map(docs.map((d) => [d.codigo, d.tipo]));
    const idDeDoc = new Map(docs.map((d) => [d.codigo, d]));
    const duplicados = new Set(
      docs.filter((d) => d.duplicado_de).map((d) => d.codigo),
    );
    const sinTraduccion = docs.filter(
      (d) =>
        d.rol === "expediente" &&
        d.idioma &&
        d.idioma !== "es" &&
        d.idioma !== "otro" &&
        !traducidos.has(d.codigo) &&
        !d.traduccion_de,
    );
    const evaluables = reqs.filter(
      (r) =>
        r.categoria === "admision" ||
        r.categoria === "calificacion" ||
        r.categoria === "factor_evaluacion",
    );
    const inventario = docs.map((d) => ({
      document_id: d.codigo,
      tipo: d.tipo,
      legibilidad: d.legibilidad,
      idioma: d.idioma,
      falta_traduccion: sinTraduccion.some((s) => s.codigo === d.codigo),
    }));

    for (let i = 0; i < evaluables.length; i++) {
      const r = evaluables[i]!;
      if (evaluacion(db, corridaId, r.codigo)) continue; // reanudación
      progreso(
        "evaluacion",
        `Evaluando requisito ${i + 1} de ${evaluables.length} (${r.codigo})`,
      );
      const esperados = json<string[]>(r.documentos_esperados, []);
      const candidatas = evidencias
        .filter((e) => !duplicados.has(e.documento))
        .filter(
          (e) =>
            json<string[]>(e.requisitos, []).includes(r.codigo) ||
            esperados.includes(tipoDeDoc.get(e.documento) ?? ""),
        )
        .sort((a, b) => (b.confianza ?? 0) - (a.confianza ?? 0))
        .slice(0, 12);
      const porCodigoEv = new Map(candidatas.map((e) => [e.codigo, e]));
      const datos = {
        requisito: {
          requirement_id: r.codigo,
          category: r.categoria,
          eliminatory: !!r.eliminatorio,
          description: r.descripcion,
          condition: r.condicion,
          requested_evidence: r.evidencia_pedida,
          expected_documents: esperados,
          compliance_criterion: r.criterio,
          numeric: numerico(r),
          validity: vigencia(r),
        },
        evidencias_candidatas: candidatas.map((e) => ({
          evidence_id: e.codigo,
          document_id: e.documento,
          page: e.pagina,
          excerpt: e.extracto,
          extracted_data: json(e.datos, {}),
          confidence: e.confianza,
          origen: e.origen_ocr ? "ocr" : "texto",
        })),
        inventario,
        fecha_presentacion: rev.fecha_presentacion,
      };

      let estado: Estado;
      let razon: string;
      let citas: {
        evidence_id: string;
        document_id: string;
        page: number;
        excerpt: string;
      }[] = [];
      let faltante: string[] = [];
      let contradicciones: string[] = [];
      let confianza: number | null = null;
      let intentos = 1;
      let excepcion: string | null = null;
      let version: string | null = null;
      try {
        const res = await pedir(
          cfg,
          "compliance_evaluator",
          datos,
          esquemaEvaluacionIA,
          (v) => {
            if (v.status === "CUMPLE" && v.evidence.length === 0)
              return "Un CUMPLE necesita al menos una evidencia citada.";
            for (const c of v.evidence) {
              const e = porCodigoEv.get(c.evidence_id);
              if (!e)
                return `La evidencia ${c.evidence_id} no está entre las candidatas.`;
              if (e.documento !== c.document_id || e.pagina !== c.page)
                return `La evidencia ${c.evidence_id} no corresponde al documento ${c.document_id}, página ${c.page}.`;
              const doc = idDeDoc.get(c.document_id);
              const pg = doc ? paginaDe(db, doc.id, c.page) : undefined;
              if (!pg)
                return `La página ${c.page} del documento ${c.document_id} no existe.`;
              if (
                !fragmentoEnTexto(
                  c.excerpt,
                  pg.texto,
                  pg.origen === "ocr" ? REGLAS.coincidencia_minima : 0.98,
                )
              )
                return `El fragmento citado de ${c.evidence_id} no aparece en la página ${c.page}.`;
            }
            return null;
          },
        );
        usoEtapas = {
          ...usoEtapas,
          evaluacion: sumarUso(
            usoEtapas.evaluacion ?? vacio(),
            cfg.modelo,
            res.uso,
          ),
        };
        ({
          status: estado,
          reason: razon,
          evidence: citas,
          missing_evidence: faltante,
          contradictions: contradicciones,
        } = res.datos);
        confianza = res.datos.confidence;
        intentos = res.intentos;
        version = res.version;
      } catch (e) {
        estado = "NO DETERMINABLE";
        razon =
          "La evaluación automática no produjo una respuesta válida; requiere revisión humana.";
        excepcion = e instanceof Error ? e.message : String(e);
      }

      // Comparaciones numéricas y de vigencia, hechas por código
      const citadasNum: EvidenciaNumerica[] = citas
        .map((c) => porCodigoEv.get(c.evidence_id))
        .filter((e): e is NonNullable<typeof e> => !!e)
        .map((e) => ({
          codigo: e.codigo,
          documento: e.documento,
          datos: json<Record<string, unknown>>(e.datos, {}),
        }));
      const reqNum = numerico(r);
      const reqVig = vigencia(r);
      const chkNum = reqNum
        ? chequeoNumerico(reqNum, citadasNum, duplicados)
        : null;
      const chkVig = reqVig
        ? chequeoVigencia(reqVig, citadasNum, rev.fecha_presentacion)
        : null;
      if (excepcion === null) {
        const rec = reconciliar(estado, chkNum, chkVig);
        estado = rec.estado;
        contradicciones = [...contradicciones, ...rec.contradicciones];
        if (chkNum)
          razon = `${razon} Cálculo: ${chkNum.offered} ${chkNum.unit} frente a ${chkNum.required} ${chkNum.unit} exigidos.`;
        if (chkVig && !chkVig.vigente)
          razon = `${razon} Algún documento vence antes de ${chkVig.fecha_referencia}.`;
      }
      if (estado === "NO DETERMINABLE" && sinTraduccion.length > 0) {
        faltante = [
          ...faltante,
          ...sinTraduccion.map(
            (s) =>
              `Traducción de «${s.nombre_original}» (documento en ${s.idioma === "zh" ? "chino" : s.idioma === "en" ? "inglés" : "otro idioma"})`,
          ),
        ];
      }
      if (
        citas.some((c) => porCodigoEv.get(c.evidence_id)?.origen_ocr) &&
        reqNum
      ) {
        contradicciones = [
          ...contradicciones,
          "Una cifra proviene de un documento reconocido por OCR: confirme el monto sobre la imagen del folio.",
        ];
      }

      db.prepare(
        `INSERT INTO qc_evaluaciones (corrida_id, requisito, estado, razon, evidencia, faltante, contradicciones, chequeo_numerico, chequeo_vigencia,
           confianza, intentos, excepcion, instruccion, evaluada_en)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        corridaId,
        r.codigo,
        estado,
        razon,
        JSON.stringify(citas),
        JSON.stringify(faltante),
        JSON.stringify(contradicciones),
        chkNum ? JSON.stringify(chkNum) : null,
        chkVig ? JSON.stringify(chkVig) : null,
        confianza,
        intentos,
        excepcion,
        version,
        ahoraISO(),
      );
      actualizarCorrida(db, corridaId, { uso: usoEtapas });
    }

    // ---- Etapa 12: veredicto
    progreso("veredicto", "Calculando el veredicto");
    const total = Object.values(usoEtapas).reduce((a, u) => a + u.costo_usd, 0);
    actualizarCorrida(db, corridaId, {
      uso: { ...usoEtapas, total_usd: Math.round(total * 10000) / 10000 },
    });
    guardarVeredicto(db, corridaId);
    actualizarCorrida(db, corridaId, {
      estado: "terminada",
      terminada_en: ahoraISO(),
      etapa: "listo",
      progreso: "Análisis terminado",
    });
    bitacora(
      db,
      revisionId,
      corridaId,
      "corrida_terminada",
      "corrida",
      null,
      null,
      corridaId,
      null,
      usuario,
    );
  } catch (e) {
    actualizarCorrida(db, corridaId, {
      estado: "fallida",
      error: e instanceof Error ? e.message : String(e),
      terminada_en: ahoraISO(),
    });
    throw e;
  }
  return corridaId;
}

// ====================================================================== revisión humana

export function corregirEvaluacion(
  db: DB,
  corridaId: string,
  requisito: string,
  estado: Estado,
  motivo: string,
  usuario: string,
) {
  const motivoLimpio = motivo.trim();
  if (motivoLimpio.length < 5)
    throw new Error("El motivo de la corrección es obligatorio.");
  const c = obtenerCorrida(db, corridaId);
  const ev = evaluacion(db, corridaId, requisito);
  if (!c || !ev) throw new Error("La evaluación no existe.");
  const antes = estadoEfectivo(ev);
  db.transaction(() => {
    db.prepare(
      `UPDATE qc_evaluaciones SET correccion_estado = ?, correccion_motivo = ?, correccion_autor = ?, correccion_en = ? WHERE corrida_id = ? AND requisito = ?`,
    ).run(estado, motivoLimpio, usuario, ahoraISO(), corridaId, requisito);
    bitacora(
      db,
      c.revision_id,
      corridaId,
      "resultado_corregido",
      requisito,
      "estado",
      antes,
      estado,
      motivoLimpio,
      usuario,
    );
    guardarVeredicto(db, corridaId);
  })();
}

export async function analizarFalla(
  db: DB,
  corridaId: string,
  requisito: string,
  cfg: ConfigIA,
): Promise<void> {
  const c = obtenerCorrida(db, corridaId);
  const ev = evaluacion(db, corridaId, requisito);
  if (!c || !ev) throw new Error("La evaluación no existe.");
  const req = db
    .prepare("SELECT * FROM qc_requisitos WHERE revision_id = ? AND codigo = ?")
    .get(c.revision_id, requisito) as FilaRequisito;
  const citas = json<{ document_id: string; page: number; excerpt: string }[]>(
    ev.evidencia,
    [],
  );
  const r = await pedir(
    cfg,
    "failure_analyzer",
    {
      requisito: { descripcion: req.descripcion, condicion: req.condicion },
      evaluacion: {
        estado: ev.estado,
        reason: ev.razon,
        missing_evidence: json(ev.faltante, []),
        contradictions: json(ev.contradicciones, []),
      },
      evidencias: citas,
    },
    esquemaAnalisisFalla,
  );
  db.prepare(
    "UPDATE qc_evaluaciones SET analisis_falla = ? WHERE corrida_id = ? AND requisito = ?",
  ).run(JSON.stringify(r.datos), corridaId, requisito);
}
