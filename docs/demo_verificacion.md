# Demostración a GBO — Verificación de certificados

Qué mostrar, en qué orden y qué no tocar. Pensado para quince minutos.

## Antes de empezar

```
npm run dev          # http://localhost:3000
```

Entrar como Mónica. Tener la extensión cargada en Chrome (versión 1.7 o superior) y
`brew install tesseract-lang` instalado, que mejora la lectura de los papeles escaneados.

Dejar **una verificación ya archivada** de Franz López Ocampo antes de la reunión: se entra a su
ficha, pestaña Verificación, botón «Archivar con fecha». Así hay un resultado fechado que enseñar
sin depender de que todo salga en vivo.

## El recorrido

**1. El problema, en su propio lenguaje.** Repositorio → *Personal clave por cargo*. Arriba, el
filtro **Carreteras** muestra 11 de 17, y al lado dice cuántos tienen reparos que pueden costar la
propuesta. Ese es el cuello de botella que ellos anunciaron, ahora contado.

**2. Una persona.** Clic en **Verificar** en la fila de Franz López Ocampo. La hoja abre con **lo
que se comprobó**: seis líneas con su veredicto. Ahí se ve el trabajo hecho —5 de 5 obras con
certificado, ningún traslape entre las cinco— y no solo lo que falló.

Conviene detenerse en las tres señales, porque es el corazón del diseño: **cumple**, **falla** y
**no se pudo comprobar**. Que nadie haya consultado el registro oficial no es un aprobado. Un
sistema que mezcla esas dos cosas da tranquilidad falsa, que es exactamente lo que no se puede
permitir antes de presentar una propuesta.

Más abajo, cada obra con su periodo, el certificado enlazado a la página exacta del PDF, el registro
oficial, el rol en el consorcio y las paralizaciones. **Lo que falta aparece dicho, no en blanco.**

**3. El dato que bloquea.** Arriba, en rojo: «CIP 66744 · sin fecha: la experiencia no se puede
computar». Sirve para explicar la regla de la Ley 32069 —la experiencia cuenta desde la
colegiatura— y para pedir el dato que falta.

**4. Contra el registro oficial.** En una obra, clic en **Consultar en Infobras**. La extensión
busca sola, ofrece los candidatos, y al confirmar trae el CUI, el código SNIP, las fechas oficiales
de la obra y el ejecutor. Volver a la hoja: la línea ya no dice «sin consultar», dice qué se
encontró y cuándo se consultó.

Conviene decir por qué el ejecutor no se compara solo: GBO acredita supervisión, de modo que el
ejecutor del registro normalmente no es el consorcio del certificado. El sistema lo muestra y pide
confirmar el rol, en vez de marcar un error que sería falso en casi todas las fichas.

**5. Un certificado suelto.** Repositorio → *analizar un certificado nuevo*. Subir un PDF. Muestra
qué leyó y **el fragmento del papel donde lo leyó**, propone a quién pertenece con su porcentaje de
parecido, y señala lo que impediría acreditarlo. No archiva solo: una persona confirma.

**6. Que la revisión manual quede.** En cualquier obra, marcar el registro oficial como **conforme**
o **con observación**. Queda escrito quién revisó y qué día. Vale la pena decir que una observación
pesa igual que un conforme: quien revisa a veces encuentra algo que ninguna regla sabe mirar.

**7. El entregable.** **Imprimir o exportar a PDF**. Sale la hoja sin la navegación, con los enlaces
vivos: quien reciba el archivo puede abrir el certificado desde ahí. Y **Archivar con fecha** guarda
el reporte tal como salió ese día; lo archivado no cambia aunque después se corrijan los datos, que
es lo que lo vuelve respaldo y no una foto del presente.

## Qué no mostrar todavía

- **Invierte.pe** pide captcha. La extensión llena el código y señala dónde escribir, pero la
  persona resuelve el captcha. Enseñarlo solo si preguntan por el CUI.
- **Paralizaciones**: el registro da el estado actual de la obra, no los periodos de paralización.
  La plataforma avisa en qué obras mirar; el cuánto sigue siendo trabajo a mano.
- **Reporte de plantel completo**: queda para cuando se construya la sección que genera la
  propuesta.

## Las preguntas que conviene hacerles

1. **¿Dónde averigua el comité?** Si consulta Infobras, contrastar contra Infobras alcanza. Si pide
   constancia de la entidad, hay que pedirla antes de presentar. De esa respuesta depende el alcance.
2. **¿Qué incidencias les han costado una propuesta?** Las reglas de hoy salieron de dos casos.
3. **Las fechas de colegiatura**: están en los diplomas del CIP que ya tienen escaneados.
