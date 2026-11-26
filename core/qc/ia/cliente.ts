import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ZodType } from 'zod';
import { componer, extraerJson, type Peticion } from './instrucciones';
import { simular } from './simulado';

/**
 * Cliente de IA con tres proveedores:
 *  - claude: API de Anthropic (producción y calibración).
 *  - groq: API de Groq, compatible con la de OpenAI (pruebas con datos ficticios).
 *  - simulado: sin IA; respuestas por palabras clave, solo para recorrer el flujo y las pantallas.
 * La clave vive solo en el servidor. Cada llamada registra tokens y costo.
 */

export type Proveedor = 'claude' | 'groq' | 'simulado';

export interface Uso {
  llamadas: number;
  entrada: number;
  salida: number;
  costo_usd: number;
}

export interface ConfigIA {
  proveedor: Proveedor;
  modelo: string;
}

export function configIA(): ConfigIA {
  const elegido = (process.env.AI_PROVIDER ?? '').toLowerCase();
  const proveedor: Proveedor =
    elegido === 'groq' || elegido === 'claude' || elegido === 'simulado'
      ? elegido
      : process.env.ANTHROPIC_API_KEY
        ? 'claude'
        : 'simulado';
  const modelo =
    proveedor === 'claude'
      ? (process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5')
      : proveedor === 'groq'
        ? (process.env.GROQ_MODEL ?? 'llama-3.3-70b-versatile')
        : 'simulado';
  return { proveedor, modelo };
}

function precios(): Record<string, { entrada: number; salida: number }> {
  try {
    return JSON.parse(readFileSync(path.join(process.cwd(), 'config', 'qc_precios.json'), 'utf8'));
  } catch {
    return {};
  }
}

export const costoUsd = (modelo: string, entrada: number, salida: number): number => {
  const p = precios()[modelo];
  return p ? (entrada / 1e6) * p.entrada + (salida / 1e6) * p.salida : 0;
};

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Reintenta ante saturación (429) o fallas del servicio (5xx). Respeta el tiempo que pide el proveedor
 * (cabecera retry-after) hasta un minuto y medio por espera; si el límite es diario, avisa sin insistir.
 */
async function conReintentos(fn: () => Promise<Response>): Promise<Response> {
  let ultimo: unknown;
  for (let intento = 0; intento < 7; intento++) {
    try {
      const r = await fn();
      if (r.status === 429 || r.status >= 500) {
        const cuerpo = await r.text().catch(() => '');
        if (/per day|TPD|RPD/i.test(cuerpo))
          throw new LimiteDiario('El proveedor de IA alcanzó el límite diario de su cuenta. Vuelva a intentar mañana o use una clave con más capacidad.');
        const pedido = Number(r.headers.get('retry-after'));
        ultimo = new Error(`El servicio de IA respondió ${r.status}`);
        await espera(Math.min(90_000, Number.isFinite(pedido) && pedido > 0 ? pedido * 1000 + 500 : 2000 * 2 ** intento));
        continue;
      }
      return r;
    } catch (e) {
      if (e instanceof LimiteDiario) throw e;
      ultimo = e;
      await espera(2000 * 2 ** intento);
    }
  }
  throw ultimo instanceof Error ? ultimo : new Error('No se pudo conectar con el servicio de IA');
}

class LimiteDiario extends Error {}

/** Cuántos caracteres de documento caben en una sola llamada. Groq gratuito admite pocas palabras por minuto. */
export function caracteresPorLlamada(cfg: ConfigIA): number {
  if (cfg.proveedor === 'groq') return Number(process.env.GROQ_MAX_CARACTERES) || 14_000;
  return 60_000;
}

interface Cruda {
  texto: string;
  entrada: number;
  salida: number;
}

async function llamarClaude(p: Peticion, modelo: string): Promise<Cruda> {
  const clave = process.env.ANTHROPIC_API_KEY;
  if (!clave) throw new Error('Falta ANTHROPIC_API_KEY en el servidor');
  const base = process.env.ANTHROPIC_API_URL ?? 'https://api.anthropic.com';
  const r = await conReintentos(() =>
    fetch(`${base}/v1/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': clave, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: modelo,
        max_tokens: p.maxTokens,
        temperature: 0,
        system: p.sistema,
        messages: [{ role: 'user', content: p.usuario }],
      }),
    }),
  );
  if (!r.ok) throw new Error(`Claude respondió ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = (await r.json()) as { content: { type: string; text?: string }[]; usage?: { input_tokens: number; output_tokens: number } };
  return {
    texto: j.content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join(''),
    entrada: j.usage?.input_tokens ?? 0,
    salida: j.usage?.output_tokens ?? 0,
  };
}

/**
 * El contenido del mensaje del usuario: texto solo, o texto más una imagen.
 *
 * Con imagen el formato cambia de una cadena a una lista de partes, que es como lo piden tanto
 * Groq como Anthropic en su estilo OpenAI.
 */
function contenidoUsuario(texto: string, imagen?: string) {
  if (!imagen) return texto;
  return [
    { type: 'text', text: texto },
    { type: 'image_url', image_url: { url: imagen } },
  ];
}

async function llamarGroq(p: Peticion, modelo: string, imagen?: string): Promise<Cruda> {
  const clave = process.env.GROQ_API_KEY;
  if (!clave) throw new Error('Falta GROQ_API_KEY en el servidor');
  const r = await conReintentos(() =>
    fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${clave}` },
      body: JSON.stringify({
        model: modelo,
        temperature: 0,
        max_tokens: p.maxTokens,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: p.sistema },
          { role: 'user', content: contenidoUsuario(p.usuario, imagen) },
        ],
      }),
    }),
  );
  if (r.status === 413)
    throw new Error('Groq rechazó la llamada por tamaño. Baje GROQ_MAX_CARACTERES en el archivo .env (por ejemplo, a 8000) y vuelva a intentar.');
  if (r.status === 401) throw new Error('La clave de Groq no es válida. Revise GROQ_API_KEY en el archivo .env.');
  if (!r.ok) throw new Error(`Groq respondió ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = (await r.json()) as { choices: { message: { content: string } }[]; usage?: { prompt_tokens: number; completion_tokens: number } };
  return { texto: j.choices[0]?.message.content ?? '', entrada: j.usage?.prompt_tokens ?? 0, salida: j.usage?.completion_tokens ?? 0 };
}

export interface ResultadoLlamada<T> {
  datos: T;
  intentos: number;
  version: string;
  uso: { entrada: number; salida: number };
}

/**
 * Llama a la IA con una instrucción y valida la respuesta contra un esquema.
 * Una respuesta inválida se reintenta una vez con el error como retroalimentación; si vuelve a fallar, lanza.
 * `verificar` permite validaciones propias (referencias a páginas, documentos y fragmentos).
 */
export async function pedir<T>(
  cfg: ConfigIA,
  id: string,
  datos: unknown,
  esquema: ZodType<T>,
  verificar?: (v: T) => string | null,
  /** Imagen en data URI, para las instrucciones que leen una página en vez de su texto. */
  imagen?: string,
): Promise<ResultadoLlamada<T>> {
  let retro: string | undefined;
  let entrada = 0;
  let salida = 0;
  for (let intento = 1; intento <= 2; intento++) {
    const p = componer(id, datos, retro);
    const cruda: Cruda =
      cfg.proveedor === 'claude'
        ? await llamarClaude(p, cfg.modelo)
        : cfg.proveedor === 'groq'
          ? await llamarGroq(p, cfg.modelo, imagen)
          : simular(id, datos);
    entrada += cruda.entrada;
    salida += cruda.salida;
    try {
      const parsed = esquema.safeParse(extraerJson(cruda.texto));
      if (!parsed.success) throw new Error(parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
      const problema = verificar?.(parsed.data);
      if (problema) throw new Error(problema);
      return { datos: parsed.data, intentos: intento, version: `${p.id}@${p.version}`, uso: { entrada, salida } };
    } catch (e) {
      retro = e instanceof Error ? e.message : String(e);
      if (intento === 2) throw new Error(`Respuesta no válida tras un reintento: ${retro}`);
    }
  }
  throw new Error('Respuesta no válida');
}

export function sumarUso(acum: Uso, modelo: string, u: { entrada: number; salida: number }): Uso {
  return {
    llamadas: acum.llamadas + 1,
    entrada: acum.entrada + u.entrada,
    salida: acum.salida + u.salida,
    costo_usd: Math.round((acum.costo_usd + costoUsd(modelo, u.entrada, u.salida)) * 10000) / 10000,
  };
}
