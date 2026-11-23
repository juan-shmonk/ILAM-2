import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { aBooleanos, api, aTexto, descargarFormato, SinSesion } from '../api';
import { useAvisar } from '../aviso';
import { Campo, Dato, Lista, Marcas, Opciones, Panel, SiNo } from '../controles';
import type { Captura, DatosAlumno, Inicio, Reenvio, Revision } from '../tipos';
import VistaPrevia from '../VistaPrevia';
import VacantesAlumno from './VacantesAlumno';

const CAMPOS_SERVICIO = ['dependencia_id', 'programa_nombre', 'programa_objetivo', 'responsable_nombre', 'responsable_puesto',
  'responsable_telefono', 'responsable_correo', 'periodo_id', 'modalidad_id', 'fecha_inicio', 'fecha_terminacion', 'actividad_inclusion_igualdad',
  'dentro_instalaciones', 'lugar_realizacion', 'fecha_carta_asignacion', 'ciudad_carta_compromiso', 'fecha_carta_compromiso', 'plan_trabajo', 'observaciones_tarjeta'];

// Datos personales que captura el propio alumno; vinculación solo registra los académicos.
const CAMPOS_PERSONALES = ['nombres', 'apellido_paterno', 'apellido_materno', 'sexo', 'fecha_nacimiento', 'telefono', 'correo_personal',
  'numero_seguro_social', 'calle_numero', 'colonia', 'ciudad', 'estado'];
const PERSONALES_OBLIGATORIOS = CAMPOS_PERSONALES.filter((k) => k !== 'apellido_materno');

// Estado del formulario: todo como texto, igual que los campos de la pantalla.
interface Formulario {
  alumno: Record<string, string>;
  servicio: Record<string, string>;
  actividades: string[];
  tp: number[];
  ta: number[];
  taDetalle: string;
  exp: number[];
}

interface Revisable {
  alumno?: Record<string, unknown> | null;
  servicio: Record<string, unknown> | null;
  actividades: string[];
  tipos_programa: number[];
  tipos_actividad: { id: number }[];
}

// Cada sección es un paso del asistente. La fase 1 lleva a la hoja de datos y la solicitud;
// la fase 2 aparece cuando vinculación acepta la solicitud. Sin "completo", el paso no exige datos.
interface Paso {
  id: string;
  fase: 1 | 2;
  titulo: string;
  falta?: string;
  completo?: (d: Revisable) => boolean;
  formatos?: string[];
  nota?: string;
}
const lleno = (v: unknown) => v !== '' && v !== null && v !== undefined;
const conCampos = (...campos: string[]) => (d: Revisable) => campos.every((k) => lleno(d.servicio?.[k]));
const conDatosPersonales = (d: Revisable) => PERSONALES_OBLIGATORIOS.every((k) => lleno(d.alumno?.[k]));
const PASOS: Paso[] = [
  { id: 'datos', fase: 1, titulo: 'Completa tus datos personales', falta: 'Completa todos tus datos personales (el apellido materno es opcional).', completo: conDatosPersonales },
  { id: 'dependencia', fase: 1, titulo: 'Elige tu vacante', falta: 'Postúlate a una vacante o elige tu dependencia.', completo: conCampos('dependencia_id') },
  { id: 'programa', fase: 1, titulo: 'Programa y responsable', falta: 'Escribe el programa y el nombre, teléfono y correo del responsable.',
    completo: conCampos('programa_nombre', 'responsable_nombre', 'responsable_telefono', 'responsable_correo') },
  { id: 'periodo', fase: 1, titulo: 'Periodo y modalidad', falta: 'Completa todos los campos de esta sección.',
    completo: conCampos('periodo_id', 'modalidad_id', 'fecha_inicio', 'fecha_terminacion', 'actividad_inclusion_igualdad') },
  { id: 'actividades', fase: 1, titulo: 'Tus actividades', falta: 'Escribe al menos una actividad.', completo: (d) => d.actividades.some((x) => x && x.trim()) },
  { id: 'tipo_programa', fase: 1, titulo: 'Tipo de programa', falta: 'Marca al menos un tipo de programa.', completo: (d) => d.tipos_programa.length > 0 },
  { id: 'entrega', fase: 1, titulo: 'Descarga y firma tus documentos', formatos: ['hoja', 'solicitud'],
    nota: 'Descarga la hoja de datos y la solicitud, fírmalas y entrégalas a vinculación. Cuando acepten tu solicitud aparecerán los demás formatos.' },
  { id: 'detalle', fase: 2, titulo: 'Más datos del programa', falta: 'Escribe el puesto del responsable.', completo: conCampos('responsable_puesto') },
  { id: 'lugar', fase: 2, titulo: 'Lugar y tipo de actividades', falta: 'Indica si es dentro de las instalaciones, dónde se realizará si es fuera, y al menos un tipo de actividad.',
    completo: (d) => lleno(d.servicio?.dentro_instalaciones) && (d.servicio!.dentro_instalaciones !== false || lleno(d.servicio!.lugar_realizacion)) && d.tipos_actividad.length > 0 },
  { id: 'plan', fase: 2, titulo: 'Plan de trabajo', falta: 'Escribe tu plan de trabajo.', completo: conCampos('plan_trabajo') },
  { id: 'tarjeta', fase: 2, titulo: 'Tarjeta de control', completo: () => true },
  { id: 'cartas', fase: 2, titulo: 'Fechas de las cartas', falta: 'Completa las fechas y la ciudad de las cartas.',
    completo: conCampos('fecha_carta_asignacion', 'fecha_carta_compromiso', 'ciudad_carta_compromiso') },
  { id: 'entrega', fase: 2, titulo: 'Descarga tus demás formatos', formatos: ['asignacion', 'tarjeta', 'compromiso', 'plan'],
    nota: 'Tu solicitud fue aceptada. Ya puedes descargar los demás formatos.' },
];
const pendientes = (fase: 1 | 2, d: Revisable) => PASOS.some((p) => p.fase === fase && p.completo && !p.completo(d));

function formularioDe(d: DatosAlumno): Formulario {
  const servicio = aTexto(d.servicio, CAMPOS_SERVICIO);
  if (!servicio.ciudad_carta_compromiso) servicio.ciudad_carta_compromiso = 'Cancún';
  return {
    alumno: aTexto(d.alumno, CAMPOS_PERSONALES),
    servicio,
    actividades: Array.from({ length: 6 }, (_, i) => d.actividades[i] ?? ''),
    tp: d.tipos_programa,
    ta: d.tipos_actividad.map((t) => t.id),
    taDetalle: d.tipos_actividad.find((t) => t.detalle)?.detalle ?? '',
    exp: d.expediente,
  };
}

function textoEstado({ revision: r, reenvios }: { revision: Revision | null; reenvios: Reenvio[] }) {
  if (!r && reenvios.length) return { titulo: 'Solicitud reenviada a revisión', texto: 'Vinculación ya recibió tus correcciones y revisará de nuevo tu solicitud. Entrega otra vez tu hoja de datos y tu solicitud firmadas.' };
  if (!r) return { titulo: 'Solicitud en espera de revisión', texto: 'Descarga la hoja de datos y la solicitud, fírmalas y entrégalas a vinculación. Cuando acepten tu solicitud aparecerán los demás formatos.' };
  if (r.aceptado) return { titulo: 'Solicitud aceptada', texto: 'Ya puedes consultar y descargar todos tus formatos.' };
  return { titulo: 'Solicitud rechazada', texto: `Motivo: ${r.motivo ?? ''}${r.observaciones ? `. Observaciones: ${r.observaciones}` : ''}. Corrige lo necesario y pulsa "Enviar a revisión de nuevo" para que vinculación la revise otra vez.` };
}

interface Props { id: number; vista: string; irA: (v: string) => void; alNombre: (n: string) => void }

export default function VistaAlumno({ id, vista, irA, alNombre }: Props) {
  const avisar = useAvisar();
  const [I, setI] = useState<Inicio | null>(null);
  const [d, setD] = useState<DatosAlumno | null>(null);
  const [f, setF] = useState<Formulario | null>(null);
  const [guia, setGuia] = useState<{ pasos: Paso[]; i: number } | null>(null);
  const [faltantes, setFaltantes] = useState<string[]>([]);
  const [previa, setPrevia] = useState<{ clave: string; enVivo: boolean } | null>(null);

  const cargar = useCallback(async () => {
    try {
      const inicio = await api<Inicio>('/api/inicio');
      const datos = await api<DatosAlumno>(`/api/alumnos/${id}`);
      setI(inicio);
      setD(datos);
      setF(formularioDe(datos));
      setFaltantes([]);
      alNombre(datos.alumno.nombre_completo);
      // Con la solicitud aceptada la fase 1 ya no se puede cambiar, aunque le falte algún dato.
      const fase = !datos.revision?.aceptado && pendientes(1, datos) ? 1 : datos.revision?.aceptado && pendientes(2, datos) ? 2 : null;
      if (!fase) return setGuia(null);
      const pasos = PASOS.filter((p) => p.fase === fase);
      setGuia({ pasos, i: Math.max(pasos.findIndex((p) => p.completo && !p.completo(datos)), 0) });
    } catch (e) {
      if (!(e instanceof SinSesion)) avisar((e as Error).message, 'error');
    }
  }, [id, alNombre, avisar]);

  useEffect(() => { cargar(); }, [cargar]);

  if (!I || !d || !f) return <p className="nota">Cargando…</p>;
  const c = I.catalogos;
  const aceptada = d.revision?.aceptado === true;

  const captura = (): Captura => {
    const otras = c.tipos_actividad.find((t) => t.nombre === 'Otras')?.id;
    return {
      alumno: f.alumno,
      servicio: aBooleanos(f.servicio),
      actividades: f.actividades,
      tipos_programa: f.tp,
      tipos_actividad: f.ta.map((t) => ({ id: t, detalle: t === otras ? f.taDetalle : '' })),
      expediente: f.exp,
    };
  };
  const s = (campo: string) => ({ valor: f.servicio[campo], alCambiar: (v: string) => setF({ ...f, servicio: { ...f.servicio, [campo]: v } }) });
  const a = (campo: string) => ({ valor: f.alumno[campo], alCambiar: (v: string) => setF({ ...f, alumno: { ...f.alumno, [campo]: v } }) });

  async function generar(clave: string, nombre: string) {
    setFaltantes([]);
    try {
      const r = await descargarFormato(id, clave);
      if (r.faltantes) {
        setFaltantes(r.faltantes);
        return avisar(`Faltan datos para ${nombre}; revisa la lista.`, 'error');
      }
      avisar(`${nombre} descargado.`);
    } catch (e) {
      if (!(e instanceof SinSesion)) avisar((e as Error).message, 'error');
    }
  }

  async function guardar() {
    try {
      await api('/api/mi-servicio', 'PUT', captura());
      const datos = await api<DatosAlumno>(`/api/alumnos/${id}`);
      setD(datos);
      setF(formularioDe(datos));
      alNombre(datos.alumno.nombre_completo);
      avisar('Datos guardados.');
    } catch (e) {
      if (!(e instanceof SinSesion)) avisar((e as Error).message, 'error');
    }
  }

  // Guarda lo que corrigió el alumno rechazado y avisa a vinculación que debe revisarlo otra vez.
  async function reenviar() {
    const datos = captura();
    const falta = PASOS.find((p) => p.fase === 1 && p.falta && !p.completo!(datos));
    if (falta) return avisar(`Antes de reenviar: ${falta.falta}`, 'error');
    if (!confirm('¿Ya corregiste lo necesario? Tu solicitud volverá a revisión y vinculación recibirá un aviso.')) return;
    try {
      await api('/api/mi-servicio/reenviar', 'POST', datos);
      await cargar();
      avisar('Solicitud reenviada. Vinculación recibió un aviso para revisarla.');
    } catch (e) {
      if (!(e instanceof SinSesion)) avisar((e as Error).message, 'error');
    }
  }

  async function pasoSiguiente() {
    if (!guia) return;
    const p = guia.pasos[guia.i];
    if (p.formatos) return cargar();
    const datos = captura();
    if (!p.completo!(datos)) return avisar(p.falta ?? 'Completa esta sección.', 'error');
    try { await api('/api/mi-servicio', 'PUT', datos); }
    catch (e) {
      if (!(e instanceof SinSesion)) avisar((e as Error).message, 'error');
      return;
    }
    if (p.id === 'datos' && datos.alumno) alNombre([datos.alumno.nombres, datos.alumno.apellido_paterno, datos.alumno.apellido_materno].filter(Boolean).join(' '));
    setGuia({ ...guia, i: guia.i + 1 });
    window.scrollTo(0, 0);
  }

  // Al ocupar o dejar una vacante cambia la dependencia; lo demás que el alumno lleva capturado se conserva.
  async function alCambiarVacante() {
    const datos = await api<DatosAlumno>(`/api/alumnos/${id}`);
    setD(datos);
    const n = aTexto(datos.servicio, ['dependencia_id', 'programa_nombre', 'periodo_id']);
    setF((x) => x && { ...x, servicio: { ...x.servicio, dependencia_id: n.dependencia_id,
      programa_nombre: x.servicio.programa_nombre || n.programa_nombre, periodo_id: x.servicio.periodo_id || n.periodo_id } });
  }

  const dependencia = c.dependencias.find((x) => x.id === Number(f.servicio.dependencia_id));
  const vacantes = <VacantesAlumno postulacion={d.postulacion} bloqueada={aceptada} alCambiar={alCambiarVacante} />;

  const secciones: Record<string, { fase: 1 | 2; titulo: string; icono: string; contenido: ReactNode }> = {
    personales: { fase: 1, titulo: 'Datos personales', icono: 'fa-user', contenido: aceptada ? (
      <p className="nota sin-margen">Tu solicitud ya fue aceptada: si necesitas corregir un dato personal, pídelo a vinculación.</p>
    ) : (<>
      <p className="nota">Estos datos aparecen en tus formatos. Todos son obligatorios, excepto el apellido materno.</p>
      <div className="rejilla">
        <Campo etiqueta="Nombre(s)" req max={60} {...a('nombres')} />
        <Campo etiqueta="Apellido paterno" req max={40} {...a('apellido_paterno')} />
        <Campo etiqueta="Apellido materno" max={40} {...a('apellido_materno')} />
        <Opciones etiqueta="Sexo" opciones={[['femenino', 'Femenino'], ['masculino', 'Masculino']]} {...a('sexo')} />
        <Campo etiqueta="Fecha de nacimiento" tipo="date" {...a('fecha_nacimiento')} />
        <Campo etiqueta="Teléfono (10 dígitos)" tipo="tel" max={10} {...a('telefono')} />
        <Campo etiqueta="Correo personal" tipo="email" max={80} {...a('correo_personal')} />
        <Campo etiqueta="Número de seguro social (11 dígitos)" max={11} {...a('numero_seguro_social')} />
        <Campo etiqueta="Calle y número" max={50} {...a('calle_numero')} />
        <Campo etiqueta="Colonia" max={30} pista="Ej. Región 100" {...a('colonia')} />
        <Campo etiqueta="Ciudad" max={25} pista="Ej. Cancún" {...a('ciudad')} />
        <Campo etiqueta="Estado" max={25} pista="Ej. Quintana Roo" {...a('estado')} />
      </div></>) },
    dependencia: { fase: 1, titulo: 'Vacante y dependencia', icono: 'fa-building', contenido: (<>
      <p className="nota">Elige una vacante y pulsa "Postularme": ocuparás uno de sus lugares y esa será tu dependencia.</p>
      {vacantes}
      {!d.postulacion && (
        <div className="rejilla separado">
          <Lista etiqueta="¿Tu dependencia no publicó vacante? Elígela aquí" items={c.dependencias} {...s('dependencia_id')} />
        </div>
      )}
      <p className="nota ancho">{dependencia && `Titular: ${dependencia.representante_legal} (${dependencia.representante_legal_puesto}) · Ubicación: ${dependencia.domicilio}`}</p>
    </>) },
    programa: { fase: 1, titulo: 'Programa y responsable', icono: 'fa-user-tie', contenido: (<>
      <p className="nota">Actualiza estos datos si cambia la persona responsable del programa.</p>
      <div className="rejilla">
        <Campo etiqueta="Nombre del programa" ancho max={80} {...s('programa_nombre')} />
        <Campo etiqueta="Nombre del responsable" max={80} {...s('responsable_nombre')} />
        <Campo etiqueta="Teléfono del responsable (10 dígitos)" tipo="tel" max={10} {...s('responsable_telefono')} />
        <Campo etiqueta="Correo del responsable" tipo="email" max={80} {...s('responsable_correo')} />
      </div></>) },
    periodo: { fase: 1, titulo: 'Periodo y modalidad', icono: 'fa-calendar-days', contenido: (
      <div className="rejilla">
        <Lista etiqueta="Periodo" items={c.periodos} {...s('periodo_id')} />
        <Lista etiqueta="Modalidad" items={c.modalidades} {...s('modalidad_id')} />
        <Campo etiqueta="Fecha de inicio" tipo="date" {...s('fecha_inicio')} />
        <Campo etiqueta="Fecha de terminación" tipo="date" {...s('fecha_terminacion')} />
        <SiNo etiqueta="¿Es actividad de inclusión o igualdad?" {...s('actividad_inclusion_igualdad')} />
      </div>) },
    actividades: { fase: 1, titulo: 'Actividades', icono: 'fa-list-check', contenido: (
      <div className="rejilla">
        {f.actividades.map((a, i) => (
          <Campo key={i} etiqueta={`Actividad ${i + 1} (máx. 45 caracteres)`} max={45} valor={a}
            alCambiar={(v) => setF({ ...f, actividades: f.actividades.map((x, j) => (j === i ? v : x)) })} />
        ))}
      </div>) },
    tipo_programa: { fase: 1, titulo: 'Tipo de programa', icono: 'fa-tags', contenido:
      <Marcas items={c.tipos_programa} marcados={f.tp} alCambiar={(tp) => setF({ ...f, tp })} /> },
    detalle: { fase: 2, titulo: 'Más datos del programa', icono: 'fa-circle-info', contenido: (
      <div className="rejilla">
        <Campo etiqueta="Puesto del responsable" max={80} {...s('responsable_puesto')} />
        <Campo etiqueta="Objetivo del programa (opcional)" tipo="area" ancho {...s('programa_objetivo')} />
      </div>) },
    lugar: { fase: 2, titulo: 'Lugar y tipo de actividades', icono: 'fa-location-dot', contenido: (<>
      <div className="rejilla">
        <SiNo etiqueta="¿Dentro de las instalaciones?" {...s('dentro_instalaciones')} />
        <Campo etiqueta="Si es fuera, ¿dónde?" ancho {...s('lugar_realizacion')} />
      </div>
      <div className="separado"><Marcas items={c.tipos_actividad} marcados={f.ta} alCambiar={(ta) => setF({ ...f, ta })} /></div>
      <div className="rejilla separado">
        <Campo etiqueta='Detalle de "Otras"' ancho max={80} valor={f.taDetalle} alCambiar={(taDetalle) => setF({ ...f, taDetalle })} />
      </div></>) },
    plan: { fase: 2, titulo: 'Plan de trabajo', icono: 'fa-clipboard-list', contenido: (
      <div className="rejilla">
        <Campo etiqueta="Plan de trabajo (máx. 1000 caracteres)" tipo="area" ancho max={1000} {...s('plan_trabajo')} />
      </div>) },
    tarjeta: { fase: 2, titulo: 'Tarjeta de control', icono: 'fa-address-card', contenido: (<>
      <p className="nota">Marca los documentos ya entregados.</p>
      <Marcas items={c.documentos_expediente} marcados={f.exp} alCambiar={(exp) => setF({ ...f, exp })} />
      <div className="rejilla separado">
        <Campo etiqueta="Observaciones (opcional, máx. 140 caracteres)" tipo="area" ancho max={140} {...s('observaciones_tarjeta')} />
      </div></>) },
    cartas: { fase: 2, titulo: 'Fechas de las cartas', icono: 'fa-envelope-open-text', contenido: (
      <div className="rejilla">
        <Campo etiqueta="Fecha de la carta de asignación" tipo="date" {...s('fecha_carta_asignacion')} />
        <Campo etiqueta="Fecha de la carta compromiso" tipo="date" {...s('fecha_carta_compromiso')} />
        <Campo etiqueta="Ciudad de la carta compromiso" {...s('ciudad_carta_compromiso')} />
      </div>) },
  };
  const seccion = (clave: string) => {
    const x = secciones[clave];
    return <Panel key={clave} titulo={x.titulo} icono={x.icono}>{x.contenido}</Panel>;
  };

  const datosEstudiante = <DatosEstudiante d={d} I={I} />;
  // Mientras la solicitud no esté aceptada, el alumno captura sus datos personales; los académicos solo los consulta.
  const datosEditables = aceptada ? datosEstudiante : <>{seccion('personales')}<DatosAcademicos d={d} I={I} /></>;
  const formatos = (claves: string[], nota: string) => (
    <Panel titulo="Generar formatos" icono="fa-file-word">
      <p className="nota">{nota}</p>
      <div className="fila">
        {I.formatos.filter((x) => claves.includes(x.clave)).map((x) => (
          <button key={x.clave} className="accion sec" type="button" onClick={() => generar(x.clave, x.nombre)}>
            <i className="fa-solid fa-download" /> {x.nombre}
          </button>
        ))}
        <button className="accion sec" type="button" onClick={() => setPrevia({ clave: claves[0], enVivo: vista === 'tramite' })}>
          <i className="fa-solid fa-eye" /> Vista previa
        </button>
      </div>
      {faltantes.length > 0 && <ul className="faltantes">{faltantes.map((x) => <li key={x}>{x}</li>)}</ul>}
    </Panel>
  );
  const todosLosFormatos = () => formatos(aceptada ? I.formatos.map((x) => x.clave) : ['hoja', 'solicitud'],
    'Guarda los cambios antes de generar. Cada formato se descarga en Word, listo para imprimir o exportar a PDF.');

  const disponibles = I.formatos.filter((x) => aceptada || ['hoja', 'solicitud'].includes(x.clave));
  const panelPrevia = previa && (
    <VistaPrevia alumnoId={id} formatos={disponibles} clave={previa.clave} captura={previa.enVivo ? captura() : undefined}
      alCambiarClave={(clave) => setPrevia({ ...previa, clave })} alCerrar={() => setPrevia(null)} />
  );
  const botonPrevia = !previa && (
    <button type="button" className="boton-previa" onClick={() => setPrevia({ clave: guia?.pasos[0].fase === 2 ? 'asignacion' : 'solicitud', enVivo: true })}>
      <i className="fa-solid fa-eye" /> Vista previa en tiempo real
    </button>
  );

  if (vista === 'inicio') return <InicioAlumno d={d} I={I} guia={guia} irA={irA} />;
  if (vista === 'datos') {
    if (aceptada) return datosEstudiante;
    return (
      <form onSubmit={(ev) => { ev.preventDefault(); guardar(); }}>
        {datosEditables}
        <div className="fila"><button className="btn-primary" type="submit"><i className="fa-solid fa-floppy-disk" /> Guardar mis datos</button></div>
      </form>
    );
  }
  if (vista === 'formatos') return <>{todosLosFormatos()}{panelPrevia}</>;
  if (vista === 'vacantes') return <Panel titulo="Vacantes de servicio social" icono="fa-briefcase">{vacantes}</Panel>;

  // ---------- Asistente de primera captura ----------
  if (guia) {
    const { pasos, i } = guia;
    const p = pasos[i];
    const enviar = (ev: FormEvent) => { ev.preventDefault(); pasoSiguiente(); };
    return (
      <form className="guiado" onSubmit={enviar}>
        <div className="welcome-card guia-encabezado">
          <span className="period-label">Paso {i + 1} de {pasos.length}</span>
          <h1>{p.titulo}</h1>
          <div className="guia-progreso"><i style={{ width: `${((i + 1) / pasos.length) * 100}%` }} /></div>
        </div>
        {/* La clave cambia en cada paso para que la animación de entrada se repita. */}
        <div className="paso-activo" key={`${p.fase}-${i}`}>
          {p.id === 'datos' ? datosEditables : p.formatos ? formatos(p.formatos, p.nota!) : seccion(p.id)}
        </div>
        {botonPrevia}{panelPrevia}
        <div className="guia-botones">
          {i > 0 ? <button className="accion sec" type="button" onClick={() => setGuia({ ...guia, i: i - 1 })}><i className="fa-solid fa-arrow-left" /> Anterior</button> : <span />}
          <button className="btn-primary" type="submit">{p.formatos ? 'Finalizar' : 'Siguiente'} <i className="fa-solid fa-arrow-right" /></button>
        </div>
      </form>
    );
  }

  const estado = textoEstado(d);
  const rechazada = d.revision?.aceptado === false;
  return (
    <form onSubmit={(ev) => { ev.preventDefault(); guardar(); }}>
      <section className={`panel estado ${d.revision ? (d.revision.aceptado ? 'aceptada' : 'rechazada') : ''}`}>
        <h2>{estado.titulo}</h2>
        <p className="nota sin-margen">{estado.texto}</p>
        {rechazada && (
          <div className="fila">
            <button className="btn-primary" type="button" onClick={reenviar}><i className="fa-solid fa-paper-plane" /> Enviar a revisión de nuevo</button>
          </div>
        )}
      </section>
      {Object.keys(secciones).filter((k) => secciones[k].fase === 1 || aceptada).map(seccion)}
      <div className="fila"><button className="btn-primary" type="submit"><i className="fa-solid fa-floppy-disk" /> Guardar mis datos</button></div>
      {botonPrevia}{panelPrevia}
    </form>
  );
}

function DatosEstudiante({ d, I }: { d: DatosAlumno; I: Inicio }) {
  const a = d.alumno;
  const s = d.servicio ?? {};
  const carrera = I.catalogos.carreras.find((x) => x.id === a.carrera_id)?.nombre;
  const revision = d.revision ? (d.revision.aceptado ? 'Aceptada' : `No aceptada: ${d.revision.motivo ?? ''}`) : 'Pendiente de revisión';
  return (
    <Panel titulo="Datos del estudiante" icono="fa-id-card">
      <p className="nota">Si hay un error en tus datos, solicita a la oficina de vinculación que lo corrija.</p>
      <div className="rejilla">
        <Dato etiqueta="Matrícula" valor={a.numero_control} />
        <Dato etiqueta="Nombre" valor={a.nombre_completo} />
        <Dato etiqueta="Carrera" valor={carrera} />
        <Dato etiqueta="Sexo" valor={a.sexo === 'femenino' ? 'Femenino' : a.sexo === 'masculino' ? 'Masculino' : null} />
        <Dato etiqueta="Fecha de nacimiento" valor={a.fecha_nacimiento} />
        <Dato etiqueta="Teléfono" valor={a.telefono} />
        <Dato etiqueta="Número de seguro social" valor={a.numero_seguro_social} />
        <Dato etiqueta="Correo institucional" valor={a.correo_institucional} />
        <Dato etiqueta="Correo personal" valor={a.correo_personal} />
        <Dato etiqueta="Domicilio" valor={a.domicilio} />
        <Dato etiqueta="Semestre" valor={s.semestre} />
        <Dato etiqueta="Créditos cubiertos" valor={s.creditos_cubiertos} />
        <Dato etiqueta="Créditos complementarios" valor={s.creditos_complementarios} />
        <Dato etiqueta="Horas acreditadas" valor={s.horas_acreditadas} />
        <Dato etiqueta="Solicitud" valor={revision} />
      </div>
    </Panel>
  );
}

// Lo que registra vinculación y que el alumno solo puede consultar.
function DatosAcademicos({ d, I }: { d: DatosAlumno; I: Inicio }) {
  const s = d.servicio ?? {};
  const carrera = I.catalogos.carreras.find((x) => x.id === d.alumno.carrera_id)?.nombre;
  return (
    <Panel titulo="Datos académicos" icono="fa-graduation-cap">
      <p className="nota">Los registra vinculación con tu historial académico. Si falta alguno o hay un error, acude a la oficina.</p>
      <div className="rejilla">
        <Dato etiqueta="Matrícula" valor={d.alumno.numero_control} />
        <Dato etiqueta="Carrera" valor={carrera} />
        <Dato etiqueta="Correo institucional" valor={d.alumno.correo_institucional} />
        <Dato etiqueta="Semestre" valor={s.semestre} />
        <Dato etiqueta="Créditos cubiertos" valor={s.creditos_cubiertos} />
        <Dato etiqueta="Créditos complementarios" valor={s.creditos_complementarios} />
        <Dato etiqueta="Horas acreditadas" valor={s.horas_acreditadas} />
      </div>
    </Panel>
  );
}

function InicioAlumno({ d, I, guia, irA }: { d: DatosAlumno; I: Inicio; guia: { pasos: Paso[] } | null; irA: (v: string) => void }) {
  const periodo = I.catalogos.periodos.find((x) => x.id === d.servicio?.periodo_id)?.nombre;
  const empezado = lleno(d.servicio?.dependencia_id);
  const estado = textoEstado(d);
  const banner = !guia
    ? { titulo: estado.titulo, texto: estado.texto, boton: d.revision?.aceptado === false ? 'Corregir y reenviar' : 'Ver mi trámite' }
    : guia.pasos[0].fase === 2
      ? { titulo: 'Tu solicitud fue aceptada', texto: 'Completa los datos que faltan para descargar los demás formatos.', boton: 'Continuar trámite' }
      : { titulo: 'Empieza con tu trámite de Servicio Social', texto: 'Captura tus datos paso a paso y descarga tu hoja de datos y tu solicitud.', boton: empezado ? 'Continuar trámite' : 'Comenzar trámite' };
  const opciones = [
    { vista: 'vacantes', titulo: 'Vacantes', texto: 'Postúlate a un lugar en una dependencia' },
    { vista: 'tramite', titulo: 'Mi servicio social', texto: '¿Qué datos debo capturar?' },
    { vista: 'formatos', titulo: 'Mis formatos', texto: 'Descarga tus formatos en Word, listos para firmar' },
    { vista: 'datos', titulo: 'Mis datos', texto: 'Completa tus datos personales y consulta los académicos' },
  ];
  return (
    <>
      <section className="top-content-grid">
        <div className="welcome-card">
          <h1>¡Hola, {d.alumno.nombres}!</h1>
          <p>¿En qué te puedo ayudar?</p>
        </div>
        <div className="period-card">
          <span className="period-label">Periodo</span>
          <span className="period-value">{periodo ?? 'Sin elegir'}</span>
        </div>
      </section>
      <section className="middle-content-grid">
        <div className={`service-banner-card estado ${d.revision ? (d.revision.aceptado ? 'aceptada' : 'rechazada') : ''}`}>
          <div className="service-info">
            <h2>{banner.titulo}</h2>
            <p>{banner.texto}</p>
          </div>
          <button className="btn-primary" type="button" onClick={() => irA('tramite')}>{banner.boton} <i className="fa-solid fa-arrow-right" /></button>
        </div>
        <div className="mascot-card">
          <img src="/avatar2.jpeg" alt="Mascota ILAM" className="mascot-img" />
          <span className="mascot-badge">ILAM Asistente</span>
        </div>
      </section>
      <section className="options-section">
        <h3>Accesos frecuentes</h3>
        <div className="options-list">
          {opciones.map((o, i) => (
            <button key={o.vista} type="button" className="option-item" onClick={() => irA(o.vista)}>
              <span className="option-number">{i + 1}.</span>
              <span className="option-text"><strong>{o.titulo}</strong><span>{o.texto}</span></span>
              <i className="fa-solid fa-chevron-right" />
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
