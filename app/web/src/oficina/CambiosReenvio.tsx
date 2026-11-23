import type { Reenvio } from '../tipos';

const valor = (v: string | null, clase: string) => (v === null ? <span className={`${clase} vacio`}>(vacío)</span> : <span className={clase}>{v}</span>);

// Muestra a vinculación qué datos cambió el alumno entre el rechazo y el reenvío.
export default function CambiosReenvio({ r }: { r: Reenvio }) {
  return (
    <div className="aviso-reenvio ancho">
      <p className="sin-margen">
        <i className="fa-solid fa-rotate" /> El alumno reenvió su solicitud ({new Date(r.enviado_en).toLocaleString('es-MX')}).
        Rechazo anterior: {r.motivo_rechazo}{r.observaciones_rechazo ? ` (${r.observaciones_rechazo})` : ''}.
      </p>
      {r.cambios === null ? (
        <p className="sin-margen">No hay registro de lo que corrigió: la solicitud se rechazó antes de que se guardaran los cambios.</p>
      ) : r.cambios.length === 0 ? (
        <p className="sin-margen"><strong>No cambió ningún dato</strong> respecto a lo que se rechazó.</p>
      ) : (
        <div className="cambios-reenvio tablaEnvuelta">
          <strong>Lo que corrigió ({r.cambios.length}):</strong>
          <table>
            <thead><tr><th>Dato</th><th>Cuando se rechazó</th><th>Ahora</th></tr></thead>
            <tbody>
              {r.cambios.map((c) => (
                <tr key={c.campo}>
                  <td>{c.campo}</td>
                  <td>{valor(c.antes, 'antes')}</td>
                  <td>{valor(c.despues, 'despues')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
