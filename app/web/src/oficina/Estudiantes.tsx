import { useEffect, useRef, useState, type FormEvent } from 'react';
import { aBooleanos, api, aTexto, SinSesion } from '../api';
import { useAvisar } from '../aviso';
import { Campo, Lista, Opciones, Panel, SiNo } from '../controles';
import type { DatosAlumno, DatoSolicitud, Inicio, Reenvio } from '../tipos';
import CambiosReenvio from './CambiosReenvio';
import VistaPrevia from '../VistaPrevia';

const CAMPOS_ALUMNO = ['numero_control', 'nombres', 'apellido_paterno', 'apellido_materno', 'carrera_id', 'sexo', 'fecha_nacimiento',
  'telefono', 'correo_institucional', 'correo_personal', 'numero_seguro_social', 'calle_numero', 'colonia', 'ciudad', 'estado'];
const CAMPOS_SERVICIO = ['semestre', 'creditos_cubiertos', 'creditos_complementarios', 'horas_acreditadas'];
const CAMPOS_REVISION = ['aceptado', 'motivo', 'observaciones'];

const vacio = () => ({ a: aTexto(null, CAMPOS_ALUMNO), s: aTexto(null, CAMPOS_SERVICIO), r: aTexto(null, CAMPOS_REVISION) });

interface Props {
  I: Inicio;
  recargar: () => Promise<void>;
  abrirAlumno: number | null;
  alAbrirAlumno: () => void;
}

export default function Estudiantes({ I, recargar, abrirAlumno, alAbrirAlumno }: Props) {
  const avisar = useAvisar();
  const [editando, setEditando] = useState<number | null>(null);
  const [v, setV] = useState(vacio);
  const [reenvio, setReenvio] = useState<Reenvio | null>(null);
  const [solicitud, setSolicitud] = useState<DatoSolicitud[] | null>(null);
  const [previa, setPrevia] = useState<string | null>(null);
  const [contrasenaPropia, setContrasenaPropia] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const c = I.catalogos;
  const alumnos = I.alumnos ?? [];

  const campo = (grupo: 'a' | 's' | 'r', nombre: string) => ({
    valor: v[grupo][nombre],
    alCambiar: (x: string) => setV({ ...v, [grupo]: { ...v[grupo], [nombre]: x } }),
  });
  const fallo = (e: unknown) => { if (!(e instanceof SinSesion)) avisar((e as Error).message, 'error'); };
  const limpiar = () => { setEditando(null); setV(vacio()); setReenvio(null); setSolicitud(null); setPrevia(null); };

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    const revision: Record<string, unknown> = aBooleanos(v.r);
    if (revision.aceptado === '') revision.aceptado = null;
    try {
      await api('/api/alumnos', 'POST', { alumno: { ...aBooleanos(v.a), id: editando }, servicio: aBooleanos(v.s), revision });
      limpiar();
      await recargar();
      avisar('Estudiante guardado.');
    } catch (e) { fallo(e); }
  }

  async function editar(id: number) {
    try {
      const d = await api<DatosAlumno>(`/api/alumnos/${id}`);
      setEditando(id);
      setV({ a: aTexto(d.alumno, CAMPOS_ALUMNO), s: aTexto(d.servicio, CAMPOS_SERVICIO), r: aTexto(d.revision as never, CAMPOS_REVISION) });
      setReenvio(!d.revision && d.reenvios.length ? d.reenvios[0] : null);
      setSolicitud(d.solicitud ?? null);
      setContrasenaPropia(Boolean(d.alumno.contrasena_propia));
      formRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch (e) { fallo(e); }
  }

  // La campana pide abrir a un alumno que reenvió su solicitud.
  useEffect(() => {
    if (abrirAlumno === null) return;
    alAbrirAlumno();
    editar(abrirAlumno);
  }, [abrirAlumno]); // eslint-disable-line react-hooks/exhaustive-deps

  async function restablecer() {
    if (!confirm('¿Restablecer su contraseña? Podrá entrar de nuevo con L + matrícula.')) return;
    try {
      await api(`/api/alumnos/${editando}/restablecer-contrasena`, 'POST');
      setContrasenaPropia(false);
      avisar('Contraseña restablecida a L + matrícula.');
    } catch (e) { fallo(e); }
  }

  async function eliminar(id: number, nombre: string) {
    if (!confirm(`¿Eliminar a ${nombre} y toda la información de su servicio social?`)) return;
    try {
      await api(`/api/alumnos/${id}`, 'DELETE');
      if (editando === id) limpiar();
      await recargar();
      avisar('Estudiante eliminado.');
    } catch (e) { fallo(e); }
  }

  return (
    <>
      <Panel titulo={editando ? 'Editar estudiante' : 'Agregar estudiante'} icono={editando ? 'fa-user-pen' : 'fa-user-plus'}>
        <p className="nota">Con estos datos el estudiante ya puede entrar: usa su matrícula y la contraseña L + matrícula (ej. L22530305). Los alumnos también pueden crear su propia cuenta desde la pantalla de inicio de sesión.</p>
        {c.carreras.length === 0 ? <p className="nota">Primero registra al menos una carrera en Catálogos.</p> : (
          <form ref={formRef} className="rejilla" onSubmit={guardar}>
            <Campo etiqueta="Matrícula" req max={8} pista="22530305" {...campo('a', 'numero_control')} />
            <Campo etiqueta="Nombre(s)" req {...campo('a', 'nombres')} />
            <Campo etiqueta="Apellido paterno" req {...campo('a', 'apellido_paterno')} />
            <Campo etiqueta="Apellido materno" {...campo('a', 'apellido_materno')} />
            <Lista etiqueta="Carrera" items={c.carreras} req {...campo('a', 'carrera_id')} />
            <Opciones etiqueta="Sexo" opciones={[['femenino', 'Femenino'], ['masculino', 'Masculino']]} {...campo('a', 'sexo')} />
            <Campo etiqueta="Fecha de nacimiento" tipo="date" {...campo('a', 'fecha_nacimiento')} />
            <Campo etiqueta="Teléfono (10 dígitos)" tipo="tel" max={10} {...campo('a', 'telefono')} />
            <Campo etiqueta="Número de seguro social" max={11} {...campo('a', 'numero_seguro_social')} />
            <Campo etiqueta="Correo institucional" tipo="email" {...campo('a', 'correo_institucional')} />
            <Campo etiqueta="Correo personal" tipo="email" {...campo('a', 'correo_personal')} />
            <Campo etiqueta="Calle y número" max={50} {...campo('a', 'calle_numero')} />
            <Campo etiqueta="Colonia" max={30} {...campo('a', 'colonia')} />
            <Campo etiqueta="Ciudad" max={25} {...campo('a', 'ciudad')} />
            <Campo etiqueta="Estado" max={25} {...campo('a', 'estado')} />
            <h3 className="ancho">Datos académicos</h3>
            <Campo etiqueta="Semestre" tipo="number" {...campo('s', 'semestre')} />
            <Campo etiqueta="Créditos cubiertos" tipo="number" {...campo('s', 'creditos_cubiertos')} />
            <Campo etiqueta="Créditos complementarios" tipo="number" {...campo('s', 'creditos_complementarios')} />
            <Campo etiqueta="Horas acreditadas" tipo="number" {...campo('s', 'horas_acreditadas')} />
            {solicitud && <ServicioCapturado datos={solicitud} corregidos={reenvio?.cambios?.map((x) => x.campo) ?? []} />}
            <h3 className="ancho">Revisión de la solicitud</h3>
            {reenvio && <CambiosReenvio r={reenvio} />}
            <SiNo etiqueta="¿Solicitud aceptada?" {...campo('r', 'aceptado')} />
            <Campo etiqueta="Motivo (obligatorio si se rechaza)" {...campo('r', 'motivo')} />
            <Campo etiqueta="Observaciones" tipo="area" ancho max={300} {...campo('r', 'observaciones')} />
            <div className="fila ancho">
              <button className="btn-primary" type="submit">{editando ? 'Guardar cambios' : 'Agregar estudiante'}</button>
              {editando && <button className="accion sec" type="button" onClick={limpiar}>Cancelar</button>}
              {editando && <button className="accion sec" type="button" onClick={() => setPrevia('hoja')}><i className="fa-solid fa-eye" /> Vista previa de formatos</button>}
              {editando && contrasenaPropia && <button className="accion sec" type="button" onClick={restablecer}><i className="fa-solid fa-key" /> Restablecer contraseña</button>}
            </div>
          </form>
        )}
      </Panel>
      {editando && previa && <VistaPrevia alumnoId={editando} formatos={I.formatos} clave={previa} alCambiarClave={setPrevia} alCerrar={() => setPrevia(null)} />}
      <Panel titulo={`Estudiantes registrados (${alumnos.length})`} icono="fa-users">
        {alumnos.length === 0 ? <p className="nota">Sin estudiantes todavía.</p> : (
          <div className="tablaEnvuelta">
            <table>
              <thead><tr><th>Matrícula</th><th>Nombre</th><th>Carrera</th><th>Solicitud</th><th /></tr></thead>
              <tbody>
                {alumnos.map((a) => (
                  <tr key={a.id}>
                    <td>{a.numero_control}</td>
                    <td>{a.nombre_completo}</td>
                    <td>{a.carrera}</td>
                    <td>
                      <span className={`etiqueta ${a.aceptado === null ? 'espera' : a.aceptado ? 'aceptada' : 'rechazada'}`}>
                        {a.aceptado === null ? 'En espera' : a.aceptado ? 'Aceptada' : 'Rechazada'}
                      </span>
                      {a.reenviada && <span className="etiqueta reenviada"><i className="fa-solid fa-rotate" /> Reenviada</span>}
                    </td>
                    <td>
                      <div className="fila sin-margen nowrap">
                        <button className="accion sec" type="button" onClick={() => editar(a.id)}>Editar</button>
                        <button className="accion peligro" type="button" onClick={() => eliminar(a.id, a.nombre_completo)}>Eliminar</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}

// Lo que el alumno capturó de su servicio; si acaba de reenviar, se marca lo que corrigió.
function ServicioCapturado({ datos, corregidos }: { datos: DatoSolicitud[]; corregidos: string[] }) {
  return (
    <>
      <h3 className="ancho">Servicio social (capturado por el alumno)</h3>
      {corregidos.length > 0 && <p className="nota ancho sin-margen"><span className="marca-corregido">Corregido</span> marca los datos que cambió en su reenvío.</p>}
      {datos.map((d) => (
        <div key={d.campo} className={`dato ${d.campo === 'Actividades' || d.campo === 'Plan de trabajo' ? 'ancho' : ''} ${corregidos.includes(d.campo) ? 'corregido' : ''}`}>
          {d.campo}{corregidos.includes(d.campo) && <span className="marca-corregido">Corregido</span>}
          <b className="multilinea">{d.valor ?? '—'}</b>
        </div>
      ))}
    </>
  );
}
