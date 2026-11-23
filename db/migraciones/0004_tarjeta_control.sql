-- Formato de origen: ITC-VI-PO-002-04 Tarjeta de control de servicio social
-- Solo documentos_expediente recibe datos, porque el formato define sus opciones.

BEGIN;

-- La app valida estos requisitos contra servicios_sociales:
-- creditos_cubiertos >= creditos_minimos para iniciar el servicio, y
-- creditos_complementarios >= creditos_complementarios_requeridos para liberar la materia.
ALTER TABLE carreras
    ADD COLUMN creditos_minimos                    smallint NOT NULL DEFAULT 200 CHECK (creditos_minimos > 0),
    ADD COLUMN creditos_complementarios_requeridos smallint NOT NULL DEFAULT 5 CHECK (creditos_complementarios_requeridos > 0);

-- La tarjeta se imprime con un solo renglón, porque cada alumno tiene un solo servicio.
-- Las observaciones de la tarjeta son opcionales y las escribe el alumno.
ALTER TABLE servicios_sociales
    ADD COLUMN horas_acreditadas        smallint CHECK (horas_acreditadas >= 0),
    ADD COLUMN creditos_complementarios smallint CHECK (creditos_complementarios >= 0),
    ADD COLUMN observaciones_tarjeta    text;

-- Solo los documentos que el alumno puede tener al llenar la tarjeta. Los otros cuatro
-- del formato (reportes, carta de terminación, constancia) ocurren después y quedan sin marcar.
CREATE TABLE documentos_expediente (
    id     integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre text    NOT NULL CHECK (btrim(nombre) <> ''),
    activo boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX documentos_expediente_nombre_uq ON documentos_expediente (lower(nombre));

INSERT INTO documentos_expediente (nombre) VALUES
    ('Solicitud'),
    ('Curso de inducción'),
    ('Carta de aprobación'),
    ('Plan de trabajo');

-- Una fila significa que el alumno marcó el documento como entregado.
CREATE TABLE alumno_expediente (
    alumno_id               integer NOT NULL REFERENCES alumnos (id),
    documento_expediente_id integer NOT NULL REFERENCES documentos_expediente (id),
    PRIMARY KEY (alumno_id, documento_expediente_id)
);
CREATE INDEX alumno_expediente_documento_idx ON alumno_expediente (documento_expediente_id);

COMMIT;
