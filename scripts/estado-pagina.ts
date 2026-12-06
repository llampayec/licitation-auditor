#!/usr/bin/env tsx
/**
 * Arma la página para compartir a partir de docs/estado.md.
 *
 * El documento de estado es uno solo y vive en el repositorio. La página es una vista de ese
 * documento, no una segunda versión: se regenera cada vez que el documento cambia y nunca se
 * edita a mano. Si la página dijera algo distinto del documento, volveríamos al problema que se
 * resolvió el 5/12, cuando había veinte documentos contando el estado cada uno a su manera.
 *
 * Entiende el Markdown que usa ese documento y nada más: títulos, párrafos, listas, tablas,
 * negritas y código en línea. La tabla de objetivos de «Qué es» se dibuja además como el gráfico
 * de la portada.
 *
 * Uso:  npm run estado:pagina      (escribe .publicar/estado/index.html)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ORIGEN = 'docs/estado.md';
const DESTINO = '.publicar/estado/index.html';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const enLinea = (s: string) =>
  esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/«([^»]+)»/g, '«$1»');
const ancla = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const celdas = (fila: string) => fila.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

const md = readFileSync(ORIGEN, 'utf8').replace(/\r/g, '');
const lineas = md.split('\n');

let titulo = 'Estado del sistema';
let actualizado = '';
const secciones: { id: string; nombre: string }[] = [];
const objetivos: { nombre: string; estado: string }[] = [];
let cuerpo = '';
let seccionActual = '';

for (let i = 0; i < lineas.length; ) {
  const l = lineas[i]!;
  if (!l.trim() || l.trim() === '---') {
    i++;
    continue;
  }
  if (l.startsWith('# ')) {
    titulo = l.slice(2).trim();
    i++;
    continue;
  }
  const h = l.match(/^(#{2,3}) (.*)$/);
  if (h) {
    const nombre = h[2]!.trim();
    if (h[1] === '##') {
      const id = ancla(nombre);
      seccionActual = nombre;
      secciones.push({ id, nombre });
      cuerpo += `</section><section class="band" id="${id}"><h2>${enLinea(nombre)}</h2>`;
    } else cuerpo += `<h3>${enLinea(nombre)}</h3>`;
    i++;
    continue;
  }
  if (l.startsWith('|')) {
    const filas: string[] = [];
    while (i < lineas.length && lineas[i]!.startsWith('|')) filas.push(lineas[i++]!);
    const [cab, , ...resto] = filas;
    const c = celdas(cab!);
    const datos = resto.map(celdas);
    if (c[0] === 'Objetivo' && seccionActual === 'Qué es')
      for (const d of datos) objetivos.push({ nombre: d[0]!, estado: d[1]! });
    const larga = datos.some((d) => d.some((x) => x.length > 60));
    cuerpo += `<div class="scroll"><table class="${larga ? 'stack' : ''}"><thead><tr>${c.map((x) => `<th>${enLinea(x)}</th>`).join('')}</tr></thead><tbody>${datos
      .map((d) => `<tr>${d.map((x) => `<td>${enLinea(x)}</td>`).join('')}</tr>`)
      .join('')}</tbody></table></div>`;
    continue;
  }
  const item = /^(\s*)(- |\d+\. )/;
  if (item.test(l)) {
    const ordenada = /^\s*\d+\. /.test(l);
    const inicio = ordenada ? Number(l.match(/(\d+)\./)![1]) : 1;
    const items: string[] = [];
    while (i < lineas.length && lineas[i]!.trim() && !lineas[i]!.startsWith('#') && !lineas[i]!.startsWith('|')) {
      const x = lineas[i]!;
      if (item.test(x)) items.push(x.replace(item, ''));
      else items[items.length - 1] += ' ' + x.trim();
      i++;
    }
    const tag = ordenada ? 'ol' : 'ul';
    cuerpo += `<${tag}${ordenada && inicio !== 1 ? ` start="${inicio}"` : ''}>${items.map((x) => `<li>${enLinea(x)}</li>`).join('')}</${tag}>`;
    continue;
  }
  const parrafo: string[] = [];
  while (i < lineas.length && lineas[i]!.trim() && !/^(#|\||\s*- |\s*\d+\. )/.test(lineas[i]!) && lineas[i]!.trim() !== '---')
    parrafo.push(lineas[i++]!.trim());
  const texto = parrafo.join(' ');
  const fecha = texto.match(/^\*\*Última actualización: ([^*]+)\*\*$/);
  if (fecha) actualizado = fecha[1]!.replace(/\.$/, '');
  else cuerpo += `<p>${enLinea(texto)}</p>`;
}
cuerpo = cuerpo.replace(/^<\/section>/, '') + '</section>';

// La primera sección antes de cualquier ## es la presentación del documento.
const [intro, ...demas] = cuerpo.split('<section class="band" id="en-una-linea">');
const enUnaLinea = (demas.join('').match(/<h2>En una línea<\/h2><p>(.*?)<\/p>/) ?? [])[1] ?? '';
const resto = demas.join('').replace(/^<h2>En una línea<\/h2><p>.*?<\/p><\/section>/, '');

const nivel = (e: string) => (/^\*\*En curso|^En curso/i.test(e) ? 'curso' : /^No empezado/i.test(e) ? 'pendiente' : 'parcial');
const grafico = objetivos
  .map(
    (o, n) => `<li class="obj ${nivel(o.estado)}"><span class="num">${n + 1}</span><span class="nom">${enLinea(o.nombre.replace(/^\d+\.\s*/, ''))}</span><span class="est">${enLinea(o.estado)}</span></li>`,
  )
  .join('');

const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;600&family=Sofia+Sans+Condensed:wght@800&display=swap" rel="stylesheet">
<style>
/* VOICE: informe de obra para el cliente; sobrio, cada hecho visible, conclusión primero.
   IDEA: la portada de un informe anual: una masa de color que carga la tesis.
   PICTURE: los tres objetivos del cliente como tramos de una franja de avance, en bermellón.
   COLOUR and TYPE: blanco, negro y bermellón; Sofia Sans Condensed 800 con Instrument Sans.
   LAYOUT: portada a todo el ancho, fila de secciones, texto a 70 caracteres, tablas limpias. */
:root{color-scheme:light dark;--bg:light-dark(#ffffff,#120d0b);--ink:light-dark(#111111,#f3ece8);--sub:light-dark(#5b5653,#b9aea8);--rule:light-dark(#e4dfdc,#33282300);--line:light-dark(#e4dfdc,#3a2e29);--acc:light-dark(#ff4a1c,#ff6a44);--accin:light-dark(#ffffff,#120d0b);--soft:light-dark(#fff1ec,#2a1712)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16.5px/1.6 "Instrument Sans",system-ui,sans-serif;overflow-x:clip}
.band{padding:clamp(28px,4vw,56px) max(5vw,16px);max-width:1240px;margin:0 auto}
h1,h2{font-family:"Sofia Sans Condensed","Arial Narrow",sans-serif;font-weight:800;line-height:1.05;text-wrap:balance;margin:0 0 .5em}
h1{font-size:clamp(34px,6vw,52px)}h2{font-size:clamp(28px,4vw,36px);padding-top:.6em;border-top:3px solid var(--ink)}
h3{font-size:18px;margin:1.6em 0 .4em}
p,li{max-width:70ch}strong{font-weight:600}
code{font-size:.88em;background:var(--soft);padding:.05em .3em;border-radius:3px;overflow-wrap:anywhere}
.portada{background:var(--acc);color:var(--accin)}
.portada .band{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:clamp(24px,4vw,56px);align-items:end}
.portada p{font-size:clamp(18px,2.2vw,21px);line-height:1.45;margin:0}
.portada .fecha{font-size:14px;opacity:.85;margin-top:1.2em}
.portada code{background:transparent;color:inherit}
.franja{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.obj{display:grid;grid-template-columns:52px minmax(0,1fr);grid-template-rows:auto auto;column-gap:14px;padding:14px 16px;border:2px solid var(--accin);border-radius:4px}
.obj .num{grid-row:1/3;font:800 44px/1 "Sofia Sans Condensed",sans-serif}
.obj .nom{font-weight:600;font-size:17px}.obj .est{font-size:14.5px;line-height:1.45;opacity:.92}
.obj.curso{background:var(--accin);color:var(--acc)}
.obj.pendiente{border-style:dashed;opacity:.8}
.obj.curso strong{color:inherit}
nav{border-bottom:1px solid var(--line)}
nav .scroll{display:flex;gap:6px;padding:10px max(5vw,16px);max-width:1240px;margin:0 auto;white-space:nowrap}
nav a{flex:none;color:var(--ink);text-decoration:none;font-size:14px;padding:10px 12px;border-radius:999px;min-height:44px;display:inline-flex;align-items:center}
nav a:hover,nav a:focus-visible{background:var(--soft);outline:2px solid var(--acc);outline-offset:-2px}
@media(min-width:900px){nav{position:sticky;top:0;background:var(--bg);z-index:2}}
table{border-collapse:collapse;width:100%;margin:1em 0 1.4em;font-size:15px}
th{text-align:left;font-weight:600;border-bottom:2px solid var(--ink);padding:8px 10px;vertical-align:bottom}
td{border-bottom:1px solid var(--line);padding:9px 10px;vertical-align:top}
ol,ul{padding-left:1.3em}li{margin:.35em 0}li::marker{color:var(--acc);font-weight:600}
pre,.scroll{overflow-x:auto}html{scroll-padding-top:72px;scroll-behavior:smooth}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
footer{color:var(--sub);font-size:14px}
@media(max-width:760px){.portada .band{grid-template-columns:minmax(0,1fr)}}
@media(max-width:600px){table{font-size:13px}.stack thead{display:none}.stack tr{display:grid;padding-block:10px;border-bottom:1px solid var(--line)}.stack td{display:flow-root;border:0;padding:3px 0;padding-inline-start:8em;text-align:start}.stack td::before{content:attr(data-l);float:inline-start;width:7.5em;margin-inline-start:-8em;white-space:normal;font-weight:600}.stack td:empty{display:none}}
</style><script>new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true})</script></head><body>
<header class="portada"><div class="band">
<div><h1>${esc(titulo)}</h1><p>${enUnaLinea}</p><p class="fecha">Última actualización: ${esc(actualizado)} · generado desde <code>${ORIGEN}</code></p></div>
<ol class="franja" aria-label="Objetivos del cliente">${grafico}</ol>
</div></header>
<nav aria-label="Secciones"><div class="scroll">${secciones
  .filter((s) => s.id !== 'en-una-linea')
  .map((s) => `<a href="#${s.id}">${enLinea(s.nombre.replace(/^Por qué /, '¿Por qué ').replace(/^(¿Por qué .*)$/, '$1?'))}</a>`)
  .join('')}</div></nav>
<main><section class="band">${(intro ?? '').replace(/<\/section>$/, '')}</section>${resto}</main>
<footer class="band">Vista de <code>${ORIGEN}</code>. Para cambiar algo, se cambia el documento y se vuelve a generar esta página.</footer>
</body></html>
`;

mkdirSync(path.dirname(DESTINO), { recursive: true });
writeFileSync(DESTINO, html);
console.log(`Página escrita en ${DESTINO} (${secciones.length} secciones, ${objetivos.length} objetivos).`);
