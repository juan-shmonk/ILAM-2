import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '..');
const PUERTO = Number(process.env.PORT || 3000);

// ---------- Base de datos ----------
// Con DATABASE_URL usa un servidor PostgreSQL; sin ella, PGlite guarda los datos en este equipo.
async function abrirBase() {
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    return {
      descripcion: 'PostgreSQL en DATABASE_URL',
      query: (sql, params) => pool.query(sql, params),
      exec: (sql) => pool.query(sql),
      async transaccion(fn) {
        const cliente = await pool.connect();
        try {
          await cliente.query('BEGIN');
          const r = await fn(cliente);
          await cliente.query('COMMIT');
          return r;
        } catch (e) {
          await cliente.query('ROLLBACK');
          throw e;
        } finally {
          cliente.release();
        }
      },
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const base = process.env.LOCALAPPDATA || join(homedir(), '.local', 'share');
  const carpeta = process.env.DATOS_DIR || join(base, 'ServicioSocial', 'datos');
  mkdirSync(carpeta, { recursive: true });
  const db = new PGlite(carpeta);
  await db.waitReady;
  return {
    descripcion: `PGlite en ${carpeta}`,
    query: (sql, params) => db.query(sql, params),
    exec: (sql) => db.exec(sql),
    transaccion: (fn) => db.transaction(fn),
  };
}

async function migrar(db) {
  await db.exec('CREATE TABLE IF NOT EXISTS migraciones_aplicadas (nombre text PRIMARY KEY, aplicada_en timestamptz NOT NULL DEFAULT now())');
  const hechas = new Set((await db.query('SELECT nombre FROM migraciones_aplicadas')).rows.map((r) => r.nombre));
  const carpeta = join(RAIZ, 'db', 'migraciones');
  for (const archivo of readdirSync(carpeta).filter((f) => f.endsWith('.sql')).sort()) {
    if (hechas.has(archivo)) continue;
    await db.exec(readFileSync(join(carpeta, archivo), 'utf8'));
    await db.query('INSERT INTO migraciones_aplicadas (nombre) VALUES ($1)', [archivo]);
    console.log('Migración aplicada:', archivo);
  }
}

// ---------- Catálogos ----------
const CATALOGOS = {
  carreras: {
    titulo: 'Carreras',
    campos: [
      { c: 'nombre', e: 'Nombre', req: true },
      { c: 'creditos_minimos', e: 'Créditos mínimos', t: 'number', def: 200 },
      { c: 'creditos_complementarios_requeridos', e: 'Complementarios requeridos', t: 'number', def: 5 },
    ],
  },
  periodos: { titulo: 'Periodos', campos: [{ c: 'nombre', e: 'Nombre (ej. Enero-Junio 2027)', req: true }] },
  dependencias: {
    titulo: 'Dependencias',
    campos: [
      { c: 'nombre', e: 'Nombre', req: true },
      { c: 'representante_legal', e: 'Titular / representante legal', req: true },
      { c: 'representante_legal_puesto', e: 'Puesto del titular', req: true },
      { c: 'domicilio', e: 'Domicilio', req: true },
    ],
  },
  titulares_oficina_servicio_social: {
    titulo: 'Titular de la oficina de servicio social',
    nota: 'Al agregar una persona, queda como titular activo y la anterior se desactiva.',
    campos: [{ c: 'nombre', e: 'Nombre', req: true }, { c: 'activo', e: 'Activo', t: 'solo_lectura' }],
  },
};
const FIJOS = ['modalidades', 'tipos_programa', 'tipos_actividad', 'documentos_expediente'];

const CAMPOS_ALUMNO = ['numero_control', 'nombres', 'apellido_paterno', 'apellido_materno', 'carrera_id', 'sexo', 'fecha_nacimiento',
  'telefono', 'correo_institucional', 'correo_personal', 'numero_seguro_social', 'calle_numero', 'colonia', 'ciudad', 'estado'];
// Lo que captura cada alumno y lo que solo la oficina puede cambiar.
const CAMPOS_SERVICIO_ALUMNO = ['dependencia_id', 'programa_nombre', 'programa_objetivo', 'responsable_nombre', 'responsable_puesto',
  'responsable_telefono', 'responsable_correo', 'periodo_id', 'modalidad_id', 'fecha_inicio', 'fecha_terminacion', 'actividad_inclusion_igualdad',
  'dentro_instalaciones', 'lugar_realizacion', 'fecha_carta_asignacion', 'ciudad_carta_compromiso', 'fecha_carta_compromiso', 'plan_trabajo', 'observaciones_tarjeta'];
// Datos personales que el alumno captura y corrige mientras su solicitud no esté aceptada.
const CAMPOS_PERSONALES = ['nombres', 'apellido_paterno', 'apellido_materno', 'sexo', 'fecha_nacimiento', 'telefono', 'correo_personal',
  'numero_seguro_social', 'calle_numero', 'colonia', 'ciudad', 'estado'];
const CAMPOS_SERVICIO_OFICINA = ['semestre', 'creditos_cubiertos', 'creditos_complementarios', 'horas_acreditadas'];
const TABLAS_ALUMNO = ['carreras', 'periodos', 'dependencias', 'modalidades', 'tipos_programa', 'tipos_actividad', 'documentos_expediente'];

// Error con un mensaje que puede leer el usuario y su código HTTP.
class Aviso extends Error {
  constructor(codigo, mensaje) { super(mensaje); this.codigo = codigo; }
}

const limpio = (v) => (v === '' || v === undefined ? null : v);
const aJson = (v) => (v == null ? null : JSON.stringify(v));

async function guardarFila(q, tabla, campos, datos, id) {
  const usados = campos.filter((c) => c in datos);
  const valores = usados.map((c) => limpio(datos[c]));
  if (id) {
    const set = usados.map((c, i) => `${c} = $${i + 1}`).join(', ');
    await q.query(`UPDATE ${tabla} SET ${set} WHERE id = $${usados.length + 1}`, [...valores, id]);
    return Number(id);
  }
  const marcas = usados.map((_, i) => `$${i + 1}`).join(', ');
  const r = await q.query(`INSERT INTO ${tabla} (${usados.join(', ')}) VALUES (${marcas}) RETURNING id`, valores);
  return r.rows[0].id;
}

async function leerCatalogos(db, tablas) {
  const salida = {};
  for (const tabla of tablas) {
    salida[tabla] = (await db.query(`SELECT to_jsonb(t) AS j FROM ${tabla} t ORDER BY id`)).rows.map((r) => r.j);
  }
  return salida;
}

async function leerAlumno(q, id) {
  const a = (await q.query(`SELECT to_jsonb(a) - 'contrasena_hash' || jsonb_build_object('contrasena_propia', a.contrasena_hash IS NOT NULL) AS j
    FROM alumnos a WHERE id = $1`, [id])).rows[0]?.j;
  if (!a) return null;
  const s = (await q.query('SELECT to_jsonb(s) AS j FROM servicios_sociales s WHERE alumno_id = $1', [id])).rows[0]?.j ?? null;
  const salida = { alumno: a, servicio: s, tipos_programa: [], tipos_actividad: [], actividades: [], revision: null, reenvios: [] };
  salida.postulacion = (await q.query(`SELECT p.id, p.postulado_en, v.id AS vacante_id, v.puesto, v.programa, d.nombre AS dependencia
    FROM postulaciones p JOIN vacantes v ON v.id = p.vacante_id JOIN dependencias d ON d.id = v.dependencia_id
    WHERE p.alumno_id = $1 AND p.cancelada_en IS NULL`, [id])).rows[0] ?? null;
  salida.expediente = (await q.query('SELECT documento_expediente_id AS d FROM alumno_expediente WHERE alumno_id = $1', [id])).rows.map((r) => r.d);
  if (s) {
    salida.tipos_programa = (await q.query('SELECT tipo_programa_id AS t FROM servicio_tipos_programa WHERE servicio_id = $1', [s.id])).rows.map((r) => r.t);
    salida.tipos_actividad = (await q.query('SELECT tipo_actividad_id AS id, detalle FROM servicio_tipos_actividad WHERE servicio_id = $1', [s.id])).rows;
    salida.actividades = (await q.query('SELECT descripcion FROM servicio_actividades WHERE servicio_id = $1 ORDER BY orden', [s.id])).rows.map((r) => r.descripcion);
    salida.revision = (await q.query(`SELECT to_jsonb(r) - 'datos_revisados' AS j FROM revisiones_solicitud r WHERE servicio_id = $1`, [s.id])).rows[0]?.j ?? null;
    salida.reenvios = (await q.query(`SELECT id, enviado_en, motivo_rechazo, observaciones_rechazo, visto_en, datos_antes, datos_despues
      FROM reenvios_solicitud WHERE servicio_id = $1 ORDER BY enviado_en DESC`, [s.id])).rows
      .map(({ datos_antes, datos_despues, ...r }) => ({ ...r, cambios: diferencias(datos_antes, datos_despues) }));    const foto = await fotoSolicitud(q, s.id);
    salida.solicitud = CAMPOS_FOTO.filter((x) => !CAMPOS_FOTO_PERSONALES.includes(x)).map(([k, campo]) => ({ campo, valor: foto[k] }));
  }
  return salida;
}

// Números del panel de vinculación. El estado de cada alumno sale de su servicio y de su revisión.
const ESTADO_ALUMNO = `CASE WHEN r.aceptado THEN 'aceptada' WHEN r.aceptado = false THEN 'rechazada'
  WHEN s.dependencia_id IS NULL THEN 'sin_iniciar' ELSE 'en_espera' END`;

async function leerIndicadores(db) {
  const base = `FROM alumnos a LEFT JOIN servicios_sociales s ON s.alumno_id = a.id LEFT JOIN revisiones_solicitud r ON r.servicio_id = s.id`;
  const totales = (await db.query(`SELECT count(*)::int AS alumnos,
      count(*) FILTER (WHERE e = 'sin_iniciar')::int AS sin_iniciar, count(*) FILTER (WHERE e = 'en_espera')::int AS en_espera,
      count(*) FILTER (WHERE e = 'aceptada')::int AS aceptadas, count(*) FILTER (WHERE e = 'rechazada')::int AS rechazadas
    FROM (SELECT ${ESTADO_ALUMNO} AS e ${base}) x`)).rows[0];
  const reenvios = (await db.query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE visto_en IS NULL)::int AS pendientes,
      count(DISTINCT servicio_id)::int AS alumnos FROM reenvios_solicitud`)).rows[0];
  // Cada grupo cuenta alumnos y cuántos ya tienen su solicitud aceptada.
  const grupo = async (nombre, union) => (await db.query(`SELECT ${nombre} AS nombre, count(*)::int AS total,
      count(*) FILTER (WHERE r.aceptado)::int AS aceptadas ${base} ${union}
    GROUP BY 1 ORDER BY total DESC, nombre`)).rows;
  const vacantes = (await db.query(`SELECT count(*)::int AS publicadas, coalesce(sum(cantidad), 0)::int AS lugares,
      coalesce(sum(${OCUPADAS}), 0)::int AS ocupados FROM vacantes v WHERE activo`)).rows[0];
  return {
    totales, reenvios, vacantes,
    carreras: await grupo('c.nombre', 'JOIN carreras c ON c.id = a.carrera_id'),
    dependencias: await grupo('d.nombre', 'JOIN dependencias d ON d.id = s.dependencia_id'),
    periodos: await grupo('p.nombre', 'JOIN periodos p ON p.id = s.periodo_id'),
    modalidades: await grupo('m.nombre', 'JOIN modalidades m ON m.id = s.modalidad_id'),
    tipos_programa: await grupo('t.nombre', 'JOIN servicio_tipos_programa x ON x.servicio_id = s.id JOIN tipos_programa t ON t.id = x.tipo_programa_id'),
  };
}

// Lo que captura el alumno, con nombres legibles, para comparar antes y después de un rechazo.
// Los datos personales se comparan en los reenvíos, pero no se repiten en la sección del servicio.
const CAMPOS_FOTO_PERSONALES = [
  ['nombre_completo', 'Nombre'], ['sexo', 'Sexo'], ['fecha_nacimiento', 'Fecha de nacimiento'], ['telefono', 'Teléfono del alumno'],
  ['correo_personal', 'Correo personal'], ['numero_seguro_social', 'Número de seguro social'], ['domicilio', 'Domicilio'],
];
const CAMPOS_FOTO = [
  ...CAMPOS_FOTO_PERSONALES,
  ['dependencia', 'Dependencia'], ['programa_nombre', 'Nombre del programa'], ['programa_objetivo', 'Objetivo del programa'],
  ['responsable_nombre', 'Nombre del responsable'], ['responsable_puesto', 'Puesto del responsable'],
  ['responsable_telefono', 'Teléfono del responsable'], ['responsable_correo', 'Correo del responsable'],
  ['periodo', 'Periodo'], ['modalidad', 'Modalidad'], ['fecha_inicio', 'Fecha de inicio'], ['fecha_terminacion', 'Fecha de terminación'],
  ['actividad_inclusion_igualdad', '¿Actividad de inclusión o igualdad?'], ['actividades', 'Actividades'], ['tipos_programa', 'Tipo de programa'],
  ['dentro_instalaciones', '¿Dentro de las instalaciones?'], ['lugar_realizacion', 'Lugar de realización'], ['tipos_actividad', 'Tipos de actividad'],
  ['plan_trabajo', 'Plan de trabajo'], ['observaciones_tarjeta', 'Observaciones de la tarjeta'], ['expediente', 'Documentos del expediente'],
  ['fecha_carta_asignacion', 'Fecha de la carta de asignación'], ['fecha_carta_compromiso', 'Fecha de la carta compromiso'],
  ['ciudad_carta_compromiso', 'Ciudad de la carta compromiso'],
];

function legible(v) {
  if (v === true) return 'Sí';
  if (v === false) return 'No';
  if (v === null || v === undefined || v === '') return null;
  const fecha = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return fecha ? `${fecha[3]}/${fecha[2]}/${fecha[1]}` : String(v);
}

async function fotoSolicitud(q, servicioId) {
  const s = (await q.query(`SELECT to_jsonb(s) || jsonb_build_object(
      'dependencia', (SELECT nombre FROM dependencias WHERE id = s.dependencia_id),
      'periodo', (SELECT nombre FROM periodos WHERE id = s.periodo_id),
      'modalidad', (SELECT nombre FROM modalidades WHERE id = s.modalidad_id),
      'actividades', (SELECT string_agg(descripcion, E'\\n' ORDER BY orden) FROM servicio_actividades WHERE servicio_id = s.id),
      'tipos_programa', (SELECT string_agg(t.nombre, ', ' ORDER BY t.nombre) FROM servicio_tipos_programa x
        JOIN tipos_programa t ON t.id = x.tipo_programa_id WHERE x.servicio_id = s.id),
      'tipos_actividad', (SELECT string_agg(t.nombre || coalesce(' (' || x.detalle || ')', ''), ', ' ORDER BY t.nombre) FROM servicio_tipos_actividad x
        JOIN tipos_actividad t ON t.id = x.tipo_actividad_id WHERE x.servicio_id = s.id),
      'expediente', (SELECT string_agg(d.nombre, ', ' ORDER BY d.nombre) FROM alumno_expediente x
        JOIN documentos_expediente d ON d.id = x.documento_expediente_id WHERE x.alumno_id = s.alumno_id)
    ) || (SELECT jsonb_build_object('nombre_completo', a.nombre_completo, 'sexo', initcap(a.sexo), 'fecha_nacimiento', a.fecha_nacimiento,
        'telefono', a.telefono, 'correo_personal', a.correo_personal, 'numero_seguro_social', a.numero_seguro_social, 'domicilio', a.domicilio)
      FROM alumnos a WHERE a.id = s.alumno_id) AS j FROM servicios_sociales s WHERE s.id = $1`, [servicioId])).rows[0].j;
  return Object.fromEntries(CAMPOS_FOTO.map(([k]) => [k, legible(s[k])]));
}

// Sin la foto del rechazo (rechazos anteriores a este registro) no hay con qué comparar.
function diferencias(antes, despues) {
  if (!antes || !despues) return null;
  return CAMPOS_FOTO.filter(([k]) => (antes[k] ?? null) !== (despues[k] ?? null))
    .map(([k, campo]) => ({ campo, antes: antes[k] ?? null, despues: despues[k] ?? null }));
}

async function guardarFilaServicio(q, alumnoId, campos, datos) {
  const previo = (await q.query('SELECT id, titular_oficina_id FROM servicios_sociales WHERE alumno_id = $1', [alumnoId])).rows[0];
  const servicioId = await guardarFila(q, 'servicios_sociales', [...campos, 'alumno_id'], { ...datos, alumno_id: alumnoId }, previo?.id);
  // La carta conserva al titular que estaba activo cuando se capturó por primera vez.
  if (!previo?.titular_oficina_id) {
    await q.query(`UPDATE servicios_sociales SET titular_oficina_id = (SELECT id FROM titulares_oficina_servicio_social WHERE activo) WHERE id = $1`, [servicioId]);
  }
  return servicioId;
}

// La oficina registra los datos personales y académicos, y revisa la solicitud.
async function guardarEstudiante(db, datos) {
  return db.transaccion(async (q) => {
    const alumnoId = await guardarFila(q, 'alumnos', CAMPOS_ALUMNO, datos.alumno, datos.alumno.id);
    const servicioId = await guardarFilaServicio(q, alumnoId, CAMPOS_SERVICIO_OFICINA, datos.servicio ?? {});
    const rev = datos.revision;
    const previa = (await q.query('DELETE FROM revisiones_solicitud WHERE servicio_id = $1 RETURNING aceptado, datos_revisados', [servicioId])).rows[0];
    if (rev && rev.aceptado !== null && rev.aceptado !== undefined) {
      // Al rechazar se guarda lo que el alumno tenía capturado; si ya estaba rechazada se conserva la foto original.
      let foto = null;
      if (rev.aceptado === false) foto = previa?.aceptado === false && previa.datos_revisados ? previa.datos_revisados : await fotoSolicitud(q, servicioId);
      await q.query('INSERT INTO revisiones_solicitud (servicio_id, aceptado, motivo, observaciones, datos_revisados) VALUES ($1, $2, $3, $4, $5)',
        [servicioId, rev.aceptado, limpio(rev.motivo), limpio(rev.observaciones), aJson(foto)]);
      // Revisar la solicitud atiende cualquier reenvío pendiente de ese alumno.
      await q.query('UPDATE reenvios_solicitud SET visto_en = now() WHERE servicio_id = $1 AND visto_en IS NULL', [servicioId]);
    }
    return alumnoId;
  });
}

// El alumno solo escribe en su propio servicio y nunca en sus datos personales.
async function guardarServicioAlumno(db, alumnoId, datos) {
  return db.transaccion((q) => escribirServicioAlumno(q, alumnoId, datos));
}

// Guarda las correcciones de un alumno rechazado y devuelve su solicitud a revisión.
async function reenviarSolicitud(db, alumnoId, datos) {
  return db.transaccion(async (q) => {
    const rev = (await q.query(`SELECT r.* FROM revisiones_solicitud r JOIN servicios_sociales s ON s.id = r.servicio_id
      WHERE s.alumno_id = $1`, [alumnoId])).rows[0];
    if (!rev || rev.aceptado) return false;
    await escribirServicioAlumno(q, alumnoId, datos);
    await q.query(`INSERT INTO reenvios_solicitud (servicio_id, motivo_rechazo, observaciones_rechazo, rechazado_en, datos_antes, datos_despues)
      VALUES ($1, $2, $3, $4, $5, $6)`,
      [rev.servicio_id, rev.motivo, rev.observaciones, rev.revisado_en, aJson(rev.datos_revisados), aJson(await fotoSolicitud(q, rev.servicio_id))]);
    await q.query('DELETE FROM revisiones_solicitud WHERE servicio_id = $1', [rev.servicio_id]);
    return true;
  });
}

async function escribirServicioAlumno(q, alumnoId, datos) {
  if (datos.alumno) {
    const aceptada = (await q.query(`SELECT 1 FROM revisiones_solicitud r JOIN servicios_sociales s ON s.id = r.servicio_id
      WHERE s.alumno_id = $1 AND r.aceptado`, [alumnoId])).rows.length;
    if (!aceptada) await guardarFila(q, 'alumnos', CAMPOS_PERSONALES, datos.alumno, alumnoId);
  }
  await q.query('DELETE FROM alumno_expediente WHERE alumno_id = $1', [alumnoId]);
  for (const d of datos.expediente ?? []) {
    await q.query('INSERT INTO alumno_expediente VALUES ($1, $2)', [alumnoId, d]);
  }
  const servicioId = await guardarFilaServicio(q, alumnoId, CAMPOS_SERVICIO_ALUMNO, datos.servicio ?? {});
  // Con una vacante ocupada, la dependencia es siempre la de esa vacante.
  await q.query(`UPDATE servicios_sociales s SET dependencia_id = v.dependencia_id
    FROM postulaciones p JOIN vacantes v ON v.id = p.vacante_id
    WHERE s.id = $1 AND p.alumno_id = s.alumno_id AND p.cancelada_en IS NULL`, [servicioId]);
  await q.query('DELETE FROM servicio_tipos_programa WHERE servicio_id = $1', [servicioId]);
  for (const t of datos.tipos_programa ?? []) {
    await q.query('INSERT INTO servicio_tipos_programa VALUES ($1, $2)', [servicioId, t]);
  }
  await q.query('DELETE FROM servicio_tipos_actividad WHERE servicio_id = $1', [servicioId]);
  for (const t of datos.tipos_actividad ?? []) {
    await q.query('INSERT INTO servicio_tipos_actividad VALUES ($1, $2, $3)', [servicioId, t.id, limpio(t.detalle)]);
  }
  await q.query('DELETE FROM servicio_actividades WHERE servicio_id = $1', [servicioId]);
  let orden = 0;
  for (const descripcion of (datos.actividades ?? []).filter((x) => x && x.trim())) {
    await q.query('INSERT INTO servicio_actividades VALUES ($1, $2, $3)', [servicioId, ++orden, descripcion]);
  }
}

async function eliminarEstudiante(db, alumnoId) {
  return db.transaccion(async (q) => {
    await q.query('DELETE FROM revisiones_solicitud WHERE servicio_id IN (SELECT id FROM servicios_sociales WHERE alumno_id = $1)', [alumnoId]);
    await q.query('DELETE FROM servicios_sociales WHERE alumno_id = $1', [alumnoId]);
    await q.query('DELETE FROM alumno_expediente WHERE alumno_id = $1', [alumnoId]);
    await q.query('DELETE FROM alumnos WHERE id = $1', [alumnoId]);
  });
}

// ---------- Vacantes ----------
const CAMPOS_VACANTE = ['dependencia_id', 'puesto', 'programa', 'descripcion', 'carrera_id', 'cantidad', 'periodo_id', 'activo'];
const OCUPADAS = '(SELECT count(*) FROM postulaciones p WHERE p.vacante_id = v.id AND p.cancelada_en IS NULL)::int';

async function leerVacantes(db, alumnoId) {
  const filas = (await db.query(`SELECT v.*, ${OCUPADAS} AS ocupadas, d.nombre AS dependencia, d.representante_legal AS titular,
      d.representante_legal_puesto AS titular_puesto, d.domicilio, c.nombre AS carrera, pe.nombre AS periodo
    FROM vacantes v JOIN dependencias d ON d.id = v.dependencia_id
    LEFT JOIN carreras c ON c.id = v.carrera_id LEFT JOIN periodos pe ON pe.id = v.periodo_id
    ${alumnoId ? 'WHERE v.activo' : ''} ORDER BY v.activo DESC, d.nombre, v.puesto`)).rows;
  if (alumnoId) {
    const carrera = (await db.query('SELECT carrera_id FROM alumnos WHERE id = $1', [alumnoId])).rows[0]?.carrera_id;
    return filas.map((v) => ({ ...v, apta: v.carrera_id === null || v.carrera_id === carrera }));
  }
  const postulantes = (await db.query(`SELECT p.id, p.vacante_id, p.postulado_en, a.id AS alumno_id, a.numero_control, a.nombre_completo
    FROM postulaciones p JOIN alumnos a ON a.id = p.alumno_id WHERE p.cancelada_en IS NULL ORDER BY p.postulado_en`)).rows;
  return filas.map((v) => ({ ...v, postulantes: postulantes.filter((p) => p.vacante_id === v.id) }));
}

async function guardarVacante(db, datos, id) {
  return db.transaccion(async (q) => {
    if (id) {
      const usadas = (await q.query(`SELECT ${OCUPADAS} AS n FROM vacantes v WHERE id = $1`, [id])).rows[0]?.n ?? 0;
      if (Number(datos.cantidad) < usadas) throw new Aviso(409, `Ya hay ${usadas} alumnos en esta vacante; no puedes dejar menos lugares.`);
    }
    return guardarFila(q, 'vacantes', CAMPOS_VACANTE, datos, id);
  });
}

// El alumno ocupa un lugar de la vacante y su servicio queda en esa dependencia.
async function postular(db, alumnoId, vacanteId) {
  return db.transaccion(async (q) => {
    const v = (await q.query('SELECT * FROM vacantes WHERE id = $1 AND activo FOR UPDATE', [vacanteId])).rows[0];
    if (!v) throw new Aviso(404, 'La vacante ya no está disponible.');
    await sinSolicitudAceptada(q, alumnoId);
    const a = (await q.query('SELECT carrera_id FROM alumnos WHERE id = $1', [alumnoId])).rows[0];
    if (v.carrera_id !== null && v.carrera_id !== a.carrera_id) throw new Aviso(409, 'Esta vacante es para otra carrera.');
    const actual = (await q.query('SELECT vacante_id FROM postulaciones WHERE alumno_id = $1 AND cancelada_en IS NULL', [alumnoId])).rows[0];
    if (actual?.vacante_id === v.id) return;
    const usadas = (await q.query('SELECT count(*)::int AS n FROM postulaciones WHERE vacante_id = $1 AND cancelada_en IS NULL', [v.id])).rows[0].n;
    if (usadas >= v.cantidad) throw new Aviso(409, 'Ya no quedan lugares en esta vacante.');
    await q.query('UPDATE postulaciones SET cancelada_en = now() WHERE alumno_id = $1 AND cancelada_en IS NULL', [alumnoId]);
    await q.query('INSERT INTO postulaciones (vacante_id, alumno_id) VALUES ($1, $2)', [v.id, alumnoId]);
    const servicioId = await guardarFilaServicio(q, alumnoId, ['dependencia_id'], { dependencia_id: v.dependencia_id });
    await q.query('UPDATE servicios_sociales SET programa_nombre = coalesce(programa_nombre, $2), periodo_id = coalesce(periodo_id, $3) WHERE id = $1',
      [servicioId, v.programa, v.periodo_id]);
  });
}

async function cancelarPostulacion(db, alumnoId) {
  return db.transaccion(async (q) => {
    await sinSolicitudAceptada(q, alumnoId);
    const r = await q.query('UPDATE postulaciones SET cancelada_en = now() WHERE alumno_id = $1 AND cancelada_en IS NULL RETURNING id', [alumnoId]);
    if (r.rows.length) await q.query('UPDATE servicios_sociales SET dependencia_id = NULL WHERE alumno_id = $1', [alumnoId]);
  });
}

async function sinSolicitudAceptada(q, alumnoId) {
  const aceptada = (await q.query(`SELECT 1 FROM revisiones_solicitud r JOIN servicios_sociales s ON s.id = r.servicio_id
    WHERE s.alumno_id = $1 AND r.aceptado`, [alumnoId])).rows.length;
  if (aceptada) throw new Aviso(409, 'Tu solicitud ya fue aceptada; pide a vinculación cualquier cambio de vacante.');
}

// ---------- Sesiones ----------
// La contraseña del alumno es su matrícula con una L mayúscula al inicio; no se guarda en la base.
// La de la oficina viene de OFICINA_CONTRASENA. Las sesiones viven en memoria y terminan al reiniciar.
const USUARIO_OFICINA = 'vinculacion';
const SESIONES = new Map();
const huella = (t) => createHash('sha256').update(String(t ?? '')).digest();
const igual = (a, b) => timingSafeEqual(huella(a), huella(b));

async function comprobarAcceso(db, usuario, contrasena) {
  const u = String(usuario ?? '').trim();
  if (u === USUARIO_OFICINA) {
    return process.env.OFICINA_CONTRASENA && igual(contrasena, process.env.OFICINA_CONTRASENA) ? { rol: 'oficina' } : null;
  }
  const a = (await db.query('SELECT id, contrasena_hash FROM alumnos WHERE numero_control = $1', [u])).rows[0];
  if (!a) return null;
  const valida = a.contrasena_hash ? contrasenaCorrecta(contrasena, a.contrasena_hash) : igual(contrasena, `L${u}`);
  return valida ? { rol: 'alumno', id: a.id } : null;
}

function cifrar(contrasena) {
  const sal = randomBytes(16);
  return `${sal.toString('hex')}:${scryptSync(String(contrasena), sal, 32).toString('hex')}`;
}

function contrasenaCorrecta(contrasena, guardada) {
  const [sal, hash] = guardada.split(':');
  return timingSafeEqual(scryptSync(String(contrasena ?? ''), Buffer.from(sal, 'hex'), 32), Buffer.from(hash, 'hex'));
}

// Un alumno crea su propia cuenta desde la pantalla de inicio de sesión.
const CAMPOS_REGISTRO = ['numero_control', 'nombres', 'apellido_paterno', 'apellido_materno', 'carrera_id', 'telefono', 'correo_institucional'];
async function registrarAlumno(db, datos) {
  for (const c of ['numero_control', 'nombres', 'apellido_paterno', 'carrera_id', 'correo_institucional']) {
    if (!String(datos[c] ?? '').trim()) throw new Aviso(400, 'Completa matrícula, nombre, apellido paterno, carrera y correo institucional.');
  }
  if (String(datos.contrasena ?? '').length < 8) throw new Aviso(400, 'La contraseña debe tener al menos 8 caracteres.');
  const limpios = Object.fromEntries(CAMPOS_REGISTRO.map((c) => [c, typeof datos[c] === 'string' ? datos[c].trim() : datos[c]]));
  return db.transaccion(async (q) => {
    const id = await guardarFila(q, 'alumnos', CAMPOS_REGISTRO, limpios);
    await q.query('UPDATE alumnos SET contrasena_hash = $2 WHERE id = $1', [id, cifrar(datos.contrasena)]);
    return id;
  });
}

function abrirSesion(res, nueva) {
  const token = randomBytes(32).toString('hex');
  SESIONES.set(token, nueva);
  res.setHeader('Set-Cookie', `sesion=${token}; HttpOnly; SameSite=Strict; Path=/`);
  return json(res, 200, nueva);
}

const tokenDe = (req) => (req.headers.cookie ?? '').match(/(?:^|;\s*)sesion=([a-f0-9]+)/)?.[1];

// ---------- Generación de formatos ----------
const FORMATOS = {
  hoja: { nombre: 'Hoja de datos', carpeta: '01_hoja_de_datos', archivo: 'hoja_de_datos',
    req: ['alumno.nombre_completo', 'alumno.numero_control', 'alumno.telefono', 'alumno.correo_institucional', 'alumno.correo_personal', 'alumno.numero_seguro_social', 'alumno.carrera', 'dependencia.nombre', 'programa.nombre', 'responsable.nombre', 'responsable.telefono', 'responsable.correo', 'servicio.responde_inclusion'] },
  solicitud: { nombre: 'Solicitud de servicio social', carpeta: '02_solicitud_servicio_social', archivo: 'solicitud',
    req: ['alumno.sexo_texto', 'alumno.telefono', 'alumno.domicilio', 'dependencia.nombre', 'programa.nombre', 'servicio.periodo', 'servicio.semestre', 'servicio.modalidad', 'servicio.fecha_inicio', 'servicio.fecha_terminacion', 'servicio.actividades_lista', 'servicio.tiene_tipo_programa', 'servicio.creditos_validos'] },
  asignacion: { nombre: 'Carta de asignación', carpeta: '03_carta_asignacion', archivo: 'carta_asignacion',
    req: ['alumno.edad', 'alumno.sexo_texto', 'alumno.domicilio', 'alumno.telefono', 'dependencia.nombre', 'programa.nombre', 'responsable.nombre', 'servicio.semestre', 'servicio.creditos_validos', 'servicio.actividades_lista', 'servicio.tiene_tipo_actividad', 'servicio.responde_instalaciones', 'servicio.titular_oficina', 'servicio.fecha_carta'] },
  tarjeta: { nombre: 'Tarjeta de control', carpeta: '04_tarjeta_control', archivo: 'tarjeta_control',
    req: ['alumno.edad', 'alumno.sexo_texto', 'alumno.domicilio', 'alumno.telefono', 'dependencia.nombre', 'programa.nombre', 'servicio.creditos_validos', 'servicio.fecha_inicio', 'servicio.fecha_terminacion'] },
  compromiso: { nombre: 'Carta compromiso', carpeta: '05_carta_compromiso', archivo: 'carta_compromiso',
    req: ['alumno.domicilio', 'alumno.telefono', 'dependencia.nombre', 'programa.nombre', 'responsable.nombre', 'servicio.semestre', 'servicio.fecha_inicio', 'servicio.fecha_terminacion', 'servicio.ciudad_compromiso', 'servicio.comp_dia'] },
  plan: { nombre: 'Plan de trabajo', carpeta: '07_plan_trabajo', archivo: 'plan_trabajo',
    req: ['dependencia.nombre', 'programa.nombre', 'responsable.nombre', 'responsable.puesto', 'servicio.ini_dia', 'servicio.fin_dia', 'servicio.plan_trabajo'] },
};

const ETIQUETAS = {
  'alumno.nombre_completo': 'Nombre', 'alumno.numero_control': 'Número de control', 'alumno.telefono': 'Teléfono del alumno',
  'alumno.correo_institucional': 'Correo institucional', 'alumno.correo_personal': 'Correo personal', 'alumno.numero_seguro_social': 'Número de seguro social',
  'alumno.carrera': 'Carrera', 'alumno.sexo_texto': 'Sexo', 'alumno.domicilio': 'Domicilio completo (calle, colonia, ciudad y estado)', 'alumno.edad': 'Fecha de nacimiento',
  'dependencia.nombre': 'Dependencia', 'programa.nombre': 'Nombre del programa', 'responsable.nombre': 'Nombre del responsable del programa',
  'responsable.puesto': 'Puesto del responsable', 'responsable.telefono': 'Teléfono del responsable', 'responsable.correo': 'Correo del responsable',
  'servicio.periodo': 'Periodo', 'servicio.semestre': 'Semestre', 'servicio.modalidad': 'Modalidad',
  'servicio.fecha_inicio': 'Fecha de inicio', 'servicio.fecha_terminacion': 'Fecha de terminación', 'servicio.ini_dia': 'Fecha de inicio', 'servicio.fin_dia': 'Fecha de terminación',
  'servicio.actividades_lista': 'Al menos una actividad', 'servicio.tiene_tipo_programa': 'Tipo de programa', 'servicio.tiene_tipo_actividad': 'Tipo de actividades',
  'servicio.responde_inclusion': 'Respuesta de inclusión o igualdad', 'servicio.responde_instalaciones': 'Si es dentro de las instalaciones',
  'servicio.titular_oficina': 'Titular de la oficina (vinculación debe registrarlo; después vuelve a guardar)', 'servicio.fecha_carta': 'Fecha de la carta de asignación',
  'servicio.ciudad_compromiso': 'Ciudad de la carta compromiso', 'servicio.comp_dia': 'Fecha de la carta compromiso', 'servicio.plan_trabajo': 'Plan de trabajo',
};

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const marca = (si) => (si ? ' X ' : ' ');
const partes = (iso) => (iso ? { dia: iso.slice(8, 10), mes: MESES[Number(iso.slice(5, 7)) - 1], anio: iso.slice(0, 4), corta: `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` } : { dia: '', mes: '', anio: '', corta: '' });

function calcularEdad(iso) {
  if (!iso) return '';
  const hoy = new Date();
  const [a, m, d] = iso.split('-').map(Number);
  let edad = hoy.getFullYear() - a;
  if (hoy.getMonth() + 1 < m || (hoy.getMonth() + 1 === m && hoy.getDate() < d)) edad -= 1;
  return String(edad);
}

async function armarContexto(db, id, captura) {
  const d = await leerAlumno(db, id);
  if (!d) return null;
  // La vista previa usa lo que el alumno tiene en pantalla en lugar de lo guardado.
  if (captura) {
    const s = captura.servicio ?? {};
    d.servicio = { ...d.servicio, ...Object.fromEntries(CAMPOS_SERVICIO_ALUMNO.filter((k) => k in s).map((k) => [k, limpio(s[k])])) };
    if (d.postulacion) {
      d.servicio.dependencia_id = (await db.query('SELECT dependencia_id FROM vacantes WHERE id = $1', [d.postulacion.vacante_id])).rows[0].dependencia_id;
    }
    d.actividades = (captura.actividades ?? []).filter((x) => x && x.trim());
    d.tipos_programa = (captura.tipos_programa ?? []).map(Number);
    d.tipos_actividad = (captura.tipos_actividad ?? []).map((x) => ({ id: Number(x.id), detalle: limpio(x.detalle) }));
    d.expediente = (captura.expediente ?? []).map(Number);
    if (captura.alumno) {
      const a = { ...d.alumno, ...Object.fromEntries(CAMPOS_PERSONALES.filter((k) => k in captura.alumno).map((k) => [k, limpio(captura.alumno[k])])) };
      const partes = [a.calle_numero, a.colonia, a.ciudad, a.estado];
      a.domicilio = partes.every((x) => x) ? partes.join(', ') : null;
      a.nombre_completo = [a.nombres, a.apellido_paterno, a.apellido_materno].filter(Boolean).join(' ');
      d.alumno = a;
    }
  }
  const uno = async (sql, p) => (await db.query(sql, p)).rows[0]?.j ?? {};
  const { alumno: a } = d;
  const s = d.servicio ?? {};
  const carrera = await uno('SELECT to_jsonb(c) AS j FROM carreras c WHERE id = $1', [a.carrera_id]);
  const dependencia = s.dependencia_id ? await uno('SELECT to_jsonb(x) AS j FROM dependencias x WHERE id = $1', [s.dependencia_id]) : {};
  const programa = { nombre: s.programa_nombre, objetivo: s.programa_objetivo };
  const responsable = { nombre: s.responsable_nombre, puesto: s.responsable_puesto, telefono: s.responsable_telefono, correo: s.responsable_correo };
  const periodo = s.periodo_id ? await uno('SELECT to_jsonb(x) AS j FROM periodos x WHERE id = $1', [s.periodo_id]) : {};
  const modalidad = s.modalidad_id ? await uno('SELECT to_jsonb(x) AS j FROM modalidades x WHERE id = $1', [s.modalidad_id]) : {};
  const titular = s.titular_oficina_id ? await uno('SELECT to_jsonb(x) AS j FROM titulares_oficina_servicio_social x WHERE id = $1', [s.titular_oficina_id]) : {};

  const ini = partes(s.fecha_inicio);
  const fin = partes(s.fecha_terminacion);
  const comp = partes(s.fecha_carta_compromiso);
  const nombrePeriodo = (periodo.nombre ?? '').toLowerCase();
  const servicio = {
    periodo: periodo.nombre, periodo_ej: marca(nombrePeriodo.includes('ene')), periodo_ad: marca(nombrePeriodo.includes('ago')),
    semestre: s.semestre, modalidad: modalidad.nombre,
    fecha_inicio: ini.corta, fecha_terminacion: fin.corta,
    ini_dia: ini.dia, ini_mes: ini.mes, ini_anio: ini.anio, fin_dia: fin.dia, fin_mes: fin.mes, fin_anio: fin.anio,
    actividades_lista: d.actividades.map((x, i) => `${i + 1}. ${x}`).join('\n'),
    creditos: s.creditos_cubiertos, creditos_validos: s.creditos_cubiertos !== undefined && s.creditos_cubiertos !== null && s.creditos_cubiertos >= carrera.creditos_minimos ? 'ok' : '',
    tiene_tipo_programa: d.tipos_programa.length ? 'ok' : '', tiene_tipo_actividad: d.tipos_actividad.length ? 'ok' : '',
    responde_inclusion: s.actividad_inclusion_igualdad === true || s.actividad_inclusion_igualdad === false ? 'ok' : '',
    responde_instalaciones: s.dentro_instalaciones === true || s.dentro_instalaciones === false ? 'ok' : '',
    inclusion_si: s.actividad_inclusion_igualdad === true ? ' X ' : '  ', inclusion_no: s.actividad_inclusion_igualdad === false ? ' X ' : '  ',
    dentro_si: marca(s.dentro_instalaciones === true), dentro_no: marca(s.dentro_instalaciones === false), lugar: s.lugar_realizacion,
    ta_otras: d.tipos_actividad.find((t) => t.id === 6) ? (d.tipos_actividad.find((t) => t.id === 6).detalle ?? 'X') : '',
    titular_oficina: titular.nombre, fecha_carta: partes(s.fecha_carta_asignacion).corta,
    ciudad_compromiso: s.ciudad_carta_compromiso, comp_dia: comp.dia, comp_mes: comp.mes, comp_anio: comp.anio,
    plan_trabajo: s.plan_trabajo, horas: s.horas_acreditadas, obs_tarjeta: s.observaciones_tarjeta,
  };
  d.actividades.forEach((x, i) => { servicio[`actividad_${i + 1}`] = x; });
  for (let i = 1; i <= 9; i++) servicio[`tp_${i}`] = marca(d.tipos_programa.includes(i));
  for (let i = 1; i <= 5; i++) servicio[`ta_${i}`] = marca(d.tipos_actividad.some((t) => t.id === i));
  for (let i = 1; i <= 4; i++) servicio[`exp_${i}`] = d.expediente.includes(i) ? 'X' : '';
  return {
    alumno: { ...a, carrera: carrera.nombre, edad: calcularEdad(a.fecha_nacimiento),
      sexo_texto: { femenino: 'Femenino', masculino: 'Masculino' }[a.sexo],
      sexo_f: marca(a.sexo === 'femenino'), sexo_m: marca(a.sexo === 'masculino'),
      sexo_mujer: marca(a.sexo === 'femenino'), sexo_hombre: marca(a.sexo === 'masculino') },
    dependencia, programa, responsable, servicio,
    revision: { si: marca(d.revision?.aceptado === true), no: marca(d.revision?.aceptado === false), motivo: d.revision?.motivo, observaciones: d.revision?.observaciones },
    minimo: carrera.creditos_minimos,
  };
}

const valorDe = (ctx, ruta) => ruta.split('.').reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), ctx);

function faltantes(formato, ctx) {
  const salida = [];
  for (const ruta of formato.req) {
    const v = valorDe(ctx, ruta);
    if (v !== undefined && v !== null && v !== '') continue;
    salida.push(ruta === 'servicio.creditos_validos'
      ? `Créditos cubiertos: se necesitan al menos ${ctx.minimo} para iniciar el servicio`
      : ETIQUETAS[ruta]);
  }
  return salida;
}

function generarDocx(formato, ctx) {
  const zip = new PizZip(readFileSync(join(RAIZ, 'formatos', formato.carpeta, 'plantilla.docx')));
  const doc = new Docxtemplater(zip, {
    delimiters: { start: '{{', end: '}}' },
    linebreaks: true,
    nullGetter: () => '',
    parser: (tag) => ({ get: (scope) => valorDe(scope, tag.trim()) }),
  });
  doc.render(ctx);
  return doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ---------- Servidor HTTP ----------
const MENSAJES = {
  alumnos_telefono_check: 'El teléfono del alumno debe tener 10 dígitos.',
  alumnos_numero_seguro_social_check: 'El número de seguro social debe tener 11 dígitos.',
  alumnos_numero_control_check: 'La matrícula solo admite letras y números.',
  alumnos_numero_control_key: 'Ya existe un alumno con esa matrícula.',
  alumnos_numero_seguro_social_key: 'Ya existe un alumno con ese número de seguro social.',
  alumnos_correo_institucional_uq: 'Ya existe un alumno con ese correo institucional.',
  alumnos_correo_institucional_check: 'El correo institucional no es válido.',
  alumnos_correo_personal_check: 'El correo personal no es válido.',
  alumnos_matricula_ck: 'La matrícula debe tener el formato 22530305: año de ingreso, 53 y cuatro dígitos.',
  servicios_sociales_responsable_telefono_check: 'El teléfono del responsable debe tener 10 dígitos.',
  servicios_sociales_responsable_correo_check: 'El correo del responsable no es válido.',
  servicios_sociales_fechas_ck: 'La fecha de terminación debe ser posterior a la de inicio.',
  servicios_sociales_semestre_check: 'El semestre debe estar entre 1 y 15.',
  servicios_sociales_lugar_ck: 'Indica dónde se realizará si es fuera de las instalaciones.',
  revisiones_solicitud_check: 'Indica el motivo si la solicitud no fue aceptada.',
};

function mensajeError(e) {
  if (e.constraint && MENSAJES[e.constraint]) return MENSAJES[e.constraint];
  if (e.code === '23503') return 'No se puede completar: el registro está en uso o la referencia no existe.';
  if (e.code === '23505') return 'Ya existe un registro con ese valor.';
  if (e.code === '23502') return `Falta un dato obligatorio (${e.column}).`;
  if (e.code === '23514') return 'Un dato no tiene un valor válido.';
  return null;
}

const json = (res, codigo, datos) => {
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(datos));
};

async function leerCuerpo(req) {
  const partes = [];
  for await (const parte of req) partes.push(parte);
  const t = Buffer.concat(partes).toString('utf8');
  return t ? JSON.parse(t) : {};
}

// La interfaz es la versión compilada de web/ (React); se genera con "npm run build" dentro de web.
const PAGINA = join(AQUI, 'web', 'dist');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };

function servirPagina(ruta, res) {
  const archivo = normalize(join(PAGINA, decodeURIComponent(ruta)));
  const valido = archivo.startsWith(PAGINA + sep) && existsSync(archivo) && statSync(archivo).isFile();
  const destino = valido ? archivo : join(PAGINA, 'index.html');
  if (!existsSync(destino)) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Falta compilar la interfaz: ejecuta "npm install" y "npm run build" en la carpeta app/web.');
  }
  res.writeHead(200, {
    'Content-Type': TIPOS[extname(destino)] ?? 'application/octet-stream',
    'Cache-Control': destino.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  res.end(readFileSync(destino));
}

async function atender(db, req, res) {
  const { pathname: ruta } = new URL(req.url, 'http://localhost');
  const m = req.method;
  let c;

  if (m === 'GET' && !ruta.startsWith('/api/')) return servirPagina(ruta, res);
  if (ruta === '/api/sesion') {
    if (m === 'GET') return json(res, 200, SESIONES.get(tokenDe(req)) ?? { rol: null });
    if (m === 'POST') {
      const { usuario, contrasena } = await leerCuerpo(req);
      const nueva = await comprobarAcceso(db, usuario, contrasena);
      if (!nueva) return json(res, 401, { error: 'Usuario o contraseña incorrectos.' });
      return abrirSesion(res, nueva);
    }
    if (m === 'DELETE') {
      SESIONES.delete(tokenDe(req));
      res.setHeader('Set-Cookie', 'sesion=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      return json(res, 200, { ok: true });
    }
  }

  if (ruta === '/api/registro') {
    if (m === 'GET') return json(res, 200, { carreras: (await db.query('SELECT id, nombre FROM carreras ORDER BY nombre')).rows });
    if (m === 'POST') return abrirSesion(res, { rol: 'alumno', id: await registrarAlumno(db, await leerCuerpo(req)) });
  }

  const sesion = SESIONES.get(tokenDe(req));
  if (!sesion) return json(res, 401, { error: 'Inicia sesión para continuar.' });
  const esOficina = sesion.rol === 'oficina';
  const prohibido = () => json(res, 403, { error: 'No tienes permiso para esta acción.' });

  if (m === 'GET' && ruta === '/api/inicio') {
    const formatos = Object.entries(FORMATOS).map(([clave, f]) => ({ clave, nombre: f.nombre }));
    if (!esOficina) return json(res, 200, { formatos, catalogos: await leerCatalogos(db, TABLAS_ALUMNO) });
    const alumnos = (await db.query(`SELECT a.id, a.numero_control, a.nombre_completo, c.nombre AS carrera, r.aceptado,
        EXISTS (SELECT 1 FROM reenvios_solicitud x WHERE x.servicio_id = s.id AND x.visto_en IS NULL) AS reenviada,
        d.nombre AS dependencia, s.dependencia_id IS NOT NULL AS iniciado
      FROM alumnos a JOIN carreras c ON c.id = a.carrera_id
      LEFT JOIN servicios_sociales s ON s.alumno_id = a.id
      LEFT JOIN dependencias d ON d.id = s.dependencia_id
      LEFT JOIN revisiones_solicitud r ON r.servicio_id = s.id
      ORDER BY a.numero_control`)).rows;
    return json(res, 200, { alumnos, formatos, definiciones: CATALOGOS, catalogos: await leerCatalogos(db, [...Object.keys(CATALOGOS), ...FIJOS]) });
  }
  if (m === 'PUT' && ruta === '/api/mi-servicio') {
    if (sesion.rol !== 'alumno') return prohibido();
    await guardarServicioAlumno(db, sesion.id, await leerCuerpo(req));
    return json(res, 200, { ok: true });
  }
  if (m === 'POST' && ruta === '/api/mi-servicio/reenviar') {
    if (sesion.rol !== 'alumno') return prohibido();
    if (!(await reenviarSolicitud(db, sesion.id, await leerCuerpo(req)))) {
      return json(res, 409, { error: 'Solo puedes reenviar una solicitud que vinculación haya rechazado.' });
    }
    return json(res, 200, { ok: true });
  }
  if (ruta === '/api/vacantes') {
    if (m === 'GET') return json(res, 200, await leerVacantes(db, esOficina ? null : sesion.id));
    if (m === 'POST') {
      if (!esOficina) return prohibido();
      return json(res, 200, { id: await guardarVacante(db, await leerCuerpo(req)) });
    }
  }
  if ((c = ruta.match(/^\/api\/vacantes\/(\d+)$/))) {
    if (!esOficina) return prohibido();
    if (m === 'PUT') return json(res, 200, { id: await guardarVacante(db, await leerCuerpo(req), c[1]) });
    if (m === 'DELETE') {
      await db.query('DELETE FROM vacantes WHERE id = $1', [c[1]]);
      return json(res, 200, { ok: true });
    }
  }
  if (m === 'POST' && (c = ruta.match(/^\/api\/vacantes\/(\d+)\/postular$/))) {
    if (sesion.rol !== 'alumno') return prohibido();
    await postular(db, sesion.id, c[1]);
    return json(res, 200, { ok: true });
  }
  if (m === 'DELETE' && ruta === '/api/mi-postulacion') {
    if (sesion.rol !== 'alumno') return prohibido();
    await cancelarPostulacion(db, sesion.id);
    return json(res, 200, { ok: true });
  }
  // La oficina retira a un alumno de una vacante y libera su lugar.
  if (m === 'DELETE' && (c = ruta.match(/^\/api\/postulaciones\/(\d+)$/))) {
    if (!esOficina) return prohibido();
    await db.transaccion(async (q) => {
      const p = (await q.query('UPDATE postulaciones SET cancelada_en = now() WHERE id = $1 AND cancelada_en IS NULL RETURNING alumno_id', [c[1]])).rows[0];
      if (p) await q.query('UPDATE servicios_sociales SET dependencia_id = NULL WHERE alumno_id = $1', [p.alumno_id]);
    });
    return json(res, 200, { ok: true });
  }
  if (m === 'POST' && (c = ruta.match(/^\/api\/alumnos\/(\d+)\/restablecer-contrasena$/))) {
    if (!esOficina) return prohibido();
    await db.query('UPDATE alumnos SET contrasena_hash = NULL WHERE id = $1', [c[1]]);
    return json(res, 200, { ok: true });
  }
  if (m === 'GET' && ruta === '/api/indicadores') {
    if (!esOficina) return prohibido();
    return json(res, 200, await leerIndicadores(db));
  }
  // Reenvíos que vinculación todavía no atiende; la página de la oficina los consulta cada cierto tiempo.
  if (m === 'GET' && ruta === '/api/notificaciones') {
    if (!esOficina) return prohibido();
    return json(res, 200, (await db.query(`SELECT x.id, x.enviado_en, x.motivo_rechazo, a.id AS alumno_id, a.numero_control, a.nombre_completo,
        x.datos_antes, x.datos_despues
      FROM reenvios_solicitud x JOIN servicios_sociales s ON s.id = x.servicio_id JOIN alumnos a ON a.id = s.alumno_id
      WHERE x.visto_en IS NULL ORDER BY x.enviado_en DESC`)).rows
      .map(({ datos_antes, datos_despues, ...n }) => ({ ...n, cambios: diferencias(datos_antes, datos_despues)?.length ?? null })));
  }
  if (m === 'POST' && (c = ruta.match(/^\/api\/notificaciones\/(\d+|todas)\/vista$/))) {
    if (!esOficina) return prohibido();
    await db.query(`UPDATE reenvios_solicitud SET visto_en = now() WHERE visto_en IS NULL ${c[1] === 'todas' ? '' : 'AND id = $1'}`,
      c[1] === 'todas' ? [] : [c[1]]);
    return json(res, 200, { ok: true });
  }
  if ((c = ruta.match(/^\/api\/catalogo\/(\w+)(?:\/(\d+))?$/)) && CATALOGOS[c[1]]) {
    if (!esOficina) return prohibido();
    const [, tabla, id] = c;
    const campos = CATALOGOS[tabla].campos.filter((x) => x.t !== 'solo_lectura').map((x) => x.c);
    if (m === 'DELETE' && id) {
      await db.query(`DELETE FROM ${tabla} WHERE id = $1`, [id]);
      return json(res, 200, { ok: true });
    }
    if (m === 'POST' || m === 'PUT') {
      const datos = await leerCuerpo(req);
      await db.transaccion(async (q) => {
        if (tabla === 'titulares_oficina_servicio_social' && !id) {
          await q.query('UPDATE titulares_oficina_servicio_social SET activo = false WHERE activo');
        }
        await guardarFila(q, tabla, campos, datos, id);
      });
      return json(res, 200, { ok: true });
    }
  }
  if (m === 'POST' && ruta === '/api/alumnos') {
    if (!esOficina) return prohibido();
    return json(res, 200, { id: await guardarEstudiante(db, await leerCuerpo(req)) });
  }
  if ((c = ruta.match(/^\/api\/alumnos\/(\d+)$/))) {
    if (!esOficina && Number(c[1]) !== sesion.id) return prohibido();
    if (m === 'GET') return json(res, 200, await leerAlumno(db, c[1]));
    if (m === 'DELETE') {
      if (!esOficina) return prohibido();
      await eliminarEstudiante(db, c[1]);
      return json(res, 200, { ok: true });
    }
  }
  if (m === 'GET' && (c = ruta.match(/^\/api\/alumnos\/(\d+)\/formatos\/(\w+)$/)) && FORMATOS[c[2]]) {
    if (!esOficina && Number(c[1]) !== sesion.id) return prohibido();
    const ctx = await armarContexto(db, c[1]);
    if (!ctx) return json(res, 404, { error: 'Alumno no encontrado.' });
    const formato = FORMATOS[c[2]];
    const falta = faltantes(formato, ctx);
    if (falta.length) return json(res, 422, { faltantes: falta });
    res.writeHead(200, {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${formato.archivo}_${ctx.alumno.numero_control}.docx"`,
    });
    return res.end(generarDocx(formato, ctx));
  }
  // Vista previa: genera el formato con lo que hay en pantalla, sin guardarlo y aunque falten datos.
  if (m === 'POST' && (c = ruta.match(/^\/api\/alumnos\/(\d+)\/formatos\/(\w+)\/vista-previa$/)) && FORMATOS[c[2]]) {
    if (!esOficina && Number(c[1]) !== sesion.id) return prohibido();
    const cuerpo = await leerCuerpo(req);
    const ctx = await armarContexto(db, c[1], esOficina ? null : cuerpo.captura);
    if (!ctx) return json(res, 404, { error: 'Alumno no encontrado.' });
    res.writeHead(200, {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'X-Faltantes': encodeURIComponent(JSON.stringify(faltantes(FORMATOS[c[2]], ctx))),
    });
    return res.end(generarDocx(FORMATOS[c[2]], ctx));
  }
  return json(res, 404, { error: 'No encontrado.' });
}

const db = await abrirBase();
await migrar(db);
createServer((req, res) => {
  atender(db, req, res).catch((e) => {
    if (e instanceof Aviso) return json(res, e.codigo, { error: e.message });
    const conocido = mensajeError(e);
    if (!conocido) console.error(e);
    json(res, conocido ? 400 : 500, { error: conocido ?? 'Error interno; revisa la consola del servidor.' });
  });
}).listen(PUERTO, '127.0.0.1', () => {
  console.log(`Base de datos: ${db.descripcion}`);
  console.log(`Abre http://localhost:${PUERTO}`);
});
