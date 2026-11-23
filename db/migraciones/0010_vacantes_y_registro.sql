BEGIN;

-- Lugares que ofrece cada dependencia: qué puesto, para qué carrera y cuántos alumnos.
CREATE TABLE vacantes (
    id             integer     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dependencia_id integer     NOT NULL REFERENCES dependencias (id),
    puesto         text        NOT NULL CHECK (btrim(puesto) <> ''),
    programa       text,
    descripcion    text,
    carrera_id     integer     REFERENCES carreras (id),
    cantidad       integer     NOT NULL CHECK (cantidad > 0),
    periodo_id     integer     REFERENCES periodos (id),
    activo         boolean     NOT NULL DEFAULT true,
    publicada_en   timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN vacantes.carrera_id IS 'Sin carrera: cualquier carrera puede postularse.';
CREATE INDEX vacantes_dependencia_idx ON vacantes (dependencia_id);

-- Al postularse el alumno ocupa un lugar; al cancelar lo libera y queda el historial.
CREATE TABLE postulaciones (
    id           integer     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vacante_id   integer     NOT NULL REFERENCES vacantes (id),
    alumno_id    integer     NOT NULL REFERENCES alumnos (id) ON DELETE CASCADE,
    postulado_en timestamptz NOT NULL DEFAULT now(),
    cancelada_en timestamptz,
    CHECK (cancelada_en IS NULL OR cancelada_en >= postulado_en)
);
CREATE UNIQUE INDEX postulaciones_activa_uq ON postulaciones (alumno_id) WHERE cancelada_en IS NULL;
CREATE INDEX postulaciones_vacante_idx ON postulaciones (vacante_id) WHERE cancelada_en IS NULL;

-- Contraseña elegida al registrarse; sin ella el alumno entra con L + matrícula.
ALTER TABLE alumnos ADD COLUMN contrasena_hash text;

COMMIT;
