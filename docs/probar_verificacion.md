# Cómo probar la verificación de certificados, paso a paso

Pensado para seguirlo en una pantalla mientras se hace clic en la otra. Cada paso dice qué hacer,
qué debería pasar y qué hacer si no pasa.

## Antes de empezar

1. `npm run verificar` — tiene que terminar en **542 pruebas, 49 archivos, sin fallas**.
2. `npm run dev` y entrar a `http://localhost:3000`, con sesión iniciada.
3. En `.env`, comprobar que está la línea `LECTOR=js`. Si no está, agregarla y reiniciar el
   servidor: sin ella el reconocimiento usa el tesseract del sistema, que no tiene español.

---

## 1. El repositorio

Ir a **Repositorio** y pulsar el filtro **Carreteras**.

Debería verse la tabla de personal con once profesionales, y en la navegación de arriba
**«Contraste oficial 0/40»** —o el número que corresponda si ya se confirmó algo—. Junto a
«Personal clave» aparece cuántas obras siguen sin contrastar, con un enlace a la cola.

*Si la tabla sale vacía:* el filtro de sector no está encontrando a nadie; revisar que los
profesionales tengan `sectores = 'CARRETERA'`.

## 2. La cola de contraste

Pulsar **contrastar**, o ir a `/repositorio/contraste`.

Debería verse la cuenta —«0 de 40 obras contrastadas»— con su barra, y abajo las obras agrupadas
por especialista, cada una con «Consultar en Infobras» e «Invierte.pe». Es la vista para hacer
muchas seguidas; la de abajo, dentro del perfil, es la de revisar a una persona completa.

## 3. El perfil y su pestaña de verificación

Volver al repositorio y abrir **Henrry Lincol Porta Godoy** (es el que más material tiene: cinco
obras y propuestas en las cinco). Entrar a la pestaña **Verificación**.

De arriba hacia abajo debería aparecer:

- El encabezado con su colegiatura, los años acreditables y la fecha de emisión.
- Una **banda de veredicto**. Hoy dice, en ámbar: «Nada se contradice dentro de la oferta, pero
  ninguna de sus obras se ha contrastado todavía contra el registro público».
- **Lo que se comprobó**, partido en dos bloques: «Entre los papeles de la propia oferta» y
  «Contra el registro público», este último con el aviso de que ninguna obra se contrastó.
- La **barra de avance**, fija al desplazarse: «0 de 5 obras verificadas», un enlace «Ir a la
  siguiente por confirmar ↓» y el índice de las cinco obras en colores según su estado.
- Las cinco obras, cada una con su encabezado diciendo cuántas cosas faltan por confirmar.

*Si la página sale en blanco o con un error de aplicación:* copiar el error de la terminal donde
corre `npm run dev`.

## 4. Confirmar una obra contra el registro

Bajar hasta **«Supervisión de la carretera Chuquicara – Pallasca, tramo Tauca – Pallasca»**. En
«Registro oficial de la obra» debería leerse la pregunta *¿Cuál de estas es la obra que acredita el
certificado?* y una tarjeta con:

> MEJORAMIENTO DE LA CARRETERA CHUQUICARA-PUENTE QUIROZ-TAUCA-CABANA-HUANDOVAL-PALLASCA
> CUI 2078363 · En Ejecución · 10/11/2019 – 16/03/2031 · ANCASH / PALLASCA / PALLASCA
> Entidad: PROVÍAS NACIONAL. Ejecutó: Consorcio ICC.

Pulsar **«Es esta»**.

Lo que debería ocurrir:

- La propuesta desaparece y en su lugar queda el registro contrastado, con «Infobras, consultado
  el …» y el plazo oficial.
- Aparece la marca «Revisado y conforme», con el nombre de quien confirmó y la fecha.
- La barra de avance pasa a «1 de 5».
- **Aparece un reparo que antes no existía**: la experiencia se declara desde el 23/10/2019 y la
  obra, según el registro, empezó el 10/11/2019. Dieciocho días antes de que la obra existiera.
- El bloque «Contra el registro público» deja de decir «ninguna obra contrastada todavía».

Ese reparo es la prueba de que el contraste sirve para algo: no es un trámite, produce hallazgos.

*Si el botón no hace nada:* mirar la terminal del servidor; la acción falla del lado del servidor y
ahí sale el motivo.

## 5. Las marcas que se resuelven mirando el papel

En la misma obra, en **«Lo que dice el papel»**, debería decir a quién nombra el certificado y con
qué cargo. Al lado hay dos marcas: que el certificado nombra a esta persona, y que el cargo es el
que se presenta. Pulsar **«Marcar conforme»** en las dos, después de abrir el enlace a la página del
certificado y mirar.

Debajo está el rol en el consorcio —confirmar que fue supervisor y no ejecutor— y, ya con la obra
contrastada, las paralizaciones.

Cuando no quede nada pendiente, el encabezado de la obra debería decir **«verificada»** en verde, y
la obra se pliega sola al recargar.

## 6. Archivar el reporte

Arriba, pulsar **«Archivar con fecha»**.

Debería guardar la hoja tal como está en ese momento y llevar a la versión archivada. Al pie del
perfil, «Verificaciones guardadas» deja de estar en cero. Esa copia no se recalcula: dice lo que se
revisó el día que se revisó, que es lo que la vuelve defendible.

*Este flujo nunca se había ejercido.* Si falla, es el error más importante de toda la prueba.

## 7. Imprimir

Pulsar **«Imprimir o exportar a PDF»** y revisar la vista previa.

Tienen que aparecer **las cinco obras completas**, incluidas las que en pantalla estaban plegadas
por estar verificadas, y tienen que desaparecer los botones, la barra de avance y el índice. El
documento conserva los enlaces: desde el PDF se puede abrir la página del certificado.

*Si alguna obra plegada no sale en el papel:* es lo único que no pude probar desde acá. Avisar, que
son dos líneas de CSS.

## 8. Analizar un certificado nuevo (opcional)

En el repositorio, «analizar un certificado nuevo». Es el único camino que corre reconocimiento
sobre un PDF en vivo, y por eso depende de `LECTOR=js`. Si no se va a mostrar mañana, se puede
dejar sin probar.

---

## Qué mirar al final

En `/repositorio`, el contador **«Contraste oficial»** debería haber subido. En el perfil, la banda
de veredicto debería haber cambiado de tono. Y en «Verificaciones guardadas» debería haber al menos
una, con su fecha y su autor.
