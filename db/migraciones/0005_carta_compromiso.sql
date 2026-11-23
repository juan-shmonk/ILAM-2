-- Formato de origen: ITC-VI-PO-002-05 Carta compromiso de servicio social
-- No carga datos. La firma del estudiante se hace fuera del sistema.

BEGIN;

-- La tabla está vacía en este punto, por lo que admite NOT NULL sin valor por defecto.
ALTER TABLE dependencias
    ADD COLUMN domicilio text NOT NULL CHECK (btrim(domicilio) <> '');

ALTER TABLE servicios_sociales
    ADD COLUMN ciudad_carta_compromiso text DEFAULT 'Cancún',
    ADD COLUMN fecha_carta_compromiso  date;

COMMIT;
