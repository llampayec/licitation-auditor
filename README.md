# LICITATION-AUDITOR

Plataforma de GBO Ingenieros: control de calidad documental y seguimiento de la cartera de procesos.

## Puesta en marcha (desarrollo)

```bash
npm install
cp .env.example .env          # completar AUTH_SECRET con: openssl rand -hex 32
npm run db:migrar
npm run usuarios:crear -- tu@correo.pe "Tu Nombre" ADMIN
npm run dev                   # http://localhost:3000
```

## Comandos

| Comando | Para qué |
|---|---|
| `npm test` | Pruebas sin red |
| `npm run typecheck` | Verificación de tipos |
| `npm run build` | Compilación de producción |
| `npm run cartera:verificar` | Repite la verificación de la fuente OCDS y graba respuestas reales en `tests/cartera/fixtures/ocds/` |

## Estado

Todo está en `docs/estado.md`: dónde está el sistema, qué sigue y por qué se trabaja así. Las
mediciones que lo respaldan, en `docs/criterio/evidencia.md`. Respaldos, en `docs/respaldos.md`.
