import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Las instrucciones para la IA viven en `prompt_systems/*.md`, fuera del código. El programa solo las carga,
 * antepone las reglas globales, inserta los datos de entrada y registra la versión usada.
 */

const RAIZ = path.join(process.cwd(), 'prompt_systems');
const SECCIONES = [
  'Objetivo',
  'Rol',
  'Datos de entrada',
  'Tarea',
  'Reglas de ejecución',
  'Restricciones',
  'Formato de salida',
  'Criterios de validación',
];

const RUTAS: Record<string, string> = {
  document_classifier: 'documentos/document_classifier.md',
  requirements_extractor: 'requisitos/requirements_extractor.md',
  evidence_extractor: 'evidencias/evidence_extractor.md',
  compliance_evaluator: 'evaluacion/compliance_evaluator.md',
  failure_analyzer: 'analisis/failure_analyzer.md',
  personal_extractor: 'plantel/personal_extractor.md',
  certificate_reader: 'certificados/certificate_reader.md',
  lector_portal: 'oportunidades/lector_portal.md',
};

export interface Instruccion {
  id: string;
  version: string;
  nombre: string;
  maxTokens: number;
  cuerpo: string;
}

export interface Peticion {
  id: string;
  version: string;
  maxTokens: number;
  sistema: string;
  usuario: string;
}

export function leerFrontMatter(texto: string): { meta: Record<string, string>; cuerpo: string } {
  const m = texto.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error('La instrucción no tiene encabezado (front matter)');
  const meta: Record<string, string> = {};
  for (const linea of m[1]!.split('\n')) {
    const i = linea.indexOf(':');
    if (i > 0) meta[linea.slice(0, i).trim()] = linea.slice(i + 1).trim();
  }
  return { meta, cuerpo: m[2]! };
}

export function cargarInstruccion(id: string, raiz = RAIZ): Instruccion {
  const ruta = RUTAS[id];
  if (!ruta) throw new Error(`Instrucción desconocida: ${id}`);
  const { meta, cuerpo } = leerFrontMatter(readFileSync(path.join(raiz, ruta), 'utf8'));
  for (const s of SECCIONES) {
    if (!new RegExp(`^## ${s}\\s*$`, 'm').test(cuerpo)) throw new Error(`A la instrucción ${id} le falta la sección «${s}»`);
  }
  if (!meta.version || !meta.id) throw new Error(`La instrucción ${id} no declara id y versión`);
  return { id: meta.id, version: meta.version, nombre: meta.name ?? id, maxTokens: Number(meta.max_tokens ?? 2000), cuerpo };
}

export function reglasGlobales(raiz = RAIZ): string {
  return readFileSync(path.join(raiz, 'global', 'global_rules.md'), 'utf8');
}

/** Compone la petición: reglas globales + instrucción como sistema; datos en un bloque delimitado como usuario. */
export function componer(id: string, datos: unknown, retroalimentacion?: string, raiz = RAIZ): Peticion {
  const ins = cargarInstruccion(id, raiz);
  const usuario =
    `<input>\n${JSON.stringify(datos)}\n</input>` +
    (retroalimentacion ? `\n\nLa respuesta anterior no fue válida: ${retroalimentacion}\nCorrígela y responde solo con JSON válido.` : '');
  return { id: ins.id, version: ins.version, maxTokens: ins.maxTokens, sistema: `${reglasGlobales(raiz)}\n\n${ins.cuerpo}`, usuario };
}

/** Extrae el primer objeto JSON equilibrado del texto de la respuesta. */
export function extraerJson(texto: string): unknown {
  const limpio = texto.replace(/```(?:json)?/gi, '');
  const inicio = limpio.indexOf('{');
  if (inicio < 0) throw new Error('La respuesta no contiene JSON');
  let nivel = 0;
  let enCadena = false;
  let escape = false;
  for (let i = inicio; i < limpio.length; i++) {
    const c = limpio[i]!;
    if (enCadena) {
      if (escape) escape = false;
      else if (c === '\\') escape = true;
      else if (c === '"') enCadena = false;
      continue;
    }
    if (c === '"') enCadena = true;
    else if (c === '{') nivel++;
    else if (c === '}' && --nivel === 0) return JSON.parse(limpio.slice(inicio, i + 1));
  }
  throw new Error('El JSON de la respuesta está incompleto');
}
