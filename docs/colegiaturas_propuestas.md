# Fechas de colegiatura — propuestas para confirmar

Leídas el 21/11/2026 de los diplomas del CIP que ya están cargados en el repositorio. Esas páginas
estaban escaneadas boca abajo, que es por lo que nadie las había encontrado.

**Nada de esto está escrito en la plataforma.** Son lecturas de OCR en inglés —falta el paquete de
español— y el último dígito de un año es exactamente lo que el reconocimiento confunde. Se confirman
a ojo contra la página indicada, que es un vistazo por persona.

La columna «N° leído» es la comprobación: cuando el número del diploma coincide con el que ya estaba
registrado, sabemos que la página es de esa persona y no de otra.

| Profesional | CIP registrado | N° leído | Fecha leída | Dónde mirar |
|---|---|---|---|---|
| Adolfo Carlos Salazar Salazar | CIP 70019 | — | — | `fuentes/FTE-0002.pdf` p. 108 |
| Carla Cruz Rojas | — | — | 2021-03-19 | `fuentes/FTE-0001.pdf` p. 99 |
| Carlos Steve Banda Quintana | — | — | — | diploma no identificado |
| César Alfredo Ayala Vallenas | CIP 43277 | — | — | `fuentes/FTE-0002.pdf` p. 78 |
| Francisco Salomón Hiyo Lozada | CIP 12840 | — | 1974-03-25 | `fuentes/FTE-0002.pdf` p. 84 |
| Frank Olivie Llontop Rosales | CIP 85428 | — | 2006-02-21 | `fuentes/FTE-0002.pdf` p. 96 |
| Franz López Ocampo | CIP 66744 | 66744 ✓ | 2001-08-27 | `fuentes/FTE-0002.pdf` p. 102 |
| Henrry Lincol Porta Godoy | CIP 177995 | — | — | `fuentes/FTE-0002.pdf` p. 99 |
| Hernán Dante Rupay Obregón | CIP 127123 | 127123 ✓ | 2011-06-13 | `fuentes/FTE-0001.pdf` p. 93 |
| Jimmy Chicoma De La Cruz Huayaney | CIP 203999 | 203999 ✓ | — | `fuentes/FTE-0001.pdf` p. 90 |
| José Julio Sernaque Sosa | CIP 85158 | — | — | diploma no identificado |
| Karina Arias Arenas | CIP 106793 | 106793 ✓ | 2009-03-20 | `fuentes/FTE-0002.pdf` p. 81 |
| Leonardo de los Santos Delgado | COARPE 040063 | — | — | `fuentes/FTE-0002.pdf` p. 93 |
| Marco Antonio Víctor Mucha Córdova | CIP 101168 | 101168 ✓ | 2008-06-03 | `fuentes/FTE-0001.pdf` p. 96 |
| Miguel Gabriel Barraza Delgado | CIP 123343 | 423343 ≠ | — | `fuentes/FTE-0002.pdf` p. 105 |
| Miguel Martínez Huamán | CIP 44507 | — | — | `fuentes/FTE-0002.pdf` p. 74 |

## Qué hacer con esto

Confirmar primero las cuatro que tienen número coincidente **y** fecha: son las que sirven para la
demostración, porque permiten mostrar una ficha que computa años al lado de una que no.

Miguel Barraza salió `423343` contra el `123343` registrado: es la confusión clásica de 1 por 4 del
reconocimiento, no un error del dato registrado.

Las nueve sin fecha probablemente se recuperan instalando el español del OCR (`brew install
tesseract-lang`) y volviendo a leer: con inglés, «Agosto» salió «Agoste» y un 2017 salió «9017`.
