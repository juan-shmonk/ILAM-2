-- Datos ficticios para probar la app. No son migraciones: la app no los aplica sola.
-- Se cargan a mano después de abrir la app una vez, y solo sobre una base vacía.
-- Cada alumno entra con su matrícula y la contraseña L + matrícula (ej. 22530305 / L22530305):
-- si ya existen, los índices únicos detienen la carga y la transacción no deja nada.

BEGIN;

INSERT INTO carreras (nombre, creditos_minimos, creditos_complementarios_requeridos) VALUES
    ('Ingeniería en Sistemas Computacionales', 200, 5),
    ('Licenciatura en Administración', 180, 5);

INSERT INTO periodos (nombre) VALUES
    ('Enero-Junio 2027'),
    ('Agosto-Diciembre 2027');

INSERT INTO dependencias (nombre, representante_legal, representante_legal_puesto, domicilio) VALUES
    ('Fundación Ficticia Costa Azul A.C.', 'Mariana Ejemplo Prueba', 'Directora general', 'Av. Ficticia 100, Centro, Cancún, Quintana Roo'),
    ('Instituto Demo de Cultura', 'Rodrigo Muestra Ejemplo', 'Coordinador general', 'Calle Demo 25, Región 90, Cancún, Quintana Roo');

INSERT INTO titulares_oficina_servicio_social (nombre) VALUES ('Patricia Demo Ficticia');

INSERT INTO alumnos (numero_control, nombres, apellido_paterno, apellido_materno, carrera_id, sexo, fecha_nacimiento,
    telefono, correo_institucional, correo_personal, numero_seguro_social, calle_numero, colonia, ciudad, estado)
SELECT v.numero_control, v.nombres, v.apellido_paterno, v.apellido_materno, c.id, v.sexo, v.fecha_nacimiento::date,
    v.telefono, v.correo_institucional, v.correo_personal, v.numero_seguro_social, v.calle_numero, v.colonia, v.ciudad, v.estado
FROM (VALUES
    -- Completo: genera los seis formatos.
    ('22530305', 'Ana Sofía', 'Ejemplo', 'Núñez', 'Ingeniería en Sistemas Computacionales', 'femenino', '2003-05-14',
     '9981110001', 'ana.ejemplo@example.edu', 'ana.ejemplo@example.com', '00000000001', 'Calle Prueba 12', 'Región 100', 'Cancún', 'Quintana Roo'),
    -- Con créditos insuficientes: la app debe rechazar los formatos que los validan.
    ('21530117', 'Luis Ángel', 'Muestra', 'Peña', 'Licenciatura en Administración', 'masculino', '2002-11-30',
     '9981110002', 'luis.muestra@example.edu', 'luis.muestra@example.com', '00000000002', 'Av. Demo 45', 'Supermanzana 20', 'Cancún', 'Quintana Roo'),
    -- Recién registrada por la oficina: entra al asistente de primera captura.
    ('23530042', 'Karla', 'Demo', NULL, 'Ingeniería en Sistemas Computacionales', 'femenino', '2004-02-20',
     '9981110003', 'karla.demo@example.edu', 'karla.demo@example.com', '00000000003', 'Calle Muestra 8', 'Región 94', 'Cancún', 'Quintana Roo')
) AS v (numero_control, nombres, apellido_paterno, apellido_materno, carrera, sexo, fecha_nacimiento,
    telefono, correo_institucional, correo_personal, numero_seguro_social, calle_numero, colonia, ciudad, estado)
JOIN carreras c ON c.nombre = v.carrera;

INSERT INTO servicios_sociales (alumno_id, dependencia_id, programa_nombre, programa_objetivo, responsable_nombre, responsable_puesto, responsable_telefono, responsable_correo, periodo_id, modalidad_id, titular_oficina_id, semestre,
    fecha_inicio, fecha_terminacion, creditos_cubiertos, creditos_complementarios, actividad_inclusion_igualdad,
    dentro_instalaciones, lugar_realizacion, fecha_carta_asignacion, fecha_carta_compromiso, plan_trabajo, horas_acreditadas)
SELECT a.id, d.id, v.programa, v.objetivo, v.responsable, v.puesto, v.telefono, v.correo, pe.id, m.id, (SELECT id FROM titulares_oficina_servicio_social WHERE activo), v.semestre,
    v.fecha_inicio::date, v.fecha_terminacion::date, v.creditos, v.complementarios, v.inclusion,
    v.dentro, v.lugar, v.fecha_carta::date, v.fecha_compromiso::date, v.plan, v.horas
FROM (VALUES
    ('22530305', 'Fundación Ficticia Costa Azul A.C.', 'Sistemas para organizaciones civiles', 'Apoyar a la fundación con el mantenimiento de sus sistemas.',
     'Laura Prueba Demo', 'Jefa de proyectos', '9980000001', 'laura.prueba@example.com', 'Enero-Junio 2027', 'Presencial', 7,
     '2027-01-18', '2027-06-18', 215, 5, true, false, 'Oficinas de la fundación', '2027-01-11', '2027-01-12',
     'Actualizar el inventario de equipos, dar soporte a usuarios y documentar los sistemas de la fundación.', 0),
    ('21530117', 'Instituto Demo de Cultura', 'Talleres culturales comunitarios', 'Organizar talleres culturales para la comunidad.',
     'Andrés Ejemplo Demo', 'Encargado de talleres', '9980000002', 'andres.ejemplo@example.com', 'Agosto-Diciembre 2027', 'Híbrida', 6,
     '2027-08-16', '2028-01-14', 120, 2, false, true, NULL, '2027-08-09', '2027-08-10',
     'Apoyar la logística y difusión de los talleres culturales.', 0)
) AS v (numero_control, dependencia, programa, objetivo, responsable, puesto, telefono, correo, periodo, modalidad, semestre, fecha_inicio, fecha_terminacion, creditos, complementarios,
    inclusion, dentro, lugar, fecha_carta, fecha_compromiso, plan, horas)
JOIN alumnos a ON a.numero_control = v.numero_control
JOIN dependencias d ON d.nombre = v.dependencia
JOIN periodos pe ON pe.nombre = v.periodo
JOIN modalidades m ON m.nombre = v.modalidad;

INSERT INTO servicios_sociales (alumno_id, semestre, creditos_cubiertos, creditos_complementarios, titular_oficina_id)
SELECT id, 8, 210, 5, (SELECT id FROM titulares_oficina_servicio_social WHERE activo)
FROM alumnos WHERE numero_control = '23530042';

INSERT INTO servicio_actividades (servicio_id, orden, descripcion)
SELECT s.id, v.orden, v.descripcion
FROM (VALUES
    ('22530305', 1, 'Soporte técnico a usuarios'),
    ('22530305', 2, 'Inventario de equipo de cómputo'),
    ('22530305', 3, 'Documentación de sistemas'),
    ('21530117', 1, 'Logística de talleres'),
    ('21530117', 2, 'Difusión en redes sociales')
) AS v (numero_control, orden, descripcion)
JOIN alumnos a ON a.numero_control = v.numero_control
JOIN servicios_sociales s ON s.alumno_id = a.id;

INSERT INTO servicio_tipos_programa (servicio_id, tipo_programa_id)
SELECT s.id, t.id
FROM (VALUES
    ('22530305', 'Desarrollo de comunidad'),
    ('21530117', 'Actividades culturales')
) AS v (numero_control, tipo)
JOIN alumnos a ON a.numero_control = v.numero_control
JOIN servicios_sociales s ON s.alumno_id = a.id
JOIN tipos_programa t ON t.nombre = v.tipo;

INSERT INTO servicio_tipos_actividad (servicio_id, tipo_actividad_id, detalle)
SELECT s.id, t.id, v.detalle
FROM (VALUES
    ('22530305', 'Técnicas', NULL),
    ('22530305', 'Otras', 'Capacitación a usuarios'),
    ('21530117', 'Administrativas', NULL)
) AS v (numero_control, tipo, detalle)
JOIN alumnos a ON a.numero_control = v.numero_control
JOIN servicios_sociales s ON s.alumno_id = a.id
JOIN tipos_actividad t ON t.nombre = v.tipo;

INSERT INTO alumno_expediente (alumno_id, documento_expediente_id)
SELECT a.id, d.id
FROM alumnos a
CROSS JOIN documentos_expediente d
WHERE a.numero_control = '22530305' AND d.nombre IN ('Solicitud', 'Curso de inducción');

COMMIT;
