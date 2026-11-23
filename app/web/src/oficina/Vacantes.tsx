import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, aTexto, SinSesion } from '../api';
import { useAvisar } from '../aviso';
import { Campo, Lista, Panel } from '../controles';
import type { Inicio, Vacante } from '../tipos';

const CAMPOS = ['dependencia_id', 'puesto', 'programa', 'descripcion', 'carrera_id', 'cantidad', 'periodo_id'];
const vacio = () => ({ ...aTexto(null, CAMPOS), cantidad: '1' });

// Vinculación publica los lugares de cada dependencia y ve quién ocupa cada uno.
export default function Vacantes({ I, alAbrirAlumno }: { I: Inicio; alAbrirAlumno: (id: number) => void }) {
  const avisar = useAvisar();
  const [lista, setLista] = useState<Vacante[] | null>(null);
  const [v, setV] = useState<Record<string, string>>(vacio);
  const [activo, setActivo] = useState(true);
  const [editando, setEditando] = useState<number | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const c = I.catalogos;

  const fallo = useCallback((e: unknown) => { if (!(e instanceof SinSesion)) avisar((e as Error).message, 'error'); }, [avisar]);
  const cargar = useCallback(async () => {
    try { setLista(await api<Vacante[]>('/api/vacantes')); } catch (e) { fallo(e); }
  }, [fallo]);
  useEffect(() => { cargar(); }, [cargar]);

  const campo = (k: string) => ({ valor: v[k], alCambiar: (x: string) => setV({ ...v, [k]: x }) });
  const limpiar = () => { setEditando(null); setV(vacio()); setActivo(true); };

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    try {
      await api(editando ? `/api/vacantes/${editando}` : '/api/vacantes', editando ? 'PUT' : 'POST', { ...v, activo });
      avisar(editando ? 'Vacante actualizada.' : 'Vacante publicada.');
      limpiar();
      await cargar();
    } catch (e) { fallo(e); }
  }

  function editar(x: Vacante) {
    setEditando(x.id);
    setV(aTexto(x as never, CAMPOS));
    setActivo(x.activo);
    formRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  async function eliminar(x: Vacante) {
    if (x.postulantes?.length) return avisar('Esta vacante tiene alumnos; desactívala en lugar de eliminarla.', 'error');
    if (!confirm(`¿Eliminar la vacante "${x.puesto}" de ${x.dependencia}?`)) return;
    try {
      await api(`/api/vacantes/${x.id}`, 'DELETE');
      if (editando === x.id) limpiar();
      await cargar();
      avisar('Vacante eliminada.');
    } catch (e) { fallo(e); }
  }

  async function retirar(postulacionId: number, nombre: string) {
    if (!confirm(`¿Retirar a ${nombre} de esta vacante? Su lugar quedará libre y tendrá que elegir otra.`)) return;
    try {
      await api(`/api/postulaciones/${postulacionId}`, 'DELETE');
      await cargar();
      avisar('Alumno retirado de la vacante.');
    } catch (e) { fallo(e); }
  }

  const dependencia = c.dependencias.find((x) => x.id === Number(v.dependencia_id));
  return (
    <>
      <Panel titulo={editando ? 'Editar vacante' : 'Publicar vacante'} icono={editando ? 'fa-pen-to-square' : 'fa-bullhorn'}>
        <p className="nota">Ejemplo: el municipio pide 2 alumnos de Ingeniería Electromecánica para el programa de alumbrado público. Los alumnos de esa carrera la verán y podrán postularse hasta llenar los lugares.</p>
        {c.dependencias.length === 0 ? <p className="nota">Primero registra al menos una dependencia en Catálogos.</p> : (
          <form ref={formRef} className="rejilla" onSubmit={guardar}>
            <Lista etiqueta="Dependencia" items={c.dependencias} req {...campo('dependencia_id')} />
            <Campo etiqueta="Puesto o posición" req max={80} pista="Ej. Auxiliar técnico de alumbrado" {...campo('puesto')} />
            <Campo etiqueta="Lugares (alumnos que necesita)" tipo="number" req {...campo('cantidad')} />
            <Lista etiqueta="Carrera (vacío: cualquier carrera)" items={c.carreras} {...campo('carrera_id')} />
            <Lista etiqueta="Periodo (opcional)" items={c.periodos} {...campo('periodo_id')} />
            <Campo etiqueta="Nombre del programa (opcional)" max={80} {...campo('programa')} />
            <Campo etiqueta="Descripción de las actividades (opcional)" tipo="area" ancho max={400} {...campo('descripcion')} />
            {dependencia && (
              <p className="nota ancho sin-margen">
                <i className="fa-solid fa-building" /> {`Titular: ${dependencia.representante_legal} (${dependencia.representante_legal_puesto}) · Ubicación: ${dependencia.domicilio}`}
              </p>
            )}
            <label className="marca ancho"><input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} /> Visible para los alumnos</label>
            <div className="fila ancho">
              <button className="btn-primary" type="submit">{editando ? 'Guardar cambios' : 'Publicar vacante'}</button>
              {editando && <button className="accion sec" type="button" onClick={limpiar}>Cancelar</button>}
            </div>
          </form>
        )}
      </Panel>
      <Panel titulo={`Vacantes publicadas (${lista?.length ?? 0})`} icono="fa-briefcase">
        {!lista ? <p className="nota">Cargando…</p> : lista.length === 0 ? <p className="nota sin-margen">Aún no hay vacantes.</p> : (
          <div className="vacantes">
            {lista.map((x) => (
              <article key={x.id} className={`vacante ${x.activo ? '' : 'inactiva'}`}>
                <TarjetaVacante x={x} />
                <div className="vacante-postulantes">
                  <strong>Alumnos en esta vacante</strong>
                  {x.postulantes!.length === 0 ? <p className="nota sin-margen">Nadie se ha postulado.</p> : (
                    <ul>
                      {x.postulantes!.map((p) => (
                        <li key={p.id}>
                          <button type="button" className="enlace sin-margen" onClick={() => alAbrirAlumno(p.alumno_id)}>{p.nombre_completo}</button>
                          <small>{p.numero_control} · {new Date(p.postulado_en).toLocaleDateString('es-MX')}</small>
                          <button type="button" className="accion peligro mini" onClick={() => retirar(p.id, p.nombre_completo)}>Retirar</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="fila sin-margen">
                  <button className="accion sec" type="button" onClick={() => editar(x)}>Editar</button>
                  <button className="accion peligro" type="button" onClick={() => eliminar(x)}>Eliminar</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </Panel>
    </>
  );
}

// Datos de una vacante que ven tanto vinculación como el alumno.
export function TarjetaVacante({ x }: { x: Vacante }) {
  const libres = Math.max(x.cantidad - x.ocupadas, 0);
  return (
    <>
      <div className="vacante-encabezado">
        <div>
          <span className="vacante-dependencia"><i className="fa-solid fa-building" /> {x.dependencia}</span>
          <h3>{x.puesto}</h3>
          {x.programa && <span className="nota">Programa: {x.programa}</span>}
        </div>
        <span className={`etiqueta ${libres ? 'aceptada' : 'rechazada'}`}>{libres ? `${libres} de ${x.cantidad} lugar${x.cantidad === 1 ? '' : 'es'} libre${libres === 1 ? '' : 's'}` : 'Sin lugares'}</span>
      </div>
      <div className="vacante-cupo" role="img" aria-label={`${x.ocupadas} de ${x.cantidad} lugares ocupados`}>
        <i style={{ width: `${Math.min(x.ocupadas / x.cantidad, 1) * 100}%` }} />
      </div>
      {x.descripcion && <p className="vacante-descripcion">{x.descripcion}</p>}
      <ul className="vacante-datos">
        <li><i className="fa-solid fa-graduation-cap" /> {x.carrera ?? 'Cualquier carrera'}</li>
        {x.periodo && <li><i className="fa-solid fa-calendar" /> {x.periodo}</li>}
        <li><i className="fa-solid fa-user-tie" /> {x.titular}{x.titular_puesto ? `, ${x.titular_puesto}` : ''}</li>
        {x.domicilio && <li><i className="fa-solid fa-location-dot" /> {x.domicilio}</li>}
        {!x.activo && <li><i className="fa-solid fa-eye-slash" /> No visible para los alumnos</li>}
      </ul>
    </>
  );
}
