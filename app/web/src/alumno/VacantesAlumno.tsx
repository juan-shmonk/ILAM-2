import { useCallback, useEffect, useState } from 'react';
import { api, SinSesion } from '../api';
import { useAvisar } from '../aviso';
import { TarjetaVacante } from '../oficina/Vacantes';
import type { Postulacion, Vacante } from '../tipos';

interface Props {
  postulacion: Postulacion | null;
  // Con la solicitud aceptada ya no se puede cambiar de vacante.
  bloqueada: boolean;
  alCambiar: () => Promise<void>;
}

export default function VacantesAlumno({ postulacion, bloqueada, alCambiar }: Props) {
  const avisar = useAvisar();
  const [lista, setLista] = useState<Vacante[] | null>(null);
  const [todas, setTodas] = useState(false);

  const fallo = useCallback((e: unknown) => { if (!(e instanceof SinSesion)) avisar((e as Error).message, 'error'); }, [avisar]);
  const cargar = useCallback(async () => {
    try { setLista(await api<Vacante[]>('/api/vacantes')); } catch (e) { fallo(e); }
  }, [fallo]);
  useEffect(() => { cargar(); }, [cargar]);

  async function postularme(x: Vacante) {
    const cambio = postulacion ? `\nDejarás tu lugar en "${postulacion.puesto}" de ${postulacion.dependencia}.` : '';
    if (!confirm(`¿Postularte a "${x.puesto}" en ${x.dependencia}?${cambio}`)) return;
    try {
      await api(`/api/vacantes/${x.id}/postular`, 'POST');
      await Promise.all([cargar(), alCambiar()]);
      avisar(`Listo: ocupas un lugar en ${x.dependencia}. Ya quedó como tu dependencia.`);
    } catch (e) { fallo(e); await cargar(); }
  }

  async function cancelar() {
    if (!confirm('¿Dejar tu lugar en esta vacante? Otro alumno podrá ocuparlo.')) return;
    try {
      await api('/api/mi-postulacion', 'DELETE');
      await Promise.all([cargar(), alCambiar()]);
      avisar('Dejaste la vacante. Elige otra para continuar.');
    } catch (e) { fallo(e); }
  }

  if (!lista) return <p className="nota">Cargando vacantes…</p>;
  const visibles = lista.filter((x) => todas || x.apta);
  return (
    <div className="vacantes-alumno">
      {postulacion && (
        <p className="aviso-reenvio sin-margen">
          <i className="fa-solid fa-circle-check" /> Estás en <strong>{postulacion.puesto}</strong> · {postulacion.dependencia}
          {bloqueada ? '. Tu solicitud ya fue aceptada.' : ''}
        </p>
      )}
      <label className="marca"><input type="checkbox" checked={todas} onChange={(e) => setTodas(e.target.checked)} /> Ver también las vacantes de otras carreras</label>
      {visibles.length === 0 ? <p className="nota sin-margen">No hay vacantes publicadas para tu carrera por ahora. Pregunta en vinculación.</p> : (
        <div className="vacantes">
          {visibles.map((x) => {
            const mia = postulacion?.vacante_id === x.id;
            const libres = x.cantidad - x.ocupadas;
            return (
              <article key={x.id} className={`vacante ${mia ? 'mia' : ''}`}>
                <TarjetaVacante x={x} />
                <div className="fila sin-margen">
                  {mia ? (
                    <>
                      <span className="etiqueta aceptada"><i className="fa-solid fa-check" /> Tu vacante</span>
                      {!bloqueada && <button className="accion sec" type="button" onClick={cancelar}>Dejar esta vacante</button>}
                    </>
                  ) : (
                    <button className="btn-primary" type="button" disabled={bloqueada || !x.apta || libres <= 0} onClick={() => postularme(x)}>
                      <i className="fa-solid fa-hand-pointer" /> {!x.apta ? 'Es para otra carrera' : libres <= 0 ? 'Sin lugares' : 'Postularme'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
