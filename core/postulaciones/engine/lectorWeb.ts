import { configIA, pedir } from '@/core/qc/ia/cliente';
import { ADAPTADORES } from './adaptadores';
import { Respuesta, textoDePagina, type Lector } from './fuentesWeb';

/**
 * El lector de verdad: abre la página en un navegador y le pide al modelo que extraiga las
 * convocatorias del texto resultante.
 *
 * Tiene que ser un navegador y no un `fetch`. Comprobado el 2026-12-03 contra los nueve
 * portales: UNGM devuelve 12.524 caracteres de menú y el Banco Mundial 467 que dicen
 * «Loading…», mientras que en Chrome las dos páginas muestran la tabla de avisos entera. Esos
 * listados los arma JavaScript después de cargar, así que sin ejecutarlo no hay nada que leer.
 * Es, además, la razón por la que un chatbot sí los lee: también renderiza.
 *
 * El navegador se abre una vez para todo el barrido y se cierra con `cerrar()`.
 */

type Navegador = { newPage: () => Promise<any>; close: () => Promise<void> };

const ESPERA_MS = Number(process.env.PORTAL_ESPERA_MS) || 20_000;

export function lectorReal(): Lector {
  let navegador: Navegador | null = null;

  const abrir = async (): Promise<Navegador> => {
    if (navegador) return navegador;
    const { chromium } = await import('playwright');
    navegador = (await chromium.launch({ headless: true })) as unknown as Navegador;
    return navegador;
  };

  return {
    async traer(url, fuente) {
      // Una fuente con adaptador publica datos: se bajan tal cual, sin navegador.
      if (fuente && ADAPTADORES[fuente.adaptador]) {
        const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(ESPERA_MS) });
        if (!r.ok) throw new Error(`la fuente respondió ${r.status}`);
        return await r.text();
      }
      const pagina = await (await abrir()).newPage();
      try {
        await pagina.goto(url, { waitUntil: 'domcontentloaded', timeout: ESPERA_MS });
        // El listado llega después del documento. Se espera a que la red se calme y, si no se
        // calma nunca —hay portales con sondeos permanentes—, se sigue con lo que haya.
        await pagina.waitForLoadState('networkidle', { timeout: ESPERA_MS }).catch(() => {});
        const html = (await pagina.content()) as string;
        // Se entrega la página entera: trocearla para que entre en el modelo es cosa del motor.
        return textoDePagina(html);
      } finally {
        await pagina.close().catch(() => {});
      }
    },

    async extraer(datos) {
      const adaptador = ADAPTADORES[datos.fuente.adaptador];
      if (adaptador) return { convocatorias: adaptador(JSON.parse(datos.texto)) };
      const { datos: v } = await pedir(configIA(), 'lector_portal', datos, Respuesta);
      return v;
    },

    async cerrar() {
      await navegador?.close().catch(() => {});
      navegador = null;
    },
  };
}
