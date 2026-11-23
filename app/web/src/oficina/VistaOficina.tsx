import { useCallback, useEffect, useState } from 'react';
import { api, SinSesion } from '../api';
import { useAvisar } from '../aviso';
import type { Inicio } from '../tipos';
import Catalogos from './Catalogos';
import Estudiantes from './Estudiantes';
import Indicadores from './Indicadores';
import Vacantes from './Vacantes';

interface Props {
  vista: string;
  recargas: number;
  abrirAlumno: number | null;
  alAbrirAlumno: () => void;
  // Lleva a Estudiantes con ese alumno abierto.
  alAbrirOtro: (id: number) => void;
  alCambiarRevision: () => void;
  irA: (vista: string) => void;
}

export default function VistaOficina({ vista, recargas, abrirAlumno, alAbrirAlumno, alAbrirOtro, alCambiarRevision, irA }: Props) {
  const avisar = useAvisar();
  const [I, setI] = useState<Inicio | null>(null);

  const recargar = useCallback(async () => {
    try { setI(await api<Inicio>('/api/inicio')); }
    catch (e) { if (!(e instanceof SinSesion)) avisar((e as Error).message, 'error'); }
  }, [avisar]);

  // También recarga cuando la campana detecta un reenvío nuevo.
  useEffect(() => { recargar(); }, [recargar, recargas]);

  if (!I) return <p className="nota">Cargando…</p>;
  const alumnos = I.alumnos ?? [];
  const reenviadas = alumnos.filter((a) => a.reenviada).length;
  return (
    <>
      <section className={`top-content-grid ${vista === 'panel' ? 'una-columna' : ''}`}>
        <div className="welcome-card">
          <h1>Oficina de vinculación</h1>
          <p>{{ panel: 'Así va el servicio social de tus alumnos.', estudiantes: 'Registra a los estudiantes y revisa sus solicitudes.', vacantes: 'Publica los lugares que ofrece cada dependencia.' }[vista] ?? 'Mantén al día los catálogos que usan los formatos.'}</p>
        </div>
        {vista !== 'panel' && <div className="period-card">
          <span className="period-label">Solicitudes en espera</span>
          <span className="period-value">{alumnos.filter((a) => a.aceptado === null).length} de {alumnos.length}</span>
          {reenviadas > 0 && <span className="etiqueta reenviada separado">{reenviadas} reenviada{reenviadas > 1 ? 's' : ''}</span>}
        </div>}
      </section>
      {vista === 'panel' ? <Indicadores recargas={recargas} irA={irA} />
        : vista === 'catalogos' ? <Catalogos I={I} recargar={recargar} />
        : vista === 'vacantes' ? <Vacantes I={I} alAbrirAlumno={alAbrirOtro} />
        : <Estudiantes I={I} recargar={async () => { await recargar(); alCambiarRevision(); }} abrirAlumno={abrirAlumno} alAbrirAlumno={alAbrirAlumno} />}
    </>
  );
}
