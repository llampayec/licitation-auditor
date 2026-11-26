# El hilo — qué sistema estamos construyendo

**Leer esto antes de construir cualquier cosa.** Fijado el 26/11/2026 con Willy, después de semanas
de trabajo que se alejó de la necesidad original.

## La necesidad

Antes de presentar una propuesta, GBO tiene que saber, certificado por certificado, si lo que
acredita corresponde a la realidad. Ese es el cuello de botella que anunció y el riesgo que pesa:
bajo el Acuerdo de Sala Plena 004-2026, un certificado cuyo contenido no corresponde a la realidad
basta para la descalificación, aunque no haya dado ventaja.

La realidad de una obra pública está en el registro oficial, no en la oferta. Por eso el sistema
existe para una sola cosa: **poner cada certificado al lado del registro oficial de su obra y mostrar
si corresponde.** Todo lo demás existe para servir a eso. El sistema muestra; la persona decide.

## El flujo, completo

1. **Leer el certificado.** Quién, qué obra y qué tramo, quién lo emite, con qué cargo, en qué
   periodo y para qué entidad. Cada dato con su página.
2. **Encontrar la obra en el registro oficial.** Infobras para la obra física; el SEACE para el
   contrato de supervisión, porque el supervisor no figura como contratista en Infobras;
   Invierte.pe por el CUI. Se busca con el nombre que trae el papel, tramo incluido.
3. **Ponerlos lado a lado.** Obra, tramo, entidad, empresa y plazo, frente a frente.
4. **Una persona confirma.** Corresponde, corresponde con observación, el registro es otra obra, o
   no está en el registro. Queda guardado quién lo confirmó y cuándo.
5. **Resultado por persona y por propuesta.** El estado vive en el certificado, y se ve desde dos
   lugares: el perfil de la persona (pestaña Certificados, donde también se sube uno nuevo) y la
   propuesta en la que se presentó (Repositorio → Propuestas). Lo que se confirma en uno se ve en
   el otro.

**Propuesta es lo que se está preparando para presentar.** Se arma desde un proceso de la cartera:
el plantel nace con el plantel tipo de la tipología del proceso (carreteras, colegios, hospitales),
tomado de las propuestas reales de GBO; los candidatos de cada cargo salen ordenados por cargo,
tipología y años, con cuántos certificados tienen confirmados; y debajo se ven los certificados del
equipo, primero los de la misma tipología. Las ofertas ya presentadas quedan como historial.

**El recorrido de una propuesta, en la pantalla del plantel:** (1) cargos, del plantel tipo o de
las bases; (2) personas, eligiendo en cada cargo entre quienes ya lo ocuparon, y se guarda al
elegir; (3) certificados del equipo, confirmados contra el registro oficial ahí mismo o desde el
perfil de cada persona («Verificar» y se vuelve al plantel); (4) reporte, archivando con fecha la
verificación de todo el equipo, que queda en el perfil de cada uno.

**Dónde se trabaja.** Perfil → Certificados, o Repositorio → Propuestas → una en preparación. Las
demás pantallas del repositorio son consulta.

## Cuándo está hecho

Una oferta está revisada cuando **cada uno de sus certificados tiene un estado confirmado por una
persona contra el registro oficial.** Al 26/11/2026: 17 de 71 certificados están contrastados en
`/repositorio/contraste/certificados`, y ninguno tiene todavía la confirmación guardada.

## Las tres reglas

- **Antes de construir algo, preguntar si acerca un certificado a quedar contrastado.** Si no, espera.
- **Ningún dato entra sin su página.** Lo que no se puede señalar en el papel no se muestra.
- **Lo inexacto se borra, no se marca.** Un dato que no corresponde al papel sale de la base el
  mismo día en que se descubre, no después de la reunión.

## Lo que sigue, en orden

1. Aplicar `db/correcciones/2026-11-26-periodos-verificados.sql`.
2. ~~Que la confirmación sea un gesto y quede guardada.~~ Hecho el 26/11: botones en cada
   certificado, con autor y fecha; el contraste sugerido vive en `rep_contraste`.
3. Cubrir los 54 certificados restantes: buscar su registro con el nombre y el tramo del papel.
4. Automatizar la búsqueda del paso 2 con la API de Claude. Es lo que hoy se hace a mano por lote.

## Fuera de este hilo

El motor de reglas internas (papel contra ficha, gravedades, traslado de periodos) queda como está:
sirve, pero compara la oferta consigo misma y no prueba nada frente al Tribunal. La regla de
traslape se mantiene. La cartera de procesos es otro sistema y no se toca desde este hilo.

## Lo que se aprendió el 26/11

- **El parecido de nombre engaña.** De 16 propuestas de Infobras con nombre parecido, 11 eran el
  tramo vecino u otro contrato de la misma carretera. Solo se ve con los dos documentos al lado.
- **El OCR anterior tomaba la fecha de emisión como término**, y en un caso la suspensión de la obra
  como periodo. Ocho periodos estaban mal; se corrigieron contra el papel.
- **Una lectura guardada con otra instrucción no la ven las reglas.** Un certificado sin lectura
  vigente no produce reparos y parece sano.
