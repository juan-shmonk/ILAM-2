-- Formato de origen: ITC-VI-PO-002-07 Plan de trabajo del prestante
-- No carga datos. Las firmas, el sello y el visto bueno se hacen fuera del sistema.

BEGIN;

-- El supervisor del plan es el responsable del programa: solo falta su puesto.
-- La tabla está vacía en este punto, por lo que admite NOT NULL sin valor por defecto.
ALTER TABLE responsables_programa
    ADD COLUMN puesto text NOT NULL CHECK (btrim(puesto) <> '');

-- El periodo reportado usa fecha_inicio y fecha_terminacion del servicio.
ALTER TABLE servicios_sociales
    ADD COLUMN plan_trabajo text;

COMMIT;
