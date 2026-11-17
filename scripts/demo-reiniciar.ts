// Uso: npm run demo:reiniciar -- ruta/al/CARTERA_PROCESOS.xlsx
// Deja la base de demostración solo con la cartera del Excel: borra procesos, fechas, propuestas, pasos, historial
// y oportunidades. Conserva los usuarios, las claves de la extensión, la configuración, los responsables y el repositorio.
import { readFileSync, writeFileSync } from 'node:fs';
import { abrirBase } from '../lib/db';
import { importarFilas, leerExcelCartera } from '../core/cartera/importar_excel';

const RUTA = process.env.DATABASE_PATH ?? './data/demo.db';
if (!/demo/.test(RUTA)) {
  console.error('Por seguridad, el reinicio solo se aplica a una base cuyo nombre contenga «demo».');
  process.exit(1);
}
const archivo = process.argv[2];
if (!archivo) {
  console.error('Uso: npm run demo:reiniciar -- ruta/al/CARTERA_PROCESOS.xlsx');
  process.exit(1);
}
const filas = await leerExcelCartera(readFileSync(archivo));
const db = abrirBase(RUTA);
const OPERACION = [
  'actividades', 'pasos_postulacion', 'postulaciones', 'candidatos_postor', 'capturas_ficha', 'notificaciones_seace',
  'puntos_control', 'migracion_propuesta', 'ejecuciones', 'oportunidades', 'acciones_seace', 'historial', 'hitos', 'procesos',
];
db.pragma('foreign_keys = OFF');
// El historial es de solo agregado; en la demostración se suspende esa regla solo para vaciarlo.
const reglas = db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'historial'`).all() as { sql: string }[];
db.transaction(() => {
  db.exec('DROP TRIGGER IF EXISTS historial_sin_update; DROP TRIGGER IF EXISTS historial_sin_delete;');
  for (const t of OPERACION) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`UPDATE qc_revisiones SET proceso_id = NULL, postulacion_id = NULL`).run();
  db.prepare(`DELETE FROM configuracion WHERE clave IN ('excel_cartera_importado', 'excel_ultima_importacion')`).run();
  for (const r of reglas) db.exec(r.sql);
})();
db.pragma('foreign_keys = ON');
const r = importarFilas(db, filas, 'sistema');
db.prepare(`INSERT OR REPLACE INTO configuracion (clave, valor) VALUES ('excel_cartera_importado', ?)`).run(new Date().toISOString());
writeFileSync('docs/cartera_excel.json', JSON.stringify(filas, null, 1));
db.pragma('wal_checkpoint(TRUNCATE)');
db.exec('VACUUM');
console.log(`Base reiniciada con el Excel: ${r.creadas} convocatorias, ${r.conCronograma} con cronograma, ${r.socios} socios como candidatos a postor.`);
