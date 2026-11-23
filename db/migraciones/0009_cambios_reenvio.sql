BEGIN;

-- Foto de lo que el alumno había capturado cuando vinculación rechazó su solicitud.
ALTER TABLE revisiones_solicitud ADD COLUMN datos_revisados jsonb;

-- Con las dos fotos se muestra qué corrigió el alumno en cada reenvío.
ALTER TABLE reenvios_solicitud
    ADD COLUMN datos_antes   jsonb,
    ADD COLUMN datos_despues jsonb;

COMMIT;
