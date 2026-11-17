# Control de calidad documental

Compara las bases de un concurso con el expediente de la propuesta, requisito por requisito, y entrega un veredicto y un Excel trazable. Se abre desde **Control de calidad** en el menú o desde el paso 6 de cada propuesta.

## Instalar (una sola vez, en el Mac)

```
npm install
```

No hace falta instalar nada más: la plataforma trae su propio lector de PDF y de escaneos (Tesseract en JavaScript). Si además instala `brew install poppler tesseract tesseract-lang`, la plataforma los usa automáticamente porque son más rápidos con escaneos pesados (`LECTOR=auto`; fuerce uno con `LECTOR=nativo` o `LECTOR=js`).

Variables en `.env` (ver `.env.example`):

| Variable | Qué hace |
|---|---|
| `AI_PROVIDER` | `simulado` (sin IA, solo para probar el recorrido), `groq` (pruebas) o `claude` (real) |
| `ANTHROPIC_API_KEY` / `ANTHROPIC_MODEL` | clave y modelo de Claude; use la clave de GBO con tope de gasto |
| `GROQ_API_KEY` / `GROQ_MODEL` | clave y modelo de Groq para pruebas |
| `DATA_ROOT` | carpeta donde se guardan los originales (solo lectura) |
| `OCR_PROVIDER`, `OCR_LANGS` | `tesseract` y `spa+eng` por defecto |
| `MAX_UPLOAD_MB` | tamaño máximo por archivo |

Reinicie la plataforma tras cambiar `.env`.

## Recorrido

1. **Nueva revisión**: nombre, objeto, fecha de presentación, bases y expediente (PDF, DOCX, XLSX, JPG, PNG). Se leen y clasifican solos; los escaneos pasan por Tesseract.
2. **Requisitos**: «Extraer requisitos de las bases». Edite, quite o añada; luego **Aprobar**. Cualquier cambio posterior exige aprobar de nuevo.
3. **Ejecutar análisis**: una corrida inmutable (RUN-fecha-hora). Si se interrumpe, se reanuda sin repetir lo hecho.
4. **Resultados**: veredicto, cumplimiento, incumplimiento, cobertura, filtros y **Descargar Excel**. Cada requisito muestra su evidencia con documento y página.
5. **Corrección del auditor**: cambia el estado con motivo obligatorio; queda en la bitácora.

## Reglas de decisión

- La IA interpreta; el código decide: sumas, comparaciones de montos, vigencias y experiencia (sin contar dos veces los periodos traslapados) las calcula el código. Si el código contradice a la IA, el requisito queda **NO DETERMINABLE** con la contradicción a la vista.
- Estados: CUMPLE, NO CUMPLE, NO DETERMINABLE. Un eliminatorio que no cumple da NO CUMPLE; uno no determinable da PENDIENTE DE REVISIÓN.
- Cada cita de evidencia se verifica contra el texto de la página; si no aparece, se rechaza.
- **Traducciones**: marque en «Documentos» qué archivo es traducción de cuál. La evidencia se toma de la traducción y el código señala cifras y fechas que difieren del original. Un documento en otro idioma sin traducción se anota como evidencia faltante.
- Las cifras leídas por OCR se marcan para confirmar sobre la imagen.
- El Excel es un insumo técnico para el auditor; no es opinión legal ni califica subsanabilidad.

## Lo que falta verificar con documentos reales de GBO

Llamadas reales a Claude y Groq (modelo y límites de Groq), tiempos de OCR con escaneos pesados, y el comportamiento con bases reales. El modo simulado solo prueba el recorrido, no la calidad del análisis.
