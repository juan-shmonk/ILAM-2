-- Cambio de funcionamiento: la oficina registra a los estudiantes y cada alumno entra con su matrícula.
-- El programa y su responsable los captura cada alumno, porque el responsable puede cambiar en cualquier
-- momento y ese cambio no debe afectar a otros alumnos. La oficina solo administra las dependencias.

BEGIN;

-- Matrícula: dos dígitos del año de ingreso, 53 fijo y cuatro dígitos variables (ej. 22530305).
-- NOT VALID la exige en altas y cambios sin rechazar filas anteriores a esta migración.
ALTER TABLE alumnos
    ADD CONSTRAINT alumnos_matricula_ck CHECK (numero_control ~ '^[0-9]{2}53[0-9]{4}$') NOT VALID;

ALTER TABLE servicios_sociales
    ADD COLUMN dependencia_id       integer REFERENCES dependencias (id),
    ADD COLUMN programa_nombre      text,
    ADD COLUMN programa_objetivo    text,
    ADD COLUMN responsable_nombre   text,
    ADD COLUMN responsable_puesto   text,
    ADD COLUMN responsable_telefono text CHECK (responsable_telefono ~ '^[0-9]{10}$'),
    ADD COLUMN responsable_correo   text CHECK (responsable_correo ~ '^[^@[:space:]]+@[^@[:space:]]+$');
CREATE INDEX servicios_sociales_dependencia_idx ON servicios_sociales (dependencia_id);

UPDATE servicios_sociales s
SET dependencia_id       = p.dependencia_id,
    programa_nombre      = p.nombre,
    programa_objetivo    = p.objetivo,
    responsable_nombre   = r.nombre,
    responsable_puesto   = r.puesto,
    responsable_telefono = r.telefono,
    responsable_correo   = r.correo
FROM programas p
JOIN responsables_programa r ON r.id = p.responsable_id
WHERE p.id = s.programa_id;

ALTER TABLE servicios_sociales DROP COLUMN programa_id;
DROP TABLE programas;
DROP TABLE responsables_programa;

COMMIT;
