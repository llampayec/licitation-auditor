# Infobras: qué devuelve de verdad

Probado contra el portal en vivo el 24 de noviembre de 2026, desde su propio origen.

## Los dos endpoints

**Búsqueda.** `GET /infobrasweb/Mapa/busqueda/obrasnombre?term=…` devuelve
`{Parameters, Code, Description, ErrorDescription, Result}`. `Result` es un arreglo de objetos con
más de ciento ochenta campos, **de los cuales el buscador solo llena `Codigo` y `NombreObra`**: el
resto viene en null aunque exista en el esquema. Dos cosas que mandan sobre la estrategia:

- **Tope de cinco resultados.** Cualquier término devuelve como máximo cinco, de modo que una
  palabra común como «carretera» entrega cinco obras cualesquiera que la contienen.
- **Coincidencia literal, no por palabras.** «Puente Montalvo» devuelve uno; «Ingenio Chachapoyas»
  devuelve cero, aunque «Ingenio» y «Chachapoyas» devuelvan cinco cada uno por separado.

**Detalle.** `GET /InfobrasWeb/Mapa/MapaEstadistico/Obra?codigo=…` devuelve lo que vuelve
comprobable un certificado: `CUI`, `NombreObra`, `Estado`, `FechaInicio`, `FechaFin`,
`AvanceFisicoReal`, `EmpresaContratista`, `EntidadNombre`, departamento, provincia y distrito.

Las fechas llegan como `1/04/2021 00:00:00`, **con el día sin cero a la izquierda**, y vienen vacías
en las obras «Sin Ejecución». Estados vistos: `Sin Ejecución`, `En Ejecución`, `Finalizado`.

## El defecto que habría arruinado la jornada

La extensión buscaba con una frase: las cuatro primeras palabras de más de cuatro letras, unidas por
espacios. Contra una API de coincidencia literal eso devuelve cero casi siempre. Probado con las
obras reales del repositorio, **las seis que medí daban cero con la frase y cinco con cualquiera de
sus palabras sueltas**. Las cuarenta consultas de carreteras habrían terminado en «el registro no
devolvió ninguna obra con ese nombre».

Corregido: se pregunta término por término y se juntan los resultados sin repetir. Se descartan las
palabras genéricas —carretera, puente, mejoramiento, tramo— no por comunes sino porque con el tope
de cinco devuelven obras cualesquiera. Se corrigió además el campo del CUI en los candidatos, que
se leía como `CodigoUnicoInversion` y se llama `CodigoUnico`.

## Lo que Infobras puede contrastar, y lo que no

Medido sobre las 34 obras de carreteras con nombre utilizable: **alrededor de un tercio aparece**.
Las que aparecen son obras regionales y locales —Saramiriza–Borja, Chupuro–Huasicancha,
Chongoyape–Cochabamba, Mazamari–Pangoa, Patahuasi–Yauri—. Las que no aparecen son los corredores
nacionales del MTC: Puerto Bermúdez–San Alejandro, La Quinua–San Francisco, Ingenio–Chachapoyas,
Casma–Yaután–Huaraz.

Tiene sentido: Infobras registra la obra física ante la Contraloría, y lo que GBO acredita son
contratos de supervisión del MTC, que se adjudican y registran por otro lado.

**Buscar con el nombre que dice el certificado, no con el del repositorio.** El papel trae el nombre
oficial casi completo y el repositorio una abreviatura. El caso que lo prueba: el certificado de
Henrry Porta dice «MEJORAMIENTO DE LA CARRETERA CHUQUICARA – PUENTE QUIROZ – TAUCA – CABANA» y eso
es textualmente lo que devuelve Infobras, mientras que el repositorio la llama «Supervisión de la
carretera Chuquicara – Pallasca, tramo Tauca – Pallasca». Lo mismo con EXP-0046, que solo se
encuentra por «Negromayo», palabra que únicamente existe en el papel.

De paso, dos nombres del repositorio quedan en duda frente al papel: EXP-0046 se registró como
«Patahuasi – Yauri – Sicuani» y el certificado dice «Pataz-Sicuaní, Tramo: Negromayo-Yauri-San
Genaro»; EXP-0054 se registró como «tramo Llama – Cochabamba» y el papel dice «Tramo: Lima –
Cochabamba».

## Lo que queda por decidir

Para los corredores nacionales hace falta otra fuente. La candidata natural es el SEACE: lo que GBO
acredita es el contrato de supervisión, y ese contrato se adjudicó ahí. Infobras responde por la
obra; el SEACE responde por el contrato, que es lo que la oferta afirma haber tenido.
