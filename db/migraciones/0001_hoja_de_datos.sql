-- Formato de origen: 01_hoja_de_datos
-- Crea la estructura; no carga datos. Los catálogos y los alumnos quedan vacíos.

BEGIN;

CREATE TABLE carreras (
    id     integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre text    NOT NULL CHECK (btrim(nombre) <> ''),
    activo boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX carreras_nombre_uq ON carreras (lower(nombre));

-- El contacto y el NSS admiten NULL para permitir cargas parciales de alumnos.
-- El formato los exige al generar el documento (ver campos.json).
CREATE TABLE alumnos (
    id                   integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    numero_control       text    NOT NULL UNIQUE CHECK (numero_control ~ '^[A-Za-z0-9]+$'),
    nombres              text    NOT NULL CHECK (btrim(nombres) <> ''),
    apellido_paterno     text    NOT NULL CHECK (btrim(apellido_paterno) <> ''),
    apellido_materno     text,
    nombre_completo      text    GENERATED ALWAYS AS (
        nombres || ' ' || apellido_paterno || coalesce(' ' || apellido_materno, '')
    ) STORED,
    telefono             text    CHECK (telefono ~ '^[0-9]{10}$'),
    correo_institucional text    CHECK (correo_institucional ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
    correo_personal      text    CHECK (correo_personal ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
    numero_seguro_social text    UNIQUE CHECK (numero_seguro_social ~ '^[0-9]{11}$'),
    carrera_id           integer NOT NULL REFERENCES carreras (id)
);
CREATE UNIQUE INDEX alumnos_correo_institucional_uq ON alumnos (lower(correo_institucional));
CREATE INDEX alumnos_carrera_idx ON alumnos (carrera_id);
COMMENT ON COLUMN alumnos.numero_seguro_social IS 'Dato sensible: restringir su acceso y no enviarlo a la IA.';

CREATE TABLE dependencias (
    id                  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre              text    NOT NULL CHECK (btrim(nombre) <> ''),
    representante_legal text    NOT NULL CHECK (btrim(representante_legal) <> ''),
    activo              boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX dependencias_nombre_uq ON dependencias (lower(nombre));

CREATE TABLE responsables_programa (
    id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dependencia_id integer NOT NULL REFERENCES dependencias (id),
    nombre         text    NOT NULL CHECK (btrim(nombre) <> ''),
    telefono       text    NOT NULL CHECK (telefono ~ '^[0-9]{10}$'),
    correo         text    NOT NULL CHECK (correo ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
    UNIQUE (id, dependencia_id)
);
CREATE INDEX responsables_programa_dependencia_idx ON responsables_programa (dependencia_id);

-- La llave compuesta impide asignar un responsable de otra dependencia.
CREATE TABLE programas (
    id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dependencia_id integer NOT NULL REFERENCES dependencias (id),
    responsable_id integer NOT NULL,
    nombre         text    NOT NULL CHECK (btrim(nombre) <> ''),
    activo         boolean NOT NULL DEFAULT true,
    FOREIGN KEY (responsable_id, dependencia_id)
        REFERENCES responsables_programa (id, dependencia_id)
);
CREATE UNIQUE INDEX programas_dependencia_nombre_uq ON programas (dependencia_id, lower(nombre));
CREATE INDEX programas_responsable_idx ON programas (responsable_id);

CREATE TABLE servicios_sociales (
    id                           integer     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    alumno_id                    integer     NOT NULL UNIQUE REFERENCES alumnos (id),
    programa_id                  integer     NOT NULL REFERENCES programas (id),
    actividad_inclusion_igualdad boolean     NOT NULL,
    creado_en                    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX servicios_sociales_programa_idx ON servicios_sociales (programa_id);

COMMIT;
