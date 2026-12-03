# El problema de la detección — enunciado

Para entregar a quien vaya a atacarlo, sea una persona, otra sesión o un modelo con acceso a
la red del OECE. Todo lo de acá está medido el 2026-12-03; nada es supuesto salvo donde dice.

---

## Qué tiene que lograr el sistema

Reproducir, sin una persona ejecutándolo, el resultado del prompt que el área operativa de GBO
corre a mano cada mañana. Ese prompt está guardado verbatim en `docs/criterio/prompt_gbo.md` y
es la especificación. Su salida real del 19/11/2026 —el «Radar integral de oportunidades GBO»—
es la referencia contra la que se mide.

## Dónde estamos

El radar del 19/11 lista 38 códigos del SEACE. Nuestra detección automática encuentra 23, o
sea el **61%**. Sumando los procesos que ya estaban en la cartera importada del Excel, 30 de
38, el 79%.

De los montos que compartimos, 26 de 28 coinciden al céntimo. Los dos que no:

| Código | Radar | Nosotros |
|---|---|---|
| CP CON-SM-1-2026-GRL/UELS/CS-1 | 2.311.691,38 | 2.499.125,80 |
| CP-ABR-1-2026-MDP/C-1 | 132.531,89 | 270.943,40 |

## Qué falta encontrar

Ocho códigos que el radar trae y nosotros no:

| Código | Monto | Entidad presente en nuestra base |
|---|---|---|
| CP-ABR-4-2026-GRP-PECHP-40600-2 | 407.612,19 | **no, cero procesos** |
| CP CON-SM-28-2026-GR-CUSCO-GRTC-1 | 14.062.891,91 | **no, cero procesos** |
| CP CON-SM-11-2026-CS-GRP-1 | 2.120.675,36 | sí, 28 procesos |
| CP CON-SM-11-2026-MDCH-C-1 | 969.376,49 | sí, 18 procesos |
| CP-ABR-51-2026-COMITE-MDM-1 | 80.000 | sí, 19 procesos |
| CP-ABR-7-2026-COM-MDN-1 | 235.604,33 | sí, 1 proceso |
| LP-SM-34-2026-GRJ-1 | 5.207.587,35 | sí, 15 procesos |
| LP-SM-25-2026-CS/GR PUNO-1 | 6.784.643,42 | sí, 15 procesos |

Dos entidades sin un solo proceso en toda la base apuntan a algo sistemático. Las otras seis
son de entidades bien cubiertas, así que se perdieron una a una.

## Cómo funciona hoy la detección

`core/postulaciones/engine/busqueda.ts`. Para cada mes del barrido y cada categoría, pagina la
ruta `/search` de la API de datos abiertos del OECE
(`https://contratacionesabiertas.oece.gob.pe/api/v1`) y guarda lo que cumple alguno de los tres
criterios sembrados en la tabla `criterios_busqueda`. Cada criterio es una lista de tipos de
procedimiento y una lista de palabras que el objeto debe contener.

Parámetros vigentes: tres meses hacia atrás; categorías `services` y `works`; páginas de 50 con
tope de 40, o sea **2.000 resultados por mes y por categoría**.

## Lo que ya quedó descartado

- **Piso de monto.** El criterio de abreviados exigía un millón y descartaba al ingresar todo
  lo que estuviera por debajo. Corregido el 2026-12-03 (migración 039). Al quitarlo, las
  oportunidades pasaron de 440 a 1.290 y los abreviados con monto publicado de 1 a 588.
- **Ventana de un mes.** El barrido traía solo el mes en curso. Ahora trae tres, que es lo que
  pide el prompt. Octubre aportó 629 procesos que nunca habíamos visto.

Entre las dos correcciones la cobertura subió de 37% a 61%. El 39% restante es el problema.

## Hipótesis abiertas, en orden de sospecha

1. **Truncamiento por el tope de paginación.** 2.000 resultados por mes y categoría. Si un mes
   supera ese número, lo que sigue se descarta sin aviso, y si la API devuelve ordenado, el
   corte es siempre contra la misma parte del mes. Dos entidades con cero procesos encaja.
   Se comprueba con `node scripts/barrido-tope.mjs`, que solo pregunta cuántas páginas hay.
2. **Palabras del objeto.** Los criterios exigen que el objeto contenga alguna de una lista
   cerrada. Una redacción que no use ninguna se pierde en silencio. Ya pasó con los sectores:
   111 de 440 objetos no activaban ninguna palabra, y el faltante era vocabulario real como
   «movilidad urbana» o «I.E».
3. **Tipos de procedimiento.** Los criterios enumeran tipos. Un tipo que no esté en la lista no
   entra nunca.
4. **Categoría.** El barrido pide `services` y `works`, no `goods`.
5. **Fuera de los tres meses.** Convocatorias anteriores a octubre con presentación futura.

## Cómo se comprueba cada una

Para 1, el script ya existe. Para las demás hace falta traer de la API los ocho códigos
faltantes por su `ocid` o por búsqueda, mirar su objeto, su tipo y su categoría, y pasarlos por
`cumple()`. Eso contesta de un golpe cuál de las hipótesis los explica y cuántos quedan sin
explicar.

## Restricciones

- La ficha del SEACE está detrás de un reCAPTCHA invisible. **El sistema no lo resuelve, no lo
  automatiza y no lo evade.** Nada de navegadores sin cabeza contra el buscador ni servicios de
  resolución de captchas. La única lectura de ficha autorizada es la extensión que opera una
  persona.
- La fecha de presentación de ofertas no está en los datos abiertos ni en las bases. Ver
  `docs/arquitectura/escalera_de_fuentes.md`.
- Las secciones 7 y 8 del prompt —multilaterales, banca y OxI/APP— no están en el OECE y son
  otra fuente. Quedan fuera de este problema.

## Qué cuenta como resuelto

Una explicación, con evidencia de la API, de por qué cada uno de los ocho no entra, y un cambio
que los haga entrar sin romper las 605 pruebas. Subir la cobertura sin saber por qué subió no
cuenta: el objetivo es que la detección sea explicable, no que el número quede bien.

## Lo que todavía nadie midió

Medimos cuánto de lo que GBO encuentra encontramos nosotros. No medimos lo inverso: de nuestras
1.290 oportunidades —300 en radar principal, 68 de ellas consultoría—, cuántas GBO consideraría
ruido. Eso no se contesta con código, se contesta mostrándoles la lista.
