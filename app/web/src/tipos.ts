// Forma de los datos que devuelve server.js.
export type Sesion = { rol: null } | { rol: 'oficina' } | { rol: 'alumno'; id: number };

export interface Fila {
  id: number;
  nombre: string;
  [campo: string]: unknown;
}

export interface Formato {
  clave: string;
  nombre: string;
}

export interface CampoCatalogo {
  c: string;
  e: string;
  req?: boolean;
  t?: 'number' | 'area' | 'ref' | 'solo_lectura';
  ref?: string;
  def?: string | number;
}

export interface DefinicionCatalogo {
  titulo: string;
  nota?: string;
  campos: CampoCatalogo[];
}

export interface ResumenAlumno {
  id: number;
  numero_control: string;
  nombre_completo: string;
  carrera: string;
  aceptado: boolean | null;
  reenviada: boolean;
  dependencia: string | null;
  // Ya eligió vacante o dependencia.
  iniciado: boolean;
}

// Un alumno rechazado que corrigió y reenvió su solicitud.
export interface Notificacion {
  id: number;
  enviado_en: string;
  motivo_rechazo: string;
  alumno_id: number;
  numero_control: string;
  nombre_completo: string;
  // Cuántos datos corrigió; null si el rechazo es anterior al registro de cambios.
  cambios: number | null;
}

export interface Cambio {
  campo: string;
  antes: string | null;
  despues: string | null;
}

export interface Grupo {
  nombre: string;
  total: number;
  aceptadas: number;
}

export interface Indicadores {
  totales: { alumnos: number; sin_iniciar: number; en_espera: number; aceptadas: number; rechazadas: number };
  reenvios: { total: number; pendientes: number; alumnos: number };
  vacantes: { publicadas: number; lugares: number; ocupados: number };
  carreras: Grupo[];
  dependencias: Grupo[];
  periodos: Grupo[];
  modalidades: Grupo[];
  tipos_programa: Grupo[];
}

export interface Reenvio {
  id: number;
  enviado_en: string;
  motivo_rechazo: string;
  observaciones_rechazo: string | null;
  visto_en: string | null;
  cambios: Cambio[] | null;
}

export interface Inicio {
  formatos: Formato[];
  catalogos: Record<string, Fila[]>;
  alumnos?: ResumenAlumno[];
  definiciones?: Record<string, DefinicionCatalogo>;
}

export type Registro = Record<string, string | number | boolean | null>;

export interface Revision {
  aceptado: boolean;
  motivo: string | null;
  observaciones: string | null;
}

export interface DatoSolicitud {
  campo: string;
  valor: string | null;
}

export interface DatosAlumno {
  alumno: Registro & { id: number; numero_control: string; nombre_completo: string; nombres: string };
  servicio: Registro | null;
  tipos_programa: number[];
  tipos_actividad: { id: number; detalle: string | null }[];
  actividades: string[];
  expediente: number[];
  revision: Revision | null;
  reenvios: Reenvio[];
  solicitud?: DatoSolicitud[];
  postulacion: Postulacion | null;
}

// Lo que el alumno captura y envía a PUT /api/mi-servicio.
export interface Captura {
  // Datos personales; el servidor los ignora si la solicitud ya fue aceptada.
  alumno?: Record<string, string>;
  servicio: Record<string, string | boolean>;
  actividades: string[];
  tipos_programa: number[];
  tipos_actividad: { id: number; detalle: string }[];
  expediente: number[];
}

export interface Postulante {
  id: number;
  vacante_id: number;
  postulado_en: string;
  alumno_id: number;
  numero_control: string;
  nombre_completo: string;
}

export interface Vacante {
  id: number;
  dependencia_id: number;
  puesto: string;
  programa: string | null;
  descripcion: string | null;
  carrera_id: number | null;
  cantidad: number;
  periodo_id: number | null;
  activo: boolean;
  ocupadas: number;
  dependencia: string;
  titular: string;
  titular_puesto: string | null;
  domicilio: string | null;
  carrera: string | null;
  periodo: string | null;
  // Solo para el alumno: si su carrera puede postularse.
  apta?: boolean;
  // Solo para la oficina.
  postulantes?: Postulante[];
}

// La vacante en la que está el alumno.
export interface Postulacion {
  id: number;
  postulado_en: string;
  vacante_id: number;
  puesto: string;
  programa: string | null;
  dependencia: string;
}
