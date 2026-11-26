# Handoff — los periodos que el expediente sí declara

**Fecha:** 26 de noviembre de 2026
**Escrito por:** Claude, al cierre de una sesión de trabajo con Willy (Maximize)
**Para:** quien tome el siguiente turno sobre LICITATION-AUDITOR
**Qué se pide al final:** perspectiva crítica fresca. La sección 8 es la razón de ser de este documento.

---

## 0. Cómo llegar al proyecto

El proyecto no vive en la nube: está en la Mac de Willy, y una sesión solo lo alcanza si esa
computadora está enlazada.

**La carpeta es:**

```
/Users/macbookpro/Desktop/Maximize/GBO/Sistemas/LICITATION-AUDITOR
```

**Para llegar a ella:**

1. Comprueba si la sesión tiene herramientas `mcp__remote-devices__*`. Si no están, esta sesión no
   tiene ninguna computadora enlazada y no hay nada que esperar: pídele a Willy que abra esta
   conversación en la app de escritorio de Claude en esa Mac y elija enlazarla, o que inicie una
   tarea nueva desde la app con esa computadora seleccionada.
2. Con las herramientas presentes, prueba `device_list_dir` sobre la ruta de arriba. Si responde con
   el contenido, ya tienes acceso y puedes trabajar.
3. Si responde que la carpeta no está concedida, llama a `device_request_folder_access` con esa ruta
   exacta y una razón de una línea. A Willy le aparece un permiso que tiene que aceptar. Pide la
   carpeta del proyecto completa y una sola vez: cada permiso le gasta atención.
4. Para borrar archivos ahí hace falta un permiso aparte, `device_request_delete_permission`, sobre
   la misma ruta. Sin él, `rm` responde «Operation not permitted». Mientras no lo tengas, mueve a una
   subcarpeta `_to_delete/` y avísale.

**Dos cosas que ahorran una hora de confusión.** El shell de `device_bash` corre en una VM Linux con
la carpeta de la Mac montada, y reemplaza los binarios nativos de macOS: **nunca corras `npm`
(install, ci, dev) desde ahí contra esta carpeta**, porque rompe `node_modules`. `vitest` y `tsx`
los corre Willy en la Mac. Lo que sí funciona desde el puente: `python3`, sqlite vía python,
`pdftoppm`, `pdftotext`, `npx tsc --noEmit` y las herramientas de archivo.

**La base de datos que importa es una sola:** `data/licitation-auditor.db`. Hoy mismo escribí por
error en `data/demo.db`, que estaba desactualizada y sin los candidatos de Infobras. La moví a
`data/_archivo/` y reapunté los ocho scripts `demo:*`. Antes de tocar datos, confirma con qué
`DATABASE_PATH` está levantada la app.

**Sobre datos personales:** los certificados traen número de DNI de cada profesional. No los copies a
documentos, resúmenes ni mensajes; déjalos en la base y en el PDF.

---

## 1. Qué pasó hoy, en una frase

Dos veces en el mismo día el sistema afirmó que un dato no existía, y las dos veces el dato estaba
en el expediente que ya teníamos, en páginas que nadie había leído.

La primera fue la fecha de colegiatura: los 17 profesionales la tienen en su diploma y la plataforma
reportaba «sin fecha, la experiencia no se puede computar». La segunda, y mucho más grave, fue el
periodo de 25 experiencias.

---

## 2. El hallazgo central

**Veinticinco de las 71 experiencias no declaran ninguna fecha, y ninguna regla decía nada.** Todas
las reglas de periodo necesitan una fecha para empezar a comparar: la de colegiatura exige
`fecha_inicio`, la de traslape exige las dos, y la que contrasta el papel contra la oferta estaba
escrita así:

```ts
const desdeMal = papel.desde && e.fecha_inicio && papel.desde !== e.fecha_inicio;
```

Con `e.fecha_inicio` en nulo la expresión se cae y no hay discrepancia. El código trataba *«la oferta
no dice nada»* como *«coinciden»*. Esas 25 filas salían en verde por no tener nada que contradecir.

De esas 25, diecisiete ya tenían el periodo en una lectura cacheada del certificado. Las ocho
restantes el sistema las daba por imposibles de fechar. **Fui a ver esas ocho: siete nunca habían
sido leídas —cero lecturas— y las siete traen el periodo escrito.**

| experiencia | el papel dice |
|---|---|
| EXP-0016 · Rupay · Huipoca | 01/07/2024 – 21/08/2025 |
| EXP-0020 · Mucha · Zela, Tacna | 13/07/2016 – 21/09/2017 |
| EXP-0023 · Mucha · Irazola, Satipo | 28/06/2019 – 29/11/2019 |
| EXP-0024 · Mucha · César Vallejo, Uchiza | 01/05/2019 – 09/01/2020 |
| EXP-0067 · Barraza · Patahuasi–Yauri | 12/12/2017 – 06/11/2019 |
| EXP-0068 · Salazar · Alto Chicama | MAY.08 – DIC.08 *(solo mes, el papel no da más)* |
| EXP-0071 · Salazar · La Quinua | 11/08/2015 – 25/09/2016 |

**Al incorporar esos periodos aparecen seis traslapes nuevos**, calculados con el mismo umbral de
tres días de borde que usa la regla actual:

| profesional | días de dedicación doble | experiencias |
|---|---|---|
| Hernán Rupay | **245** | EXP-0016 vs EXP-0015 |
| Francisco Hiyo | **157** | EXP-0045 vs EXP-0046 |
| Marco Mucha | **155** | EXP-0024 vs EXP-0023 |
| José Sernaqué | 47 | EXP-0049 vs EXP-0050 |
| Marco Mucha | 17 | EXP-0020 vs EXP-0021 |
| César Ayala | 7 | EXP-0036 vs EXP-0035 |

Los tres traslapes conocidos pasan a nueve. **Las filas en verde no estaban limpias: escondían los
hallazgos más grandes del expediente.**

---

## 3. Diagnóstico técnico

El lector no es el problema. De 84 lecturas en caché, 81 traen `desde` y `hasta`. El problema es
doble y ninguna de las dos mitades está en el modelo:

**Primero, hay documentos que nunca se leyeron.** Veintitrés de los 77 documentos que acreditan
experiencia —el 30%— no tienen ni una lectura en su rango de páginas. Quince están atados a una
experiencia y ocho están sueltos. Sobre esos quince tampoco corrió nunca la comparación papel contra
ficha, así que hay experiencias con fechas de origen manual que jamás se contrastaron con su
certificado. **Un documento sin leer no produce reparos y por eso parece sano.**

**Segundo, el lector pide menos de lo que el papel da.** Su esquema tiene siete campos: persona,
empleador, obra, cargo, desde, hasta y colegiatura. Los certificados que leí a mano traen además
número de documento de identidad, monto contratado, número de contrato, entidad y a veces el CUI.
Cuatro de los siete traen identidad, y tres traen montos de entre 20 y 22 millones de soles. Nada de
eso se captura. Esos documentos de identidad son, de paso, exactamente lo que hacía falta para
consultar habilidad en el CIP, que esta mañana se dio por imposible porque la consulta pública del
colegio no busca por número de colegiatura.

---

## 4. Lo que cambié hoy

**En la base `data/licitation-auditor.db`:** escribí `fecha_colegiatura` para los 17 profesionales,
leída por mí de cada diploma, con la página anotada en el campo `notas`. Dos números de colegiatura
que faltaban: Carla Cruz (CIP 254916) y Carlos Banda (Colegio de Sociólogos N° 1137, no es CIP).
Ninguna experiencia empieza antes de su colegiatura, así que esto no generó ningún reparo nuevo.

**Una discrepancia que dejé sin tocar a propósito:** Henrry Porta figura en la ficha como CIP 177995
y su diploma dice **177495**. No cambié el número; lo anoté en `notas` con una advertencia. Es
decisión de GBO.

**En `core/repositorio/verificacion.ts`:** dos claves nuevas, `SIN_PERIODO` (ni la oferta ni el papel
dicen el periodo) y `PERIODO_SIN_TRASLADAR` (el certificado lo trae y falta pasarlo a la ficha, con
las fechas en el mensaje para que sea accionable). Las dos son `FALTA_DATO`, ninguna bloquea. De paso
los papeles de cada experiencia se leen una sola vez en lugar de dos.

**En `tests/repositorio/verificacion.test.ts`:** tres pruebas nuevas, incluida una que fija que una
experiencia con fechas correctas sigue sin producir reparos.

**`npx tsc --noEmit` pasa limpio. `npm test` NO se ha corrido**; desde el puente no se puede. Es lo
primero que hay que hacer.

**Respaldos:** `respaldos/licitation-auditor-antes-colegiatura-20261126-1238.db` y
`respaldos/demo-antes-colegiatura-20261126-1231.db`. Las versiones previas de los dos archivos de
código quedaron en el `/tmp` del contenedor de esa sesión, que probablemente ya no exista: usa git.

**Limpieza:** borré `_to_delete_tmp_cip/`, `.transferencia/` (57 `.tgz` de noviembre),
`cinco-correcciones.tgz`, `.DS_Store`, `tsconfig.tsbuildinfo` y `data/pruebas-respaldo/`. Agregué a
`abrirBase` un aviso por consola cuando encuentra más de un `.db` en la carpeta que abre, y actualicé
la trampa 1 de `HANDOFF.md`.

---

## 5. El plan

**Paso 1 — Leer los 23 documentos que faltan.** Es una corrida del lector sobre rangos de página
conocidos, no desarrollo. Hasta que no corra, cualquier veredicto sobre esas obras es una afirmación
sin respaldo.

**Paso 2 — Que el traslado lo confirme una persona, nunca un script.** Por cada experiencia sin
periodo, la pantalla muestra lo que dice el certificado con su página, y Mónica acepta o corrige. Es
el mismo gesto que las propuestas de Infobras y por la misma razón: un dato que entra solo a la ficha
es información inexacta esperando turno. El Acuerdo de Sala Plena 004-2026 define información
inexacta como contenido que no corresponde a la realidad, y no exige probar que dio ventaja.

**Paso 3 — Recalcular traslapes después de cada confirmación.** Los seis nuevos salen de periodos que
todavía no están en la base. En cuanto entren, el veredicto de Rupay, Hiyo, Mucha y Sernaqué cambia de
verde a bloqueado, y eso es correcto.

**Paso 4 — Las dos que quedan en pie.** La de Salazar en Alto Chicama solo dice mes, sin día: el papel
no da más y eso sí es una ausencia real. La de Ayala en el Puente Pachitea (EXP-0039, FTE-0002
p.128-130) tiene dos lecturas que se contradicen entre sí —una lo llama «Ayala Valladares», la otra
«Ayala Vallejos», y la ficha dice «Ayala Vallenas»— con dos empleadores distintos. Necesita ojos
humanos sobre esas páginas antes de afirmar nada.

---

## 6. Lo que haría falta

Correr el lector sobre los 23 documentos pendientes, y después sobre todo documento nuevo que entre,
sin excepción. La regla tiene que ser que ningún documento se queda sin leer.

Una pantalla donde el reparo de periodo sin trasladar ofrezca el botón de aceptar, con el número de
página al lado para que Mónica abra el PDF y lo coteje en un gesto.

Ampliar lo que el lector extrae: documento de identidad, monto contratado, número de contrato,
entidad, CUI.

Una comprobación que corra sobre todo el repositorio y responda una sola pregunta: ¿queda algún
documento sin leer, alguna experiencia sin periodo, algún campo que el papel trae y la ficha no? Hoy
esa pregunta se contesta a mano y por eso se contestó mal dos veces en un día.

---

## 7. Preguntas que solo GBO puede responder

Si las bases exigen habilidad vigente del CIP. Si piden experiencia en supervisión y no en ejecución
—13 de los 17 certificados del expediente de colegios vienen de constructoras con cargos de
ejecución—. Y si puntúan por facturación acreditable, porque 67 de 71 experiencias no tienen monto
registrado y los montos están en los papeles.

---

## 8. Lo que te pido: perspectiva crítica fresca

Vengo de un día en que me equivoqué dos veces en la misma dirección —dar por inexistente lo que no
había mirado— y lo que sigue lo escribí yo, así que arrastra mis supuestos. **Entra a discutir, no a
continuar.** Estas son las costuras por donde yo empezaría:

**El dato que metí a la base lo leí yo, no el sistema.** Las 17 fechas de colegiatura las transcribí
de los diplomas y las escribí directo con SQL. Nadie las confirmó y no pasaron por el pipeline. Son
exactamente el tipo de dato que el paso 2 de mi propio plan prohíbe. ¿Debería revertirlas y hacerlas
pasar por el mismo flujo de confirmación que exijo para los periodos? Yo creo que sí y no lo hice por
tiempo.

**Cambié el motor de reglas sin correr las pruebas.** `tsc` pasa, pero `npm test` no se ha ejecutado.
Si algo se rompió, está roto desde hoy.

**Mi cálculo de los seis traslapes no es el del sistema.** Lo hice en Python, fuera del motor, usando
periodos que todavía no están en la base y reusando el umbral de tres días de borde. Que mis números
coincidan con los que dará la plataforma es una hipótesis, no un hecho. Verifícalo.

**La gravedad que elegí puede estar mal.** Puse `SIN_PERIODO` y `PERIODO_SIN_TRASLADAR` como
`FALTA_DATO` para no inventar bloqueos. Pero una experiencia que no declara cuándo ocurrió es
incomputable, y hay un argumento sólido para que bloquee. Me incliné por el lado conservador; no estoy
seguro de que sea el correcto.

**Asumí que el diploma de colegiatura es la última página de cada documento de título.** Acerté 17 de
17, pero es un supuesto sobre cómo están armados estos dos expedientes, no una regla.

**Leí «177495» en un diploma escaneado.** Lo amplié y lo verifiqué, y aun así es un dígito de
diferencia contra la ficha. Antes de que GBO lo use como hallazgo, que alguien más mire esa página.

**Y la duda de fondo, que es de criterio y no de código:** le dije a Willy que no limpiara la data,
que los huecos son el producto y que llegar con 25 reparos es mejor que llegar con 25 campos
rellenados en silencio. Sigo creyendo que es correcto bajo el Acuerdo 004-2026 y porque Mónica
verifica cada ítem igual. Pero es un consejo con consecuencias comerciales un día de reunión, y
merece que alguien lo discuta de verdad antes de que se vuelva doctrina del proyecto.
