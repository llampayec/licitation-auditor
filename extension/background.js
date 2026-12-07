/**
 * Service worker de la extensión. Es el único que habla con la plataforma: el script de la página
 * del SEACE no puede enviar datos a otro dominio, y la clave personal no debe quedar al alcance de la página.
 */
chrome.runtime.onMessage.addListener((mensaje, _remitente, responder) => {
  const RUTAS = {
    'captura-ficha': '/api/cartera/captura-ficha',
    'buena-pro': '/api/cartera/buena-pro',
    'acciones-seace': '/api/cartera/acciones-seace',
    'obra-oficial': '/api/repositorio/obra-oficial',
  };
  const ruta = RUTAS[mensaje?.tipo];
  if (!ruta) return false;
  (async () => {
    const { apiUrl, apiKey } = await chrome.storage.sync.get(['apiUrl', 'apiKey']);
    if (!apiUrl || !apiKey) {
      responder({ ok: false, error: 'Falta configurar la dirección de la plataforma y la clave personal (icono de la extensión).' });
      return;
    }
    try {
      // Solo se usa el origen (protocolo, servidor y puerto): cualquier ruta, «?» o «#» copiados de más se ignoran.
      const destino = new URL(ruta, new URL(apiUrl).origin);
      const res = await fetch(destino, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-API-Key': apiKey },
        body: JSON.stringify(mensaje.datos),
      });
      const datos = await res.json().catch(() => ({}));
      responder(res.ok ? { ok: true, ...datos } : { ok: false, error: datos.error || `La plataforma respondió ${res.status}.` });
    } catch (e) {
      responder({ ok: false, error: `No se pudo conectar con la plataforma (${e.message}).` });
    }
  })();
  return true; // respuesta asíncrona
});
