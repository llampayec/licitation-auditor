# Decisiones del módulo de control de calidad

- Corre dentro de la plataforma actual (mismo Next.js y SQLite); sin colas ni servicios aparte. Los trabajos largos van en segundo plano en el mismo proceso y se reanudan por ítem.
- Los originales viven en disco (solo lectura, huella SHA-256); el estado operativo, en SQLite. La bitácora no admite modificaciones ni borrados.
- Tesseract desde el inicio para escaneos (spa+eng); sin servicio de OCR de pago.
- Proveedor de IA intercambiable (claude, groq, simulado). Sin clave el sistema queda en simulado y lo advierte en pantalla.
- Las instrucciones a la IA están en `prompt_systems/` con versión; cada corrida registra las versiones usadas.
- El código decide los cálculos; la IA solo interpreta y cita. Las contradicciones se escalan a revisión humana.
- Una corrida es inmutable; una nueva corrida no borra las anteriores.
