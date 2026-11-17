import { normalizar } from '../texto';

/**
 * Proveedor simulado: NO usa inteligencia artificial. Responde por palabras clave y expresiones regulares
 * con el mismo formato que la IA real, para recorrer el flujo, las pantallas y las pruebas sin costo.
 * Sus resultados no sirven para evaluar propuestas reales.
 */

interface Cruda {
  texto: string;
  entrada: number;
  salida: number;
}

const MESES: Record<string, string> = {
  enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06',
  julio: '07', agosto: '08', setiembre: '09', septiembre: '09', octubre: '10', noviembre: '11', diciembre: '12',
};

/** Fechas de un texto en formato AAAA-MM-DD (admite dd/mm/aaaa, aaaa-mm-dd y «12 de marzo de 2024»). */
export function fechasEn(texto: string): string[] {
  const salida: string[] = [];
  for (const m of texto.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) salida.push(m[0]);
  for (const m of texto.matchAll(/\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})\b/g)) salida.push(`${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`);
  for (const m of normalizar(texto).matchAll(/\b(\d{1,2}) de ([a-z]+) (?:de |del )?(\d{4})\b/g)) {
    const mes = MESES[m[2]!];
    if (mes) salida.push(`${m[3]}-${mes}-${m[1]!.padStart(2, '0')}`);
  }
  return salida;
}

/** Montos de un texto como números. «S/ 1 250 000.50», «US$ 85,000». */
export function montosEn(texto: string): { valor: number; moneda: 'PEN' | 'USD' }[] {
  const salida: { valor: number; moneda: 'PEN' | 'USD' }[] = [];
  for (const m of texto.matchAll(/(S\/\.?|PEN|US\$|USD|\$)\s*([\d][\d.,\s]*\d)/gi)) {
    const bruto = m[2]!.replace(/\s/g, '');
    let limpio = bruto;
    if (/,\d{2}$/.test(bruto) && bruto.includes('.')) limpio = bruto.replace(/\./g, '').replace(',', '.');
    else limpio = bruto.replace(/,/g, '');
    const valor = Number(limpio);
    if (Number.isFinite(valor)) salida.push({ valor, moneda: /^s\/|pen/i.test(m[1]!) ? 'PEN' : 'USD' });
  }
  return salida;
}

const aTipo = (rol: string, texto: string): string => {
  const t = normalizar(texto);
  if (rol === 'bases') {
    if (/bases integradas/.test(t)) return 'bases_integradas';
    if (/absolucion de (consultas|observaciones)|pliego de absolucion/.test(t)) return 'absolucion_consultas';
    return 'bases_administrativas';
  }
  if (/constancia.*(rnp|registro nacional de proveedores)|(rnp|registro nacional de proveedores).*constancia/.test(t)) return 'constancia_rnp';
  if (/vigencia de poder/.test(t)) return 'vigencia_poder';
  if (/declaracion jurada/.test(t)) return 'declaracion_jurada';
  if (/\banexo n/.test(t)) return 'anexo';
  if (/titulo profesional|titulo de ingeniero/.test(t)) return 'titulo_profesional';
  if (/habilitacion|colegio de ingenieros/.test(t)) return 'habilitacion_profesional';
  if (/curriculum/.test(t)) return 'curriculum';
  if (/conformidad/.test(t)) return 'conformidad';
  if (/orden de (compra|servicio)/.test(t)) return 'orden_compra_servicio';
  if (/factura|recibo por honorarios|comprobante de pago/.test(t)) return 'comprobante_pago';
  if (/contrato/.test(t)) return 'contrato';
  if (/certificado/.test(t)) return 'certificado';
  if (/constancia/.test(t)) return 'constancia';
  return 'otros';
};

function clasificar(d: { nombre_archivo: string; rol: string; paginas: { texto: string }[] }) {
  const texto = `${d.nombre_archivo}\n${d.paginas.map((p) => p.texto).join('\n').slice(0, 4000)}`;
  const fecha = fechasEn(texto)[0] ?? null;
  return { doc_type: aTipo(d.rol, texto), date: fecha, issuer: null, confidence: 0.55, observations: 'Clasificación simulada por palabras clave.' };
}

// -------------------------------------------------------------------------------- requisitos

const PALABRAS_REQUISITO = /\b(debe|debera|deberan|acreditar|acredite|acreditara|presentar|presentara|requiere|exige|minimo|contar con|vigente|vigencia|experiencia|declaracion jurada|anexo|rnp|poder)\b/;

function documentosEsperados(t: string): string[] {
  const r = new Set<string>();
  if (/rnp|registro nacional de proveedores/.test(t)) r.add('constancia_rnp');
  if (/poder|representante legal/.test(t)) r.add('vigencia_poder');
  if (/declaracion jurada/.test(t)) r.add('declaracion_jurada');
  if (/anexo/.test(t)) r.add('anexo');
  if (/titulo/.test(t)) r.add('titulo_profesional');
  if (/colegiatura|habilitacion|colegiado/.test(t)) r.add('habilitacion_profesional');
  if (/experiencia/.test(t)) ['contrato', 'conformidad', 'certificado', 'constancia'].forEach((x) => r.add(x));
  if (/curriculum|personal clave|plantel/.test(t)) r.add('curriculum');
  return [...r];
}

function requisitosDe(d: { paginas: { document_id: string; pagina: number; texto: string }[] }) {
  const lista: Record<string, unknown>[] = [];
  const vistos = new Set<string>();
  for (const p of d.paginas) {
    for (const linea of p.texto.split('\n')) {
      const t = linea.trim().replace(/\s+/g, ' ');
      if (t.length < 25) continue;
      const n = normalizar(t);
      const numeral = t.match(/^(\d+(?:\.\d+)*)[.)]?\s+\S/)?.[1];
      if (!numeral || !PALABRAS_REQUISITO.test(n)) continue;
      if (vistos.has(n)) continue;
      vistos.add(n);

      const categoria = /factor de evaluacion|puntaje|puntos/.test(n)
        ? 'factor_evaluacion'
        : /durante la ejecucion|penalidad|plazo de ejecucion/.test(n)
          ? 'obligacion_ejecucion'
          : /experiencia|personal clave|plantel|ingeniero|especialista|equipamiento/.test(n)
            ? 'calificacion'
            : 'admision';

      let numerico: Record<string, unknown> | null = null;
      const monto = montosEn(t)[0];
      const tiempo = n.match(/(\d+)\s*(anos|ano|meses|mes)\b/);
      if (monto && /experiencia|facturacion|equivalente|minimo/.test(n)) {
        numerico = { kind: 'min', value: monto.valor, unit: monto.moneda, aggregation: 'sum' };
      } else if (tiempo && /experiencia/.test(n)) {
        numerico = { kind: 'min', value: Number(tiempo[1]), unit: tiempo[2]!.startsWith('mes') ? 'meses' : 'años', aggregation: 'union_days' };
      }
      lista.push({
        category: categoria,
        description: t.replace(/^\d+(?:\.\d+)*[.)]?\s+/, '').slice(0, 300),
        condition: t.slice(0, 400),
        requested_evidence: documentosEsperados(n).join(', ') || 'Documento que acredite el requisito',
        expected_documents: documentosEsperados(n),
        compliance_criterion: 'Debe acreditarse documentalmente según el numeral indicado.',
        numeric: numerico,
        validity: /vigente|vigencia/.test(n) ? { must_be_valid_at: 'fecha_presentacion' } : null,
        source_refs: [{ document_id: p.document_id, page: p.pagina, section: numeral }],
        bases_version: null,
      });
      if (lista.length >= 80) return { requirements: lista };
    }
  }
  return { requirements: lista };
}

// -------------------------------------------------------------------------------- evidencias

interface ReqResumen {
  requirement_id: string;
  condition: string;
  expected_documents: string[];
}

const claves = (t: string) => [...new Set(normalizar(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 5))];

function evidenciasDe(d: { documento: { tipo: string | null }; paginas: { pagina: number; texto: string }[]; requisitos: ReqResumen[] }) {
  const reqs = d.requisitos.map((r) => ({ ...r, palabras: claves(r.condition) }));
  const evidencias: Record<string, unknown>[] = [];
  const vistos = new Set<string>();
  for (const p of d.paginas) {
    for (const linea of p.texto.split('\n')) {
      const t = linea.trim().replace(/\s+/g, ' ');
      if (t.length < 15 || vistos.has(t)) continue;
      const n = new Set(claves(t));
      const relacionados = reqs.filter((r) => {
        const comunes = r.palabras.filter((w) => n.has(w)).length;
        const tipoCoincide = d.documento.tipo ? r.expected_documents.includes(d.documento.tipo) : false;
        return comunes >= 2 || (tipoCoincide && comunes >= 1);
      });
      if (relacionados.length === 0) continue;
      vistos.add(t);

      const fechas = fechasEn(t);
      const montos = montosEn(t).sort((a, b) => b.valor - a.valor);
      const datos: Record<string, unknown> = {};
      if (montos[0]) {
        datos.monto = montos[0].valor;
        datos.moneda = montos[0].moneda;
      }
      const periodo = normalizar(t).match(/(?:del|desde(?: el)?)\s+(.+?)\s+(?:al|hasta(?: el)?)\s+(.+)/);
      if (periodo) {
        const ini = fechasEn(periodo[1]!)[0];
        const fin = fechasEn(periodo[2]!)[0];
        if (ini && fin) {
          datos.fecha_inicio = ini;
          datos.fecha_fin = fin;
        }
      }
      if (/vigente hasta|vigencia hasta|valido hasta|vence/.test(normalizar(t)) && fechas.length) datos.vigencia_hasta = fechas[fechas.length - 1];
      const ruc = t.match(/\b(?:10|20)\d{9}\b/g);
      if (ruc) datos.ruc = ruc;
      const cip = t.match(/\bCIP\s*(?:N[°º.]?\s*)?(\d{4,6})/i);
      if (cip) datos.colegiatura = cip[1];
      evidencias.push({
        page: p.pagina,
        excerpt: t.slice(0, 400),
        extracted_data: datos,
        document_date: fechas[0] ?? null,
        issuer: null,
        related_requirement_ids: relacionados.map((r) => r.requirement_id),
        confidence: 0.6,
        contradictions: [],
      });
      if (evidencias.length >= 40) return { evidences: evidencias };
    }
  }
  return { evidences: evidencias };
}

// -------------------------------------------------------------------------------- evaluación

interface EvidCand {
  evidence_id: string;
  document_id: string;
  page: number;
  excerpt: string;
  extracted_data: Record<string, unknown>;
  confidence?: number;
}

function evaluar(d: { requisito: { description: string; requested_evidence?: string; numeric?: unknown }; evidencias_candidatas: EvidCand[] }) {
  const cands = d.evidencias_candidatas;
  if (cands.length === 0) {
    return {
      status: 'NO DETERMINABLE',
      reason: 'No se encontró evidencia en el expediente para este requisito.',
      evidence: [],
      missing_evidence: [d.requisito.requested_evidence || d.requisito.description],
      contradictions: [],
      confidence: 0.4,
    };
  }
  const usar = d.requisito.numeric ? cands : [...cands].sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0)).slice(0, 2);
  return {
    status: 'CUMPLE',
    reason: d.requisito.numeric
      ? 'Se encontraron evidencias; el sistema calcula la suma y la compara con el mínimo exigido.'
      : 'El expediente contiene un fragmento que corresponde a lo solicitado (evaluación simulada por palabras clave).',
    evidence: usar.map((e) => ({ evidence_id: e.evidence_id, document_id: e.document_id, page: e.page, excerpt: e.excerpt })),
    missing_evidence: [],
    contradictions: [],
    confidence: 0.55,
  };
}

function analizarFalla(d: { requisito: { description: string }; evaluacion: { reason?: string; missing_evidence?: string[] }; evidencias: { document_id: string; page: number; excerpt: string }[] }) {
  return {
    what_bases_require: d.requisito.description,
    evidence_found: d.evidencias.map((e) => `${e.document_id}, página ${e.page}: ${e.excerpt}`.slice(0, 300)),
    gap: d.evaluacion.reason ?? 'La evidencia disponible no permite acreditar el requisito.',
    related_documents: d.evidencias.map((e) => ({ document_id: e.document_id, page: e.page })),
    what_to_review: ['Revisar los documentos citados contra el numeral de las bases.', ...(d.evaluacion.missing_evidence ?? []).map((m) => `Verificar si existe: ${m}`)],
  };
}

/**
 * Lee los puestos de un texto de personal sin IA: una línea por puesto, los años de la frase.
 * Sirve para que el plantel funcione antes de que GBO tenga la clave, y para las pruebas.
 */
function personalDe(d: { texto: string; cargos_conocidos?: string[] }): unknown {
  const conocidos = d.cargos_conocidos ?? [];
  const puestos = d.texto
    .split(/\r?\n+/)
    .map((l) => l.replace(/^\s*(?:[-*\u2022]|\(?\d+[.)]|[a-z][.)])\s*/i, '').trim())
    .filter((l) => l.length > 6 && /(especialista|jefe|ingenier|residente|supervisor|responsable|asistente|t[eé]cnico|arque[oó]log|soci[oa]l|ambiental)/i.test(l))
    .slice(0, 30)
    .map((linea) => {
      const anios = /(\d+(?:[.,]\d+)?)\s*(?:\(\s*\w+\s*\)\s*)?a[ñn]os?/i.exec(linea);
      const meses = /(\d+)\s*meses/i.exec(linea);
      const corte = linea.search(/[,;:.]|\s-\s/);
      const cabeza = (corte > 3 ? linea.slice(0, corte) : linea).trim();
      const resto = corte > 3 ? linea.slice(corte + 1).trim() : '';
      const cargo = conocidos.find((c) => cabeza.toLowerCase().includes(c.toLowerCase().slice(0, 18))) ?? cabeza;
      return {
        cargo: cargo.slice(0, 80),
        perfil: resto ? resto.slice(0, 240) : null,
        anios_min: anios ? Number(anios[1]!.replace(',', '.')) : meses ? Math.round((Number(meses[1]) / 12) * 10) / 10 : null,
      };
    });
  return { puestos };
}

export function simular(id: string, datos: unknown): Cruda {
  const d = datos as never;
  let resp: unknown;
  switch (id) {
    case 'document_classifier':
      resp = clasificar(d);
      break;
    case 'requirements_extractor':
      resp = requisitosDe(d);
      break;
    case 'evidence_extractor':
      resp = evidenciasDe(d);
      break;
    case 'compliance_evaluator':
      resp = evaluar(d);
      break;
    case 'failure_analyzer':
      resp = analizarFalla(d);
      break;
    case 'personal_extractor':
      resp = personalDe(d);
      break;
    default:
      throw new Error(`El proveedor simulado no conoce la instrucción ${id}`);
  }
  const texto = JSON.stringify(resp);
  return { texto, entrada: Math.round(JSON.stringify(datos).length / 4), salida: Math.round(texto.length / 4) };
}
