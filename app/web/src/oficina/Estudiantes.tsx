import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { aBooleanos, api, aTexto, SinSesion } from '../api';
import { useAvisar } from '../aviso';
import { Campo, Lista, Opciones, Panel } from '../controles';
import type { DatosAlumno, DatoSolicitud, Inicio, Reenvio, ResumenAlumno } from '../tipos';
import CambiosReenvio from './CambiosReenvio';
import VistaPrevia from '../VistaPrevia';

const CAMPOS_ALUMNO = ['numero_control', 'nombres', 'apellido_paterno', 'apellido_materno', 'carrera_id', 'sexo', 'fecha_nacimiento',
  'telefono', 'correo_institucional', 'correo_personal', 'numero_seguro_social', 'calle_numero', 'colonia', 'ciudad', 'estado'];
const CAMPOS_SERVICIO = ['semestre', 'creditos_cubiertos', 'creditos_complementarios', 'horas_acreditadas'];
const CAMPOS_REVISION = ['aceptado', 'motivo', 'observaciones'];

const vacio = () => ({ a: aTexto(null, CAMPOS_ALUMNO), s: aTexto(null, CAMPOS_SERVICIO), r: aTexto(null, CAMPOS_REVISION) });

// Estado del trámite de cada alumno, en el orden en que vinculación debe atenderlos.
const ESTADOS = [
  { clave: 'reenviada', nombre: 'Reenviadas', etiqueta: 'Reenviada', clase: 'reenviada', icono: 'fa-rotate' },
  { clave: 'espera', nombre: 'Por revisar', etiqueta: 'Por revisar', clase: 'espera', icono: 'fa-hourglass-half' },
  { clave: 'rechazada', nombre: 'Rechazadas', etiqueta: 'Rechazada', clase: 'rechazada', icono: 'fa-circle-xmark' },
  { clave: 'sin_iniciar', nombre: 'Sin iniciar', etiqueta: 'Sin iniciar', clase: 'sin-iniciar', icono: 'fa-circle-pause' },
  { clave: 'aceptada', nombre: 'Aceptadas', etiqueta: 'Aceptada', clase: 'aceptada', icono: 'fa-circle-check' },
] as const;
type ClaveEstado = (typeof ESTADOS)[number]['clave'];

const estadoDe = (a: ResumenAlumno): ClaveEstado =>
  a.reenviada ? 'reenviada' : a.aceptado ? 'aceptada' : a.aceptado === false ? 'rechazada' : a.iniciado ? 'espera' : 'sin_iniciar';
const datosEstado = (clave: ClaveEstado) => ESTADOS.find((e) => e.clave === clave)!;
const sinAcentos = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function Etiqueta({ clave }: { clave: ClaveEstado }) {
  const e = datosEstado(clave);
  return <span className={`etiqueta ${e.clase}`}><i className={`fa-solid ${e.icono}`} /> {e.etiqueta}</span>;
}

interface Props {
  I: Inicio;
  recargar: () => Promise<void>;
  abrirAlumno: number | null;
  alAbrirAlumno: () => void;
}

// Vinculación ve primero el estado de todos los trámites; el alta y la ficha de cada alumno se abren aparte.
export default function Estudiantes({ I, recargar, abrirAlumno, alAbrirAlumno }: Props) {
  const avisar = useAvisar();
  const [modo, setModo] = useState<'lista' | 'nuevo' | 'ficha'>('lista');
  const [editando, setEditando] = useState<number | null>(null);
  const [v, setV] = useState(vacio);
  const [reenvio, setReenvio] = useState<Reenvio | null>(null);
  const [solicitud, setSolicitud] = useState<DatoSolicitud[] | null>(null);
  const [previa, setPrevia] = useState<string | null>(null);
  const [contrasenaPropia, setContrasenaPropia] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<ClaveEstado | 'todos'>('todos');
  const c = I.catalogos;
  const alumnos = I.alumnos ?? [];

  const campo = (grupo: 'a' | 's' | 'r', nombre: string) => ({
    valor: v[grupo][nombre],
    alCambiar: (x: string) => setV({ ...v, [grupo]: { ...v[grupo], [nombre]: x } }),
  });
  const fallo = (e: unknown) => { if (!(e instanceof SinSesion)) avisar((e as Error).message, 'error'); };
  const volver = () => {
    setModo('lista'); setEditando(null); setV(vacio()); setReenvio(null); setSolicitud(null); setPrevia(null);
    window.scrollTo(0, 0);
  };

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    const revision: Record<string, unknown> = aBooleanos(v.r);
    if (revision.aceptado === '') revision.aceptado = null;
    try {
      await api('/api/alumnos', 'POST', { alumno: { ...aBooleanos(v.a), id: editando }, servicio: aBooleanos(v.s), revision });
      avisar(editando ? 'Cambios guardados.' : 'Estudiante agregado.');
      volver();
      await recargar();
    } catch (e) { fallo(e); }
  }

  async function abrir(id: number) {
    try {
      const d = await api<DatosAlumno>(`/api/alumnos/${id}`);
      setEditando(id);
      setV({ a: aTexto(d.alumno, CAMPOS_ALUMNO), s: aTexto(d.servicio, CAMPOS_SERVICIO), r: aTexto(d.revision as never, CAMPOS_REVISION) });
      setReenvio(!d.revision && d.reenvios.length ? d.reenvios[0] : null);
      setSolicitud(d.solicitud ?? null);
      setContrasenaPropia(Boolean(d.alumno.contrasena_propia));
      setModo('ficha');
      window.scrollTo(0, 0);
    } catch (e) { fallo(e); }
  }

  // La campana o una vacante piden abrir a un alumno.
  useEffect(() => {
    if (abrirAlumno === null) return;
    alAbrirAlumno();
    abrir(abrirAlumno);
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
      volver();
      await recargar();
      avisar('Estudiante eliminado.');
    } catch (e) { fallo(e); }
  }

  const datosPersonales = (
    <div className="rejilla">
      <Opciones etiqueta="Sexo" opciones={[['femenino', 'Femenino'], ['masculino', 'Masculino']]} {...campo('a', 'sexo')} />
      <Campo etiqueta="Fecha de nacimiento" tipo="date" {...campo('a', 'fecha_nacimiento')} />
      <Campo etiqueta="Teléfono (10 dígitos)" tipo="tel" max={10} {...campo('a', 'telefono')} />
      <Campo etiqueta="Número de seguro social" max={11} {...campo('a', 'numero_seguro_social')} />
      <Campo etiqueta="Correo personal" tipo="email" {...campo('a', 'correo_personal')} />
      <Campo etiqueta="Calle y número" max={50} {...campo('a', 'calle_numero')} />
      <Campo etiqueta="Colonia" max={30} {...campo('a', 'colonia')} />
      <Campo etiqueta="Ciudad" max={25} {...campo('a', 'ciudad')} />
      <Campo etiqueta="Estado" max={25} {...campo('a', 'estado')} />
    </div>
  );
  const identidad = (
    <div className="rejilla">
      <Campo etiqueta="Matrícula" req max={8} pista="22530305" {...campo('a', 'numero_control')} />
      <Campo etiqueta="Nombre(s)" req {...campo('a', 'nombres')} />
      <Campo etiqueta="Apellido paterno" req {...campo('a', 'apellido_paterno')} />
      <Campo etiqueta="Apellido materno" {...campo('a', 'apellido_materno')} />
      <Lista etiqueta="Carrera" items={c.carreras} req {...campo('a', 'carrera_id')} />
      <Campo etiqueta="Correo institucional" tipo="email" {...campo('a', 'correo_institucional')} />
    </div>
  );
  const academicos = (
    <div className="rejilla">
      <Campo etiqueta="Semestre" tipo="number" {...campo('s', 'semestre')} />
      <Campo etiqueta="Créditos cubiertos" tipo="number" {...campo('s', 'creditos_cubiertos')} />
      <Campo etiqueta="Créditos complementarios" tipo="number" {...campo('s', 'creditos_complementarios')} />
      <Campo etiqueta="Horas acreditadas" tipo="number" {...campo('s', 'horas_acreditadas')} />
    </div>
  );
  const barraVolver = (titulo: string, extra?: ReactNode) => (
    <div className="ficha-barra">
      <button type="button" className="accion sec" onClick={volver}><i className="fa-solid fa-arrow-left" /> Estudiantes</button>
      <h2>{titulo}</h2>
      {extra}
    </div>
  );

  // ---------- Alta de un estudiante ----------
  if (modo === 'nuevo') {
    return (
      <form className="ficha" onSubmit={guardar}>
        {barraVolver('Agregar estudiante')}
        {c.carreras.length === 0 ? <p className="nota">Primero registra al menos una carrera en Catálogos.</p> : (<>
          <Panel titulo="Datos para crear su cuenta" icono="fa-user-plus">
            <p className="nota">Con estos datos el estudiante ya puede entrar con su matrícula y la contraseña L + matrícula (ej. L22530305). Los alumnos también pueden crear su propia cuenta desde la pantalla de inicio de sesión.</p>
            {identidad}
          </Panel>
          <Panel titulo="Datos académicos" icono="fa-graduation-cap">{academicos}</Panel>
          <details className="panel plegable">
            <summary><i className="fa-solid fa-user" /> Datos personales <small>(opcional: el alumno los completa al entrar)</small></summary>
            {datosPersonales}
          </details>
          <div className="fila"><button className="btn-primary" type="submit"><i className="fa-solid fa-user-plus" /> Agregar estudiante</button></div>
        </>)}
      </form>
    );
  }

  // ---------- Ficha y revisión de un alumno ----------
  if (modo === 'ficha' && editando) {
    const resumen = alumnos.find((a) => a.id === editando);
    const decision = v.r.aceptado;
    return (
      <>
        <form className="ficha" onSubmit={guardar}>
          {barraVolver(`${v.a.nombres} ${v.a.apellido_paterno} ${v.a.apellido_materno}`.trim(), resumen && <Etiqueta clave={estadoDe(resumen)} />)}
          <Panel titulo="Revisión de la solicitud" icono="fa-clipboard-check" className="panel-revision">
            {reenvio && <CambiosReenvio r={reenvio} />}
            {!resumen?.iniciado && <p className="nota">El alumno aún no elige vacante ni dependencia; puedes revisar su solicitud cuando la capture.</p>}
            <div className="decision" role="radiogroup" aria-label="Decisión sobre la solicitud">
              {([['', 'En espera', 'fa-hourglass-half', 'espera'], ['true', 'Aceptar', 'fa-check', 'aceptada'], ['false', 'Rechazar', 'fa-xmark', 'rechazada']] as const).map(([valor, texto, icono, clase]) => (
                <button key={valor} type="button" role="radio" aria-checked={decision === valor}
                  className={`decision-opcion ${clase} ${decision === valor ? 'activa' : ''}`} onClick={() => campo('r', 'aceptado').alCambiar(valor)}>
                  <i className={`fa-solid ${icono}`} /> {texto}
                </button>
              ))}
            </div>
            <div className="rejilla separado">
              {decision === 'false' && <Campo etiqueta="Motivo del rechazo (obligatorio)" req ancho {...campo('r', 'motivo')} />}
              <Campo etiqueta="Observaciones (opcional)" tipo="area" ancho max={300} {...campo('r', 'observaciones')} />
            </div>
            <div className="fila">
              <button className="btn-primary" type="submit"><i className="fa-solid fa-floppy-disk" /> Guardar revisión</button>
              <button className="accion sec" type="button" onClick={() => setPrevia('solicitud')}><i className="fa-solid fa-eye" /> Ver sus formatos</button>
            </div>
          </Panel>

          {solicitud && (
            <Panel titulo="Servicio social (capturado por el alumno)" icono="fa-building">
              <ServicioCapturado datos={solicitud} corregidos={reenvio?.cambios?.map((x) => x.campo) ?? []} />
            </Panel>
          )}

          <Panel titulo="Datos académicos" icono="fa-graduation-cap">
            <p className="nota">Los registra vinculación; los créditos cubiertos deciden si puede iniciar el servicio.</p>
            {academicos}
          </Panel>

          <details className="panel plegable">
            <summary><i className="fa-solid fa-id-card" /> Cuenta y datos personales <small>(los captura el alumno; ábrelo solo para corregir)</small></summary>
            {identidad}
            <div className="separado">{datosPersonales}</div>
            <div className="fila separado">
              {contrasenaPropia && <button className="accion sec" type="button" onClick={restablecer}><i className="fa-solid fa-key" /> Restablecer contraseña</button>}
              <button className="accion peligro" type="button" onClick={() => eliminar(editando, `${v.a.nombres} ${v.a.apellido_paterno}`)}>
                <i className="fa-solid fa-trash" /> Eliminar estudiante
              </button>
            </div>
          </details>

          <div className="fila"><button className="btn-primary" type="submit"><i className="fa-solid fa-floppy-disk" /> Guardar cambios</button></div>
        </form>
        {previa && <VistaPrevia alumnoId={editando} formatos={I.formatos} clave={previa} alCambiarClave={setPrevia} alCerrar={() => setPrevia(null)} />}
      </>
    );
  }

  // ---------- Lista de trámites ----------
  const conteo = Object.fromEntries(ESTADOS.map((e) => [e.clave, 0])) as Record<ClaveEstado, number>;
  alumnos.forEach((a) => { conteo[estadoDe(a)] += 1; });
  const texto = sinAcentos(busqueda.trim());
  const orden = (a: ResumenAlumno) => ESTADOS.findIndex((e) => e.clave === estadoDe(a));
  const visibles = alumnos
    .filter((a) => filtro === 'todos' || estadoDe(a) === filtro)
    .filter((a) => !texto || sinAcentos(`${a.nombre_completo} ${a.numero_control} ${a.carrera} ${a.dependencia ?? ''}`).includes(texto))
    .sort((x, y) => orden(x) - orden(y) || x.nombre_completo.localeCompare(y.nombre_completo));

  return (
    <Panel titulo={`Trámites de los estudiantes (${alumnos.length})`} icono="fa-users">
      <div className="lista-herramientas">
        <label className="buscador">
          <i className="fa-solid fa-magnifying-glass" />
          <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre, matrícula, carrera o dependencia" aria-label="Buscar estudiante" />
        </label>
        <button className="btn-primary" type="button" onClick={() => { setModo('nuevo'); window.scrollTo(0, 0); }}>
          <i className="fa-solid fa-user-plus" /> Agregar estudiante
        </button>
      </div>
      <div className="catalogos-barra separado" role="tablist" aria-label="Filtrar por estado">
        <button type="button" role="tab" aria-selected={filtro === 'todos'} className={`chip ${filtro === 'todos' ? 'activo' : ''}`} onClick={() => setFiltro('todos')}>
          Todos <b>{alumnos.length}</b>
        </button>
        {ESTADOS.map((e) => (
          <button key={e.clave} type="button" role="tab" aria-selected={filtro === e.clave} className={`chip ${filtro === e.clave ? 'activo' : ''}`} onClick={() => setFiltro(e.clave)}>
            <i className={`fa-solid ${e.icono}`} /> {e.nombre} <b>{conteo[e.clave]}</b>
          </button>
        ))}
      </div>
      {visibles.length === 0 ? (
        <p className="nota separado">{alumnos.length === 0 ? 'Sin estudiantes todavía.' : 'Ningún estudiante coincide con la búsqueda o el filtro.'}</p>
      ) : (
        <div className="tablaEnvuelta separado">
          <table className="tabla-tramites">
            <thead><tr><th>Estudiante</th><th>Carrera</th><th>Dependencia</th><th>Estado del trámite</th><th /></tr></thead>
            <tbody>
              {visibles.map((a) => (
                <tr key={a.id} onClick={() => abrir(a.id)}>
                  <td><strong>{a.nombre_completo}</strong><small>{a.numero_control}</small></td>
                  <td>{a.carrera}</td>
                  <td>{a.dependencia ?? <span className="nota">Sin elegir</span>}</td>
                  <td><Etiqueta clave={estadoDe(a)} /></td>
                  <td>
                    <button className="accion sec nowrap" type="button" onClick={(ev) => { ev.stopPropagation(); abrir(a.id); }}>
                      {['reenviada', 'espera'].includes(estadoDe(a)) ? 'Revisar' : 'Ver'} <i className="fa-solid fa-chevron-right" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

// Lo que el alumno capturó de su servicio; si acaba de reenviar, se marca lo que corrigió.
function ServicioCapturado({ datos, corregidos }: { datos: DatoSolicitud[]; corregidos: string[] }) {
  return (
    <>
      {corregidos.length > 0 && <p className="nota"><span className="marca-corregido">Corregido</span> marca los datos que cambió en su reenvío.</p>}
      <div className="rejilla">
        {datos.map((d) => (
          <div key={d.campo} className={`dato ${d.campo === 'Actividades' || d.campo === 'Plan de trabajo' ? 'ancho' : ''} ${corregidos.includes(d.campo) ? 'corregido' : ''}`}>
            {d.campo}{corregidos.includes(d.campo) && <span className="marca-corregido">Corregido</span>}
            <b className="multilinea">{d.valor ?? '—'}</b>
          </div>
        ))}
      </div>
    </>
  );
}
