-- Formato de origen: ITC-VI-PO-002-03 Carta de asignación
-- Solo tipos_actividad recibe datos, porque el formato define sus opciones.

BEGIN;

-- La edad no se guarda: se calcula con fecha_nacimiento al generar el documento.
-- domicilio une las partes para los formatos que lo piden en un solo campo.
ALTER TABLE alumnos
    ADD COLUMN fecha_nacimiento date,
    ADD COLUMN calle_numero     text,
    ADD COLUMN colonia          text,
    ADD COLUMN ciudad           text,
    ADD COLUMN estado           text,
    ADD COLUMN domicilio        text GENERATED ALWAYS AS (
        calle_numero || ', ' || colonia || ', ' || ciudad || ', ' || estado
    ) STORED;

ALTER TABLE programas
    ADD COLUMN objetivo text;

-- Catálogo administrado por la escuela. Al cambiar de titular se desactiva el anterior
-- y se agrega el nuevo; los documentos ya emitidos conservan a quien estaba vigente.
CREATE TABLE titulares_oficina_servicio_social (
    id     integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre text    NOT NULL CHECK (btrim(nombre) <> ''),
    activo boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX titulares_oficina_un_activo_uq
    ON titulares_oficina_servicio_social ((true)) WHERE activo;

ALTER TABLE servicios_sociales
    ADD COLUMN creditos_cubiertos     smallint CHECK (creditos_cubiertos >= 0),
    ADD COLUMN dentro_instalaciones   boolean,
    ADD COLUMN lugar_realizacion      text,
    ADD COLUMN titular_oficina_id     integer REFERENCES titulares_oficina_servicio_social (id),
    ADD COLUMN fecha_carta_asignacion date,
    ADD CONSTRAINT servicios_sociales_lugar_ck
        CHECK (dentro_instalaciones IS NOT FALSE OR coalesce(btrim(lugar_realizacion), '') <> '');
CREATE INDEX servicios_sociales_titular_oficina_idx ON servicios_sociales (titular_oficina_id);

-- Actividades numeradas de la carta; la solicitud las muestra como una sola lista.
CREATE TABLE servicio_actividades (
    servicio_id integer  NOT NULL REFERENCES servicios_sociales (id) ON DELETE CASCADE,
    orden       smallint NOT NULL CHECK (orden BETWEEN 1 AND 6),
    descripcion text     NOT NULL CHECK (btrim(descripcion) <> ''),
    PRIMARY KEY (servicio_id, orden)
);

CREATE TABLE tipos_actividad (
    id     integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre text    NOT NULL CHECK (btrim(nombre) <> ''),
    activo boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX tipos_actividad_nombre_uq ON tipos_actividad (lower(nombre));

INSERT INTO tipos_actividad (nombre) VALUES
    ('Administrativas'),
    ('Técnicas'),
    ('Asesoría'),
    ('Investigación'),
    ('Docentes'),
    ('Otras');

-- detalle guarda el texto escrito junto a la opción "Otras".
CREATE TABLE servicio_tipos_actividad (
    servicio_id       integer NOT NULL REFERENCES servicios_sociales (id) ON DELETE CASCADE,
    tipo_actividad_id integer NOT NULL REFERENCES tipos_actividad (id),
    detalle           text,
    PRIMARY KEY (servicio_id, tipo_actividad_id)
);
CREATE INDEX servicio_tipos_actividad_tipo_idx ON servicio_tipos_actividad (tipo_actividad_id);

COMMIT;
