# Demostración para GBO — 6 de noviembre de 2026

## A. Preparación en la Mac (hacerla esta noche, unos 20 minutos)

Todo se hace en la Terminal de VS Code, dentro de la carpeta `LICITATION-AUDITOR`.

1. **Node.js:** comprueba con `node -v` que la versión sea 20 o superior. Si no lo tienes, instala la versión LTS desde nodejs.org y abre otra Terminal.
2. **Dependencias:** si la carpeta `node_modules` vino de otra computadora, bórrala antes. Luego ejecuta:
   ```bash
   npm install
   ```
3. **Configuración:** crea el archivo de configuración y genera una clave secreta:
   ```bash
   cp .env.example .env
   openssl rand -hex 32
   ```
   Pega el resultado del segundo comando en la línea `AUTH_SECRET=` del archivo `.env`.
4. **Datos de la cartera:** carga los 87 procesos reales y crea tu usuario. El tercer comando te pide una contraseña de 10 caracteres o más.
   ```bash
   npm run demo:cargar
   npm run demo:usuario -- tu@correo.pe "Tu Nombre" ADMIN
   npm run demo:clave -- tu@correo.pe
   ```
   Copia la clave que empieza con `gbo_`: no se vuelve a mostrar.
5. **Arranque:**
   ```bash
   npm run demo:iniciar
   ```
   Abre http://localhost:3000 en Chrome e ingresa con tu correo y contraseña.
6. **Extensión de Chrome:**
   - Abre `chrome://extensions/` y activa el **Modo de desarrollador**.
   - Pulsa **Cargar descomprimida** y elige la carpeta `LICITATION-AUDITOR/extension`.
   - Pulsa el icono de la extensión. Escribe la dirección `http://localhost:3000` y tu clave `gbo_…`, y guarda.
7. **Ensayo:** en «Revisar hoy en el SEACE», pulsa «Revisar en el SEACE» en un proceso y sigue estos pasos:
   1. Revisa los datos que la extensión escribió en el buscador.
   2. Pulsa **Buscar** y abre la ficha del proceso.
   3. Pulsa **«Enviar a la plataforma»** en el recuadro de GBO.
   4. Vuelve al tablero, recarga y abre ese proceso: el historial muestra la revisión con tu nombre.
8. **Dejarlo limpio para la reunión:** ejecuta otra vez `npm run demo:cargar`, `npm run demo:usuario …` y `npm run demo:clave …`, y actualiza la clave en la extensión. Otra opción es dejar el ensayo como ejemplo de un proceso ya revisado.

Si algo falla en el arranque, usa la copia publicada del tablero: el enlace está en la conversación.

## B. Guion de la reunión (15 minutos)

1. **El problema (1 min).** Hoy alguien entra al SEACE proceso por proceso y copia fechas a un Excel. Con 87 procesos, una prórroga que pasa sin ver significa perder una propuesta.
2. **Plazos de la cartera (3 min).** Las tarjetas muestran cuántos procesos vencen en 2 días hábiles o menos, en 3 a 5, o más adelante. «Revisar hoy en el SEACE» es la lista que el sistema arma solo cada día; hoy son pocos procesos, no 87. El calendario muestra cada plazo en su día.
3. **Cartera (2 min).** Filtra por línea, semáforo o etapa y abre un proceso. Muestra que:
   - los datos del SEACE son de solo lectura;
   - la decisión, el responsable y las observaciones los edita el equipo;
   - cada cambio queda en el historial con nombre y hora.
4. **Revisión en vivo (5 min).** Elige un proceso marcado y sigue el recorrido:
   1. «Revisar en el SEACE»: la búsqueda ya está preparada.
   2. **Buscar** lo pulsa la persona, como hoy.
   3. Abre la ficha y pulsa «Enviar a la plataforma».
   4. De vuelta en el tablero, el proceso sale de la lista. Si alguna fecha era distinta a la del Excel, aparece en el historial como diferencia, con el valor anterior y el nuevo.
5. **Qué falta para usarlo a diario (2 min).**
   - el servidor;
   - la revisión automática de las 12:00 y el correo de las 12:15;
   - la carga definitiva del Excel, revisada por el equipo;
   - una semana de prueba en paralelo con el Excel actual.
6. **Qué necesitamos de GBO (2 min).**
   - quiénes revisan;
   - un subdominio de GBO;
   - una cuenta de correo para el resumen;
   - la línea de los procesos que aparecen en dos hojas.

## C. Qué decir si preguntan

- **¿Por qué no lo hace solo el sistema?** El buscador del SEACE tiene verificación de Google para asegurar que quien busca es una persona. El sistema no la evade: prepara la búsqueda y hace todo lo demás. La persona solo pulsa «Buscar».
- **¿De dónde salen los datos?** Hay dos fuentes:
  - los datos abiertos del OECE, que dan el estado, los documentos publicados y la buena pro;
  - la ficha del SEACE, que da el cronograma vigente con sus prórrogas.
- **¿Qué pasa si el OECE no responde?** El dato se muestra como no verificado. Nunca se presenta una fecha vieja como vigente.
- **Cifras de esta demostración:** cronogramas del Excel del 30/10/2026 y estados del OECE al 05/11/2026. De los 87 procesos, 83 tienen cronograma leído del Excel; los otros 4 aparecen como «Sin cronograma registrado».
