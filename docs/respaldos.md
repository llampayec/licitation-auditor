# Respaldos

Desde el 2026-12-05 hay dos repositorios privados en GitHub:

- **licitation-auditor** — el código. No lleva la base ni los respaldos (`data/` y `respaldos/`
  están en `.gitignore`).
- **licitation-auditor-respaldos** — sólo los respaldos comprimidos de la base. Va aparte porque la
  base trae datos de GBO y contraseñas cifradas: quien reciba el código no recibe los datos.

## Cómo se respalda

```bash
npm run respaldo           # copia local en respaldos/ (no sale de la Mac)
npm run respaldo:github    # copia verificada en el repositorio de respaldos, y la sube
```

`respaldo:github` usa la carpeta `../LICITATION-AUDITOR-respaldos` (o `RESPALDO_REPO_DIR`). Se niega
a correr si esa carpeta no es un repositorio con remoto, para no dar por respaldado algo que no salió
de la Mac. Dos corridas el mismo día reemplazan el archivo del día.

## Cuánto ocupa

Un respaldo pesa 0,8 MB comprimido (5/12/2026). Cada día agrega un archivo nuevo al historial: unos
300 MB al año. GitHub recomienda no pasar de 1 GB por repositorio; cuando se acerque, se crea un
repositorio de respaldos nuevo por año.

## Cómo se restaura

```bash
cd ../LICITATION-AUDITOR-respaldos && git pull
gunzip -c licitation-auditor-AAAA-MM-DD.db.gz > /ruta/restaurada.db
```

Un respaldo de más de 30 días ya no está en la carpeta, pero sigue en el historial:
`git log --all -- licitation-auditor-AAAA-MM-DD.db.gz` da el commit, y
`git show <commit>:licitation-auditor-AAAA-MM-DD.db.gz > copia.db.gz` lo recupera.

Antes de poner una copia restaurada en `data/`, respaldar la actual.
