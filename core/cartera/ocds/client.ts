/**
 * Cliente HTTP para la API OCDS de contrataciones abiertas del OECE.
 * Implementa 3 reintentos con espera exponencial y tiempo límite de 20 segundos.
 *
 * El cliente se identifica con su propio nombre y un correo de contacto (decisión 23): presentarse
 * como un navegador para sortear un filtro no es aceptable. El correo se toma de
 * CARTERA_CONTACTO; si el portal bloquea al servidor, se pide acceso al OECE.
 */

const BASE_DEFAULT = 'https://contratacionesabiertas.oece.gob.pe/api/v1';
const CONTACTO_DEFAULT = 'contacto@gboingenieros.com';
const userAgentPorDefecto = () => `GBO-Cartera/1.0 (+${process.env.CARTERA_CONTACTO ?? CONTACTO_DEFAULT})`;

export interface OcdsItem {
  id?: string;
  description?: string;
  statusDetails?: string;
}

export interface OcdsDocument {
  id?: string;
  documentType?: string;
  title?: string;
  description?: string;
  url?: string;
  datePublished?: string;
  format?: string;
}

export interface OcdsPeriod {
  startDate?: string;
  endDate?: string;
}

export interface OcdsValue {
  amount?: number;
  currency?: string;
}

export interface OcdsTender {
  id?: string;
  title?: string;
  description?: string;
  procuringEntity?: { id?: string; name?: string };
  datePublished?: string;
  procurementMethodDetails?: string;
  mainProcurementCategory?: string;
  value?: OcdsValue;
  enquiryPeriod?: OcdsPeriod;
  tenderPeriod?: OcdsPeriod;
  awardPeriod?: OcdsPeriod;
  items?: OcdsItem[];
  documents?: OcdsDocument[];
}

export interface OcdsAward {
  id?: string;
  title?: string;
  status?: string;
  date?: string;
  value?: OcdsValue;
  documents?: OcdsDocument[];
}

export interface OcdsContract {
  id?: string;
  title?: string;
  status?: string;
  dateSigned?: string;
  documents?: OcdsDocument[];
}

/** Dirección de una parte. En los datos del OECE, `region` y `department` repiten el mismo valor. */
export interface OcdsAddress {
  streetAddress?: string;
  locality?: string;
  region?: string;
  department?: string;
  countryName?: string;
}

/**
 * Una parte del proceso. El arreglo mezcla a quien convoca con todos los postores, y sólo la
 * primera trae dirección, así que hay que elegirla por `roles` y nunca por posición.
 */
export interface OcdsParty {
  id?: string;
  name?: string;
  roles?: string[];
  address?: OcdsAddress;
}

export interface OcdsCompiledRelease {
  ocid: string;
  id?: string;
  date?: string;
  tag?: string[];
  tender?: OcdsTender;
  awards?: OcdsAward[];
  contracts?: OcdsContract[];
  /** Sólo viaja en /record. La respuesta de /search no la incluye. */
  parties?: OcdsParty[];
}

export interface OcdsSearchResultItem {
  compiledRelease: {
    ocid: string;
    date?: string;
    tender?: OcdsTender;
    buyer?: { id?: string; name?: string };
  };
}

export interface OcdsPaginacion {
  page: number;
  num_pages: number;
  total_results: number;
  has_next: boolean;
}

/** Filtros admitidos por /search (verificados el 09/11/2026, ver docs/specs/postulaciones). */
export interface FiltroExploracion {
  year: number;
  month?: number;
  category?: 'services' | 'works' | 'goods';
  search?: string;
  page?: number;
  paginateBy?: number;
}

export interface OcdsSearchResponse {
  results?: OcdsSearchResultItem[];
  count?: number;
  pagination?: OcdsPaginacion;
}

export interface OcdsRecordItem {
  ocid: string;
  compiledRelease: OcdsCompiledRelease;
  releases?: Array<{ id: string; date: string }>;
}

export interface OcdsRecordResponse {
  records?: OcdsRecordItem[];
}

export interface OcdsReleaseResponse {
  releases?: OcdsCompiledRelease[];
}

export interface ClienteOcdsOpciones {
  baseUrl?: string;
  timeoutMs?: number;
  maxIntentos?: number;
  pausaMs?: number;
  userAgent?: string;
  fetchFn?: typeof fetch;
}

export class ClienteOcds {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxIntentos: number;
  private readonly pausaMs: number;
  private readonly userAgent: string;
  private readonly fetchFn: typeof fetch;

  constructor(opciones: ClienteOcdsOpciones = {}) {
    this.baseUrl = opciones.baseUrl ?? process.env.CARTERA_OCDS_BASE_URL ?? BASE_DEFAULT;
    this.timeoutMs = opciones.timeoutMs ?? 20000;
    this.maxIntentos = opciones.maxIntentos ?? 3;
    this.pausaMs = opciones.pausaMs ?? 300;
    this.userAgent = opciones.userAgent ?? userAgentPorDefecto();
    this.fetchFn = opciones.fetchFn ?? fetch;
  }

  private async dormir(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }

  private async pedir<T>(ruta: string): Promise<T> {
    const url = `${this.baseUrl}${ruta.startsWith('/') ? ruta : `/${ruta}`}`;
    for (let i = 0; i < this.maxIntentos; i++) {
      try {
        const res = await this.fetchFn(url, {
          signal: AbortSignal.timeout(this.timeoutMs),
          headers: {
            accept: 'application/json',
            'user-agent': this.userAgent,
          },
        });
        if (!res.ok) {
          throw new Error(`Error en API OCDS: HTTP ${res.status} al consultar ${url}`);
        }
        return (await res.json()) as T;
      } catch (err) {
        if (i === this.maxIntentos - 1) throw err;
        await this.dormir(1000 * 2 ** i);
      }
    }
    throw new Error(`Agotados ${this.maxIntentos} intentos para ${url}`);
  }

  /**
   * Búsqueda de texto completo en OCDS.
   * La API resuelve principalmente sobre el título del tender.
   */
  async buscar(texto: string): Promise<OcdsSearchResponse> {
    const res = await this.pedir<OcdsSearchResponse>(`/search?search=${encodeURIComponent(texto.trim())}`);
    if (this.pausaMs > 0) await this.dormir(this.pausaMs);
    return res;
  }

  /**
   * Lista convocatorias por año, mes y categoría. Es la barrida diaria de oportunidades: la API no
   * tiene un filtro por día ni una ruta «desde esta fecha» que funcione, así que se trae el mes en
   * curso y se descarta lo ya conocido por ocid (docs/specs/postulaciones/verificacion_busqueda.md).
   */
  async explorar(f: FiltroExploracion): Promise<OcdsSearchResponse> {
    const p = new URLSearchParams({ format: 'json', year: String(f.year) });
    if (f.month) p.set('month', String(f.month).padStart(2, '0'));
    if (f.category) p.set('category', f.category);
    if (f.search) p.set('search', f.search);
    p.set('page', String(f.page ?? 1));
    p.set('paginateBy', String(f.paginateBy ?? 50));
    const res = await this.pedir<OcdsSearchResponse>(`/search?${p.toString()}`);
    if (this.pausaMs > 0) await this.dormir(this.pausaMs);
    return res;
  }

  /**
   * Obtiene el registro compilado por su identificador OCID (ocds-dgv273-seacev3-...).
   */
  async obtenerRecord(ocid: string): Promise<OcdsRecordResponse> {
    const res = await this.pedir<OcdsRecordResponse>(`/record/${encodeURIComponent(ocid)}`);
    if (this.pausaMs > 0) await this.dormir(this.pausaMs);
    return res;
  }

  /**
   * Obtiene una entrega puntual por su identificador de release.
   */
  async obtenerRelease(releaseId: string): Promise<OcdsReleaseResponse> {
    const res = await this.pedir<OcdsReleaseResponse>(`/release/${encodeURIComponent(releaseId)}`);
    if (this.pausaMs > 0) await this.dormir(this.pausaMs);
    return res;
  }
}
