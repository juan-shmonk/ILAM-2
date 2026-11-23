-- Formato de origen: ITC-VI-PO-002-02 Solicitud de servicio social
-- Solo tipos_programa y modalidades reciben datos, porque sus opciones son fijas.

BEGIN;

ALTER TABLE alumnos
    -- "M" significa cosas distintas según el formato: masculino en la carta, mujer en la tarjeta.
    ADD COLUMN sexo      text CHECK (sexo IN ('femenino', 'masculino')),
    ADD COLUMN foto_ruta text;

-- El titular de la dependencia es su representante legal: solo falta el puesto.
-- La tabla está vacía en este punto, por lo que admite NOT NULL sin valor por defecto.
ALTER TABLE dependencias
    ADD COLUMN representante_legal_puesto text NOT NULL CHECK (btrim(representante_legal_puesto) <> '');

CREATE TABLE periodos (
    id     integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre text    NOT NULL CHECK (btrim(nombre) <> ''),
    activo boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX periodos_nombre_uq ON periodos (lower(nombre));

CREATE TABLE modalidades (
    id     integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre text    NOT NULL CHECK (btrim(nombre) <> ''),
    activo boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX modalidades_nombre_uq ON modalidades (lower(nombre));

INSERT INTO modalidades (nombre) VALUES
    ('Presencial'),
    ('Virtual'),
    ('Híbrida');

CREATE TABLE tipos_programa (
    id     integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre text    NOT NULL CHECK (btrim(nombre) <> ''),
    activo boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX tipos_programa_nombre_uq ON tipos_programa (lower(nombre));

INSERT INTO tipos_programa (nombre) VALUES
    ('Educación para adultos'),
    ('Desarrollo de comunidad'),
    ('Actividades deportivas'),
    ('Actividades cívicas'),
    ('Actividades culturales'),
    ('Medio ambiente'),
    ('Desarrollo sustentable'),
    ('Apoyo a la salud'),
    ('Otros');

-- Los formatos pueden llenarse en momentos distintos: cada uno exige sus datos al generarse.
ALTER TABLE servicios_sociales
    ALTER COLUMN actividad_inclusion_igualdad DROP NOT NULL,
    ADD COLUMN periodo_id        integer REFERENCES periodos (id),
    ADD COLUMN modalidad_id      integer REFERENCES modalidades (id),
    ADD COLUMN semestre          smallint CHECK (semestre BETWEEN 1 AND 15),
    ADD COLUMN fecha_inicio      date,
    ADD COLUMN fecha_terminacion date,
    ADD CONSTRAINT servicios_sociales_fechas_ck CHECK (fecha_terminacion > fecha_inicio);
CREATE INDEX servicios_sociales_periodo_idx ON servicios_sociales (periodo_id);
CREATE INDEX servicios_sociales_modalidad_idx ON servicios_sociales (modalidad_id);

CREATE TABLE servicio_tipos_programa (
    servicio_id      integer NOT NULL REFERENCES servicios_sociales (id) ON DELETE CASCADE,
    tipo_programa_id integer NOT NULL REFERENCES tipos_programa (id),
    PRIMARY KEY (servicio_id, tipo_programa_id)
);
CREATE INDEX servicio_tipos_programa_tipo_idx ON servicio_tipos_programa (tipo_programa_id);

-- Uso exclusivo de la oficina de servicio social. Sin fila, la solicitud está pendiente.
CREATE TABLE revisiones_solicitud (
    servicio_id   integer     PRIMARY KEY REFERENCES servicios_sociales (id),
    aceptado      boolean     NOT NULL,
    motivo        text,
    observaciones text,
    revisado_en   timestamptz NOT NULL DEFAULT now(),
    CHECK (aceptado OR coalesce(btrim(motivo), '') <> '')
);

COMMIT;
