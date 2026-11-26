# Análisis contundente de certificados y diseño del reporte

Escrito el 24 de noviembre de 2026, con el repositorio en: 69 obras del personal clave, 67 con su
certificado atado, 77 lecturas del modelo guardadas, 0 obras contrastadas contra una fuente externa.

## Lo que ya sabemos y no estábamos usando

De las 77 lecturas, **el 100 % trae el nombre de la persona y el cargo**, el 61 % trae el número de
colegiatura, el 3 % trae el CUI y **ninguna trae el SNIP**. Son datos que el modelo devuelve, que se
guardan y que ninguna regla contrasta.

Eso cierra de paso una pregunta vieja: el papel no sirve de puente hacia Infobras. Dos certificados
de setenta y siete traen el código. El puente es la búsqueda por nombre con confirmación humana, que
es lo que la extensión ya hace.

---

## A. Para que el análisis sea contundente

**A1. Contrastar las obras contra Infobras.** Cero de 69. Es la única fuente ajena a GBO y lo único
que responde a lo que el Tribunal corrobora. Todo lo demás de esta lista mejora la coherencia
interna, que el Acuerdo 004-2026 dice expresamente que no basta.

**A2. Contrastar el nombre del papel contra la ficha.** El dato está en el 100 % de las lecturas y
nadie lo mira. De 52 certificados atados con lectura, **uno no nombra a su profesional**: RDO-0085,
archivado bajo César Ayala, nombra a Elí Federico Córdova Vilela, CIP 43277. Un certificado que no
nombra a quien lo presenta es la forma más limpia de información inexacta que existe.

**A3. Contrastar el cargo del papel contra el declarado.** También en el 100 % de las lecturas. Hoy
no hay ninguna discrepancia entre los 52 comparables, y ese es justamente el valor: convierte
cincuenta y dos «no comprobado» en «comprobado y conforme». La comparación tiene que tolerar la
redacción —«Especialista en calidad» contra «Ingeniero especialista en control de calidad, suelos,
concreto y pavimentos» es la misma cosa— exigiendo palabras significativas en común y no igualdad.

**A4. Leer todas las páginas de un certificado que ocupa varias.** Hoy se lee solo la primera. Son
cuatro documentos de 69, y uno de ellos es el que produjo el falso hallazgo de A2: RDO-0085 va de la
página 124 a la 127, y la 124 resulta ser el certificado de otra persona. Leer las cuatro y quedarse
con la que nombra al profesional de la ficha resuelve el caso y evita acusar en falso.

**A5. ~~Corregir el rango de RDO-0058.~~ No existía.** Se dijo que su rango de páginas 111 a 130
pisaba tres documentos de César Ayala. No los pisa: RDO-0058 está en el expediente de Huancavelica
y los de César en el de Áncash. Se compararon números de página de dos PDF distintos. El barrido de
datos del 24 de noviembre no encontró un solo rango solapado entre personas distintas.

**A6. Preguntar a GBO por la habilidad vigente del CIP.** Si las bases la exigen —y no solo la fecha
de colegiatura— hoy no la comprobamos de ninguna forma. El 61 % de los certificados trae el número
de colegiatura, que es la llave para consultarla.

**A7. Comprobar el rol en el consorcio.** Nota original del encargo: en carreteras el personal debe
acreditarse como supervisor, no como ejecutor. La clave `ROL_CONSORCIO` existe como marca manual y
nunca se ha usado.

**A8. Descontar las paralizaciones.** La regla existe y depende de A1: sin el registro oficial no hay
forma de saber que una obra estuvo parada.

**A9. Decidir el umbral del traslape.** Carla Cruz figura un día en dos obras porque una termina el
31 de mayo y la siguiente empieza el 30. Reportar eso como algo que puede costar la propuesta le
quita credibilidad a los traslapes de 40 y 26 días de Jimmy y Marco.

**A10. La prueba retrospectiva.** Correr la verificación sobre una oferta que GBO ya recibió
observada. Es la única medición que habla de cumplimiento y no de reconocimiento de caracteres.

---

## B. Diseño del reporte de verificación

**B1. Separar lo contrastado afuera de lo coherente adentro.** Es la distinción del propio acuerdo y
hoy está implícita: el reporte marca «no se pudo comprobar» cuando no se consultó el registro, lo
cual es honesto, pero no dice por qué esas dos cosas no valen lo mismo. Deben ser dos bloques, no
dos íconos.

**B2. Abrir respondiendo la pregunta que se hace quien lo lee.** Hoy abre con cuentas de reparos. La
pregunta real es si esta persona se puede presentar, y con qué hay que tener cuidado.

**B3. Mostrar la superficie de riesgo.** Cuántas afirmaciones lleva el perfil, cuántas están
contrastadas contra una fuente ajena, y cuántas son prescindibles. Con este acuerdo, un papel que
se adjunta de más es riesgo sin contrapartida.

**B4. Cada afirmación con su fuente, su fecha y su página.** Lo que convierte una verificación en
defensa es poder decir quién la hizo, cuándo y contra qué. Las marcas manuales y el registro oficial
ya guardan autor y fecha; falta que el reporte lo exhiba por afirmación y no por bloque.

**B5. Firmar el reporte.** Quién lo generó, cuándo, y con qué versión del lector y de la instrucción.
El sello ya existe en las lecturas (`certificate_reader@1.0.0+300c`); falta que llegue al papel.

**B6. Ejercitar el flujo guardado.** `rep_verificaciones` y `rep_comprobaciones` nunca han tenido una
fila fuera de las pruebas, y es exactamente lo que se demuestra: el reporte que queda dentro del
perfil, con fecha, y la comprobación marcada a mano.

**B7. El reporte del plantel completo.** Hoy es uno por especialista. Una propuesta se presenta
entera, y el riesgo del Acuerdo 004-2026 se mide sobre la oferta, no sobre una persona.

---

## Orden sugerido

Antes del jueves: A1, A2, A3, A4, A5, B6. Son los que cambian lo que se puede afirmar y lo que se
ve. A6, A7 y A10 son preguntas para GBO que conviene hacer el jueves mismo. El resto, después.
