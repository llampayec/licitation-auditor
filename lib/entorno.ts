/**
 * Carga el `.env` en los scripts.
 *
 * Next.js lo lee solo, pero un script lanzado con tsx no: sin esto `AI_PROVIDER` y
 * `GROQ_API_KEY` llegan vacíos y la capa de IA cae en el proveedor simulado sin decir nada
 * hasta que la instrucción falla. Pasó el 2026-12-03 con el lector de portales.
 */
export function cargarEntorno(): void {
  try {
    process.loadEnvFile();
  } catch {
    // Sin .env se sigue con lo que haya en el entorno.
  }
}
