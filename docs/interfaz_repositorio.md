# Repositorio — crítica de interfaz y cambios propuestos

23/11/2026. Escrito mirando la página y el código, con referencias de sistemas de diseño públicos.

## Por qué se ve desagradable

**Dos lenguajes visuales en la misma página.** «Empresas» es una tabla con cabeceras y filas.
«Personal clave» es una rejilla de tarjetas. Son el mismo tipo de contenido —un padrón de entidades
con sus atributos— resuelto de dos maneras distintas, y la página se lee como dos productos
pegados. Esto solo explica la incomodidad; lo que sigue explica el estorbo.

**Tarjetas para datos que hay que comparar.** Las 17 personas están repartidas en tarjetas por
cargo. Así no se puede ordenar por años, ni ver la banca completa de un vistazo, ni comparar dos
candidatos. La guía de *Smart Interface Design Patterns* lo dice sin rodeos: las tarjetas sirven
para registros autónomos y «la comparación es difícil»; la tabla es para datos que se contrastan
lado a lado. Armar un plantel es comparar.

**La fila se fue cargando sin rediseñarse.** Cada persona trae hoy nombre, profesión, colegiatura,
años, punto de reparos, «Verificar», «Título» y «N certificados». Ocho elementos en una línea a la
que se le fueron colgando cosas, incluidas las que agregué esta semana.

**El color está invertido.** Las empresas muestran cinco ✓ verdes por fila. Lo que cumple no
necesita grito; lo que falta sí. GOV.UK lo resuelve al revés en su lista de tareas: lo completado
va en texto plano sin etiqueta, y la etiqueta de color queda para lo que todavía exige acción.

**Jerarquía plana.** Empresas, Personal y Ofertas pesan igual, aunque casi todo el uso está en
Personal.

**Nada ordena por urgencia.** «6 con reparos que pueden costar la propuesta» vive en letra chica
junto a los filtros, y esos seis no suben a ninguna parte.

## Referencias que sirven para este caso

**[GOV.UK Summary list](https://design-system.service.gov.uk/components/summary-list/)** — el
patrón para datos de perfil: pares dato/valor con una acción «Cambiar» por fila. Es exactamente lo
que son el encabezado de la ficha y cada bloque de obra de la hoja de verificación.

**[GOV.UK Task list](https://design-system.service.gov.uk/components/task-list)** y los
**[status tags de HMRC](https://design.tax.service.gov.uk/hmrc-design-patterns/status-tags-in-task-list-pages)**
— el patrón para «esto es lo que hay que revisar y en qué va cada cosa». Tres reglas de ahí que no
estamos aplicando: la fila entera es el enlace, no un verbo al final; lo completado va sin etiqueta
para que destaque lo pendiente; y los nombres de tarea van cortos y en mayúscula inicial sola.
También avisa cuándo *no* usarlo: para mostrar respuestas ya dadas, va una summary list.

**[Task list del NHS](https://service-manual.nhs.uk/design-system/components/task-list)** — la
misma familia, con vocabulario de estados algo distinto; útil para contrastar.

**[Cards vs. lists vs. tables vs. data grids](https://smart-interface-design-patterns.com/articles/cards-vs-lists-vs-tables-vs-data-grids/)**
— el criterio para decidir la rejilla contra la tabla.

## Cambios propuestos

Ordenados por lo que rinden frente a lo que cuestan.

### Visuales

1. **Personal: de rejilla de tarjetas a una tabla ordenable.** Columnas: nombre, cargo, tipo de
   obra, años acreditables, reparos, documentos. Agrupar por cargo pasa a ser un criterio de orden,
   no la estructura de la página. Con 17 personas la tabla entra en una pantalla; la rejilla no.
2. **Ordenar por lo que bloquea, de mayor a menor, por defecto.** Quien puede costar una propuesta
   aparece arriba sin que nadie lo busque.
3. **Quitar los ✓ verdes de empresas y mostrar solo lo que falta.** Una fila sin nada es una fila
   completa, y eso se lee más rápido que contar cinco palomitas.
4. **Una fila, cuatro columnas.** Lo demás —título, certificados— vive en la ficha, que es donde se
   mira un documento.
5. **Bajar el peso de Empresas y Ofertas.** Plegadas por defecto o en pestañas, con Personal como
   vista principal.
6. **En la hoja de verificación, cambiar ✓/✗/○ por etiquetas solo donde falta algo.** Hoy marco con
   verde lo que cumple; la guía de GOV.UK deja lo cumplido en texto plano y reserva el color para lo
   pendiente, que es lo que la persona tiene que hacer.

### De funcionamiento

7. **La habilidad del CIP, no solo la fecha de colegiatura.** Esto es lo más importante de la lista
   y hoy no existe. La colegiatura dice desde cuándo cuenta la experiencia; las bases suelen exigir
   además que el profesional esté **hábil a la fecha de presentación**, y la habilidad se renueva y
   vence. Un plantel con todos colegiados puede ser inadmisible si uno no está hábil. **Confirmar
   con GBO antes de construir**, porque si es así es un campo con fecha de vencimiento y un aviso,
   no un dato más.
8. **Búsqueda viva en la tabla**, por nombre y por cargo, sin recargar.
9. **Adoptar en bloque el periodo del papel.** Hoy son 22 obras a un clic cada una; una acción
   múltiple con revisión previa las resuelve de una vez.
10. **Completitud por persona.** «4 de 6 comprobaciones» en la fila dice de un vistazo a quién le
    falta poco, que es por donde conviene empezar.

## Lo que no cambiaría

El agrupamiento por obra dentro de la hoja de verificación, que costó llegar a él y es lo que hace
que un reparo se entienda sin reconstruir de qué obra hablaba. Y la distinción entre cumple, falla
y no se pudo comprobar, que es la que evita la tranquilidad falsa.
