// Carga db/semillas/datos_prueba.sql en la base que usa la app.
// Úsalo una sola vez, con el servidor detenido y después de haberlo abierto al menos una vez (para que existan las tablas).
//   node cargar_semillas.mjs            -> PGlite (misma carpeta que server.js)
//   $env:DATABASE_URL="postgres://..."; node cargar_semillas.mjs   -> PostgreSQL
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const sql = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'db', 'semillas', 'datos_prueba.sql'), 'utf8');

if (process.env.DATABASE_URL) {
  const { default: pg } = await import('pg');
  const cliente = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await cliente.connect();
  await cliente.query(sql);
  await cliente.end();
} else {
  const { PGlite } = await import('@electric-sql/pglite');
  const base = process.env.LOCALAPPDATA || join(homedir(), '.local', 'share');
  const db = new PGlite(process.env.DATOS_DIR || join(base, 'ServicioSocial', 'datos'));
  await db.waitReady;
  await db.exec(sql);
  await db.close();
}
console.log('Datos de prueba cargados.');
