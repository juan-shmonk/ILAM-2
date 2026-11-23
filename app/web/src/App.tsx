import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api, cuandoSePierdaLaSesion } from './api';
import { useAvisar } from './aviso';
import type { Fila, Sesion } from './tipos';
import VistaAlumno from './alumno/VistaAlumno';
import VistaOficina from './oficina/VistaOficina';
import { Campana, useNotificaciones } from './oficina/notificaciones';

export interface Opcion { id: string; titulo: string; icono: string }

const MENU_ALUMNO: Opcion[] = [
  { id: 'inicio', titulo: 'Inicio', icono: 'fa-house' },
  { id: 'vacantes', titulo: 'Vacantes', icono: 'fa-briefcase' },
  { id: 'tramite', titulo: 'Mi servicio social', icono: 'fa-file-signature' },
  { id: 'formatos', titulo: 'Mis formatos', icono: 'fa-folder-open' },
  { id: 'datos', titulo: 'Mis datos', icono: 'fa-id-card' },
];
const MENU_OFICINA: Opcion[] = [
  { id: 'panel', titulo: 'Panel', icono: 'fa-chart-pie' },
  { id: 'estudiantes', titulo: 'Estudiantes', icono: 'fa-user-graduate' },
  { id: 'vacantes', titulo: 'Vacantes', icono: 'fa-briefcase' },
  { id: 'catalogos', titulo: 'Catálogos', icono: 'fa-book-bookmark' },
];

export default function App() {
  const [sesion, setSesion] = useState<Sesion | undefined>();
  const [vista, setVista] = useState('');
  const [nombre, setNombre] = useState('');
  const avisar = useAvisar();

  const entrar = (s: Sesion) => {
    setSesion(s);
    setVista(s.rol === 'alumno' ? 'inicio' : 'panel');
    setNombre(s.rol === 'oficina' ? 'Oficina de vinculación' : '');
  };

  useEffect(() => {
    cuandoSePierdaLaSesion(() => setSesion({ rol: null }));
    api<Sesion>('/api/sesion').then(entrar).catch((e) => { setSesion({ rol: null }); avisar(e.message, 'error'); });
  }, [avisar]);

  // Vinculación: la campana avisa de reenvíos; al abrir uno se edita ese alumno.
  const [recargas, setRecargas] = useState(0);
  const [abrirAlumno, setAbrirAlumno] = useState<number | null>(null);
  const avisos = useNotificaciones(sesion?.rol === 'oficina', () => setRecargas((n) => n + 1));

  const salir = async () => {
    await api('/api/sesion', 'DELETE').catch(() => {});
    setSesion({ rol: null });
  };

  if (!sesion) return null;
  if (!sesion.rol) return <Login alEntrar={entrar} />;

  const menu = sesion.rol === 'alumno' ? MENU_ALUMNO : MENU_OFICINA;
  const campana = sesion.rol === 'oficina' && (
    <Campana lista={avisos.lista} marcarVista={avisos.marcarVista} alAbrir={(id) => { setVista('estudiantes'); setAbrirAlumno(id); }} />
  );
  return (
    <Marco menu={menu} vista={vista} irA={setVista} nombre={nombre} rol={sesion.rol === 'alumno' ? 'Estudiante' : 'Vinculación'} alSalir={salir} acciones={campana}>
      {sesion.rol === 'alumno'
        ? <VistaAlumno id={sesion.id} vista={vista} irA={setVista} alNombre={setNombre} />
        : <VistaOficina vista={vista} recargas={recargas} abrirAlumno={abrirAlumno} alAbrirAlumno={() => setAbrirAlumno(null)} irA={setVista}
            alAbrirOtro={(id) => { setVista('estudiantes'); setAbrirAlumno(id); }}
            alCambiarRevision={avisos.refrescar} />}
    </Marco>
  );
}

function Login({ alEntrar }: { alEntrar: (s: Sesion) => void }) {
  const [usuario, setUsuario] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [registro, setRegistro] = useState(false);
  const avisar = useAvisar();
  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    try {
      alEntrar(await api<Sesion>('/api/sesion', 'POST', { usuario, contrasena }));
    } catch (e) { avisar((e as Error).message, 'error'); }
  };
  return (
    <div className="login">
      <div className={`login-tarjeta ${registro ? 'amplia' : ''}`}>
        <div className="login-encabezado">
          <img src="/avatar2.jpeg" alt="" className="mascot-img" />
          <span className="uni-name">TecNM Cancún</span>
          <h1>Servicio Social</h1>
          <p>{registro ? 'Crea tu cuenta de estudiante para iniciar tu trámite.' : 'Inicia sesión para continuar con tu trámite.'}</p>
        </div>
        {registro ? <Registro alEntrar={alEntrar} alVolver={() => setRegistro(false)} /> : (
          <form onSubmit={enviar}>
            <label>Matrícula
              <input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="username" required placeholder="Ej. 22530305" />
            </label>
            <label>Contraseña
              <input value={contrasena} onChange={(e) => setContrasena(e.target.value)} type="password" autoComplete="current-password" required />
            </label>
            <button className="btn-primary ancho-total" type="submit">Entrar <i className="fa-solid fa-arrow-right" /></button>
            <p className="login-cambio">¿Eres estudiante y no tienes cuenta?
              <button type="button" className="enlace" onClick={() => setRegistro(true)}>Regístrate</button>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

const REGISTRO_VACIO = { numero_control: '', nombres: '', apellido_paterno: '', apellido_materno: '', carrera_id: '', telefono: '',
  correo_institucional: '', contrasena: '', confirmacion: '' };

// El alumno crea su cuenta con su propia contraseña; al terminar entra directamente.
function Registro({ alEntrar, alVolver }: { alEntrar: (s: Sesion) => void; alVolver: () => void }) {
  const avisar = useAvisar();
  const [v, setV] = useState(REGISTRO_VACIO);
  const [carreras, setCarreras] = useState<Fila[]>([]);
  useEffect(() => {
    api<{ carreras: Fila[] }>('/api/registro').then((r) => setCarreras(r.carreras)).catch((e) => avisar((e as Error).message, 'error'));
  }, [avisar]);
  const campo = (k: keyof typeof REGISTRO_VACIO) => ({ value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) });

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    if (v.contrasena !== v.confirmacion) return avisar('Las contraseñas no coinciden.', 'error');
    const { confirmacion: _, ...datos } = v;
    try {
      const sesion = await api<Sesion>('/api/registro', 'POST', datos);
      avisar('Cuenta creada. ¡Bienvenido!');
      alEntrar(sesion);
    } catch (e) { avisar((e as Error).message, 'error'); }
  }

  return (
    <form onSubmit={enviar} className="registro">
      <label>Matrícula<input {...campo('numero_control')} required maxLength={8} pattern="[0-9]{2}53[0-9]{4}" title="Ocho dígitos, ej. 22530305" placeholder="Ej. 22530305" autoComplete="username" /></label>
      <label>Carrera
        <select {...campo('carrera_id')} required>
          <option value="">Selecciona…</option>
          {carreras.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </label>
      <label>Nombre(s)<input {...campo('nombres')} required autoComplete="given-name" /></label>
      <label>Apellido paterno<input {...campo('apellido_paterno')} required /></label>
      <label>Apellido materno<input {...campo('apellido_materno')} /></label>
      <label>Teléfono (10 dígitos)<input {...campo('telefono')} type="tel" maxLength={10} pattern="[0-9]{10}" title="10 dígitos" /></label>
      <label className="ancho">Correo institucional<input {...campo('correo_institucional')} type="email" required autoComplete="email" /></label>
      <label>Contraseña (mínimo 8)<input {...campo('contrasena')} type="password" required minLength={8} autoComplete="new-password" /></label>
      <label>Repite la contraseña<input {...campo('confirmacion')} type="password" required minLength={8} autoComplete="new-password" /></label>
      <button className="btn-primary ancho-total ancho" type="submit">Crear mi cuenta <i className="fa-solid fa-user-plus" /></button>
      <p className="login-cambio ancho">¿Ya tienes cuenta?<button type="button" className="enlace" onClick={alVolver}>Inicia sesión</button></p>
    </form>
  );
}

const iniciales = (nombre: string) => nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

interface MarcoProps {
  menu: Opcion[];
  vista: string;
  irA: (v: string) => void;
  nombre: string;
  rol: string;
  alSalir: () => void;
  acciones?: ReactNode;
  children: ReactNode;
}

function Marco({ menu, vista, irA, nombre, rol, alSalir, acciones, children }: MarcoProps) {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [perfilAbierto, setPerfilAbierto] = useState(false);
  const actual = menu.find((m) => m.id === vista);

  useEffect(() => {
    const cerrar = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenuAbierto(false); setPerfilAbierto(false); } };
    window.addEventListener('keydown', cerrar);
    return () => window.removeEventListener('keydown', cerrar);
  }, []);

  useEffect(() => { window.scrollTo(0, 0); }, [vista]);

  const elegir = (id: string) => {
    irA(id);
    setMenuAbierto(false);
  };

  return (
    <>
      <div className={`sidebar-overlay ${menuAbierto ? 'active' : ''}`} onClick={() => setMenuAbierto(false)} />
      <aside className={`sidebar ${menuAbierto ? 'active' : ''}`} aria-hidden={!menuAbierto}>
        <div className="sidebar-header">
          <h3>Menú principal</h3>
          <button className="close-btn" onClick={() => setMenuAbierto(false)} aria-label="Cerrar menú">
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
        <nav className="sidebar-nav">
          <ul>
            {menu.map((m) => (
              <li key={m.id} className={m.id === vista ? 'active' : ''}>
                <a href="#" onClick={(e) => { e.preventDefault(); elegir(m.id); }}><i className={`fa-solid ${m.icono}`} /> {m.titulo}</a>
              </li>
            ))}
            <li className="sidebar-divider" />
            <li><a href="#" onClick={(e) => { e.preventDefault(); alSalir(); }}><i className="fa-solid fa-right-from-bracket" /> Cerrar sesión</a></li>
          </ul>
        </nav>
        <div className="sidebar-footer">
          <img src="/avatar.jpeg" alt="Asistente ILAM" className="sidebar-avatar" />
          <div className="sidebar-footer-info">
            <span className="footer-title">Asistente ILAM</span>
            <span className="footer-subtitle">¡Hola! ¿En qué te ayudo?</span>
          </div>
        </div>
      </aside>

      <header className="navbar">
        <div className="navbar-left">
          <button className="menu-toggle-btn" onClick={() => setMenuAbierto(true)} aria-label="Abrir menú">
            <i className="fa-solid fa-bars" />
          </button>
          <span className="uni-name">TecNM Cancún</span>
          <div className="breadcrumb">
            <span className="path-main">Servicio Social</span>
            <span className="separator">/</span>
            <span className="path-current">{actual?.titulo}</span>
          </div>
        </div>
        <div className="navbar-right">
          {acciones}
          <div className={`profile-dropdown ${perfilAbierto ? 'abierto' : ''}`} onMouseLeave={() => setPerfilAbierto(false)}>
            <button className="profile-trigger" onClick={() => setPerfilAbierto(!perfilAbierto)} aria-expanded={perfilAbierto}>
              <span className="profile-img">{iniciales(nombre) || <i className="fa-regular fa-user" />}</span>
              <span className="profile-info">
                <span className="profile-name">{nombre}</span>
                <span className="profile-role">{rol}</span>
              </span>
              <i className="fa-solid fa-chevron-down dropdown-arrow" />
            </button>
            <ul className="dropdown-menu">
              {menu.filter((m) => m.id !== 'inicio').map((m) => (
                <li key={m.id}><a href="#" onClick={(e) => { e.preventDefault(); setPerfilAbierto(false); elegir(m.id); }}><i className={`fa-solid ${m.icono}`} /> {m.titulo}</a></li>
              ))}
              <li className="divider" />
              <li><a href="#" className="logout" onClick={(e) => { e.preventDefault(); alSalir(); }}><i className="fa-solid fa-right-from-bracket" /> Cerrar sesión</a></li>
            </ul>
          </div>
        </div>
      </header>

      <main className="main-container">{children}</main>
    </>
  );
}
