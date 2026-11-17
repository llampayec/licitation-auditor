# Repositorio

Memoria reutilizable de GBO: empresas (clientes postores y socios), profesionales, su experiencia y los documentos que la sustentan.

- **Empresas**: la facturación acreditable se calcula sumando sus contratos en soles por su participación. No se escribe a mano.
- **Profesionales**: los años salen de la unión de los periodos de sus cargos (los traslapes no cuentan dos veces). Un cargo sin fecha de inicio y fin aparece "por completar" y no suma.
- **Documentos**: apuntan a un archivo (fuente) y a sus páginas; el enlace abre el PDF en esa página. Se puede subir un archivo nuevo o señalar páginas de una oferta ya cargada.

## Carga inicial

`docs/repositorio_semilla.json` tiene lo extraído de las ofertas técnicas CP 01-2026 (Huancavelica) y CP 04-2026 (Gobierno Regional de Áncash): 3 empresas, 17 profesionales, 71 experiencias y sus documentos con páginas.

```
npm run demo:repositorio            # base de demostración (data/demo.db)
npm run repositorio:cargar          # base real
```

Los PDF se leen de `data/repositorio/originales/` (o la carpeta que se pase como argumento) y se copian a `data/repositorio/fuentes/`. El comando se puede repetir: no duplica.

Datos que quedaron por confirmar en el escaneo (se ven en ámbar en la plataforma): periodos de algunos certificados, colegiatura de Carla Cruz Rojas y de Carlos Banda Quintana.

## Centro de control

Cada propuesta en curso muestra la lógica del Excel de cartera: valor referencial, oferta mínima (90 % del VR), experiencia exigida (por defecto, una vez el VR; se puede cambiar con el monto de las bases) y los candidatos a postor con su porcentaje. La suma de la facturación de los candidatos no descartados dice si alcanza o cuánto falta. Es una lectura para decidir; la verificación formal es el control de calidad.
