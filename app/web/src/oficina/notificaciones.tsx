import { useCallback, useEffect, useRef, useState } from 'react';
import { api, SinSesion } from '../api';
import { useAvisar } from '../aviso';
import type { Notificacion } from '../tipos';

const CADA = 30_000;

// Consulta cada cierto tiempo los reenvíos pendientes y avisa cuando llega uno nuevo.
export function useNotificaciones(activo: boolean, alLlegarNuevas: () => void) {
  const avisar = useAvisar();
  const [lista, setLista] = useState<Notificacion[]>([]);
  const conocidas = useRef<Set<number> | null>(null);
  const alLlegar = useRef(alLlegarNuevas);
  alLlegar.current = alLlegarNuevas;

  const refrescar = useCallback(async () => {
    try {
      const nuevas = await api<Notificacion[]>('/api/notificaciones');
      const previas = conocidas.current;
      const recientes = previas ? nuevas.filter((n) => !previas.has(n.id)) : [];
      if (!previas && nuevas.length) {
        avisar(nuevas.length === 1 ? `${nuevas[0].nombre_completo} reenvió su solicitud corregida.`
          : `Tienes ${nuevas.length} solicitudes reenviadas por revisar.`, 'info');
      } else if (recientes.length) {
        avisar(recientes.length === 1 ? `${recientes[0].nombre_completo} acaba de reenviar su solicitud corregida.`
          : `${recientes.length} alumnos acaban de reenviar su solicitud corregida.`, 'info');
        alLlegar.current();
      }
      conocidas.current = new Set(nuevas.map((n) => n.id));
      setLista(nuevas);
    } catch (e) {
      if (!(e instanceof SinSesion)) console.error(e);
    }
  }, [avisar]);

  useEffect(() => {
    if (!activo) {
      conocidas.current = null;
      setLista([]);
      return;
    }
    refrescar();
    const reloj = window.setInterval(refrescar, CADA);
    return () => window.clearInterval(reloj);
  }, [activo, refrescar]);

  const marcarVista = async (id: number | 'todas') => {
    try {
      await api(`/api/notificaciones/${id}/vista`, 'POST');
      await refrescar();
    } catch (e) {
      if (!(e instanceof SinSesion)) avisar((e as Error).message, 'error');
    }
  };

  return { lista, refrescar, marcarVista };
}

const fecha = (iso: string) => new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

interface Props {
  lista: Notificacion[];
  alAbrir: (alumnoId: number) => void;
  marcarVista: (id: number | 'todas') => void;
}

export function Campana({ lista, alAbrir, marcarVista }: Props) {
  const [abierta, setAbierta] = useState(false);
  return (
    <div className={`notification-container ${abierta ? 'abierto' : ''}`} onMouseLeave={() => setAbierta(false)}>
      <button className="icon-btn" aria-label={`Notificaciones: ${lista.length} pendientes`} aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>
        <i className={`fa-${lista.length ? 'solid' : 'regular'} fa-bell`} />
        {lista.length > 0 && <span className="badge">{lista.length}</span>}
      </button>
      <div className="notificaciones">
        <div className="notificaciones-encabezado">
          <strong>Solicitudes reenviadas</strong>
          {lista.length > 0 && <button type="button" onClick={() => marcarVista('todas')}>Marcar todas como vistas</button>}
        </div>
        {lista.length === 0 ? <p className="nota sin-margen notificaciones-vacio">No hay reenvíos pendientes.</p> : (
          <ul>
            {lista.map((n) => (
              <li key={n.id}>
                <button type="button" className="notificacion" onClick={() => { setAbierta(false); alAbrir(n.alumno_id); }}>
                  <i className="fa-solid fa-rotate" />
                  <span>
                    <strong>{n.nombre_completo}</strong> ({n.numero_control}) {n.cambios === null ? 'corrigió sus datos'
                      : n.cambios === 0 ? 'no cambió ningún dato' : `corrigió ${n.cambios} dato${n.cambios > 1 ? 's' : ''}`} y reenvió su solicitud.
                    <small>Rechazo anterior: {n.motivo_rechazo} · {fecha(n.enviado_en)}</small>
                  </span>
                </button>
                <button type="button" className="notificacion-vista" aria-label="Marcar como vista" title="Marcar como vista" onClick={() => marcarVista(n.id)}>
                  <i className="fa-solid fa-check" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
