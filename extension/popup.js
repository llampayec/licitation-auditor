document.addEventListener('DOMContentLoaded', async () => {
  const apiUrl = document.getElementById('apiUrl');
  const apiKey = document.getElementById('apiKey');
  const msg = document.getElementById('msg');
  const config = await chrome.storage.sync.get(['apiUrl', 'apiKey']);
  if (config.apiUrl) apiUrl.value = config.apiUrl;
  if (config.apiKey) apiKey.value = config.apiKey;

  document.getElementById('guardar').addEventListener('click', async () => {
    let url = '';
    try {
      url = new URL(apiUrl.value.trim()).origin; // p. ej. http://localhost:3000
    } catch {}
    const clave = apiKey.value.trim();
    if (!/^https?:\/\//.test(url) || !clave.startsWith('gbo_')) {
      msg.style.color = '#b42318';
      msg.textContent = 'La dirección debe empezar con http:// o https://, y la clave, con gbo_.';
      return;
    }
    await chrome.storage.sync.set({ apiUrl: url, apiKey: clave });
    apiUrl.value = url;
    msg.style.color = '#1D5FA8';
    msg.textContent = 'Configuración guardada.';
  });
});
