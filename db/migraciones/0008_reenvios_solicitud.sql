-- Cuando vinculación rechaza una solicitud, el alumno corrige sus datos y la reenvía.
-- El reenvío borra la revisión (la solicitud vuelve a "en espera") y aquí queda el rechazo anterior.
-- Mientras visto_en sea nulo, vinculación lo tiene como notificación pendiente.

BEGIN;

CREATE TABLE reenvios_solicitud (
    id                    integer     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    servicio_id           integer     NOT NULL REFERENCES servicios_sociales (id) ON DELETE CASCADE,
    enviado_en            timestamptz NOT NULL DEFAULT now(),
    motivo_rechazo        text        NOT NULL,
    observaciones_rechazo text,
    rechazado_en          timestamptz NOT NULL,
    visto_en              timestamptz,
    CHECK (visto_en IS NULL OR visto_en >= enviado_en)
);
CREATE INDEX reenvios_solicitud_servicio_idx ON reenvios_solicitud (servicio_id);
CREATE INDEX reenvios_solicitud_pendientes_idx ON reenvios_solicitud (enviado_en) WHERE visto_en IS NULL;

COMMIT;
