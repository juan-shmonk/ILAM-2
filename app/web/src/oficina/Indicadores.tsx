import { useEffect, useState } from 'react';
import { api, SinSesion } from '../api';
import { useAvisar } from '../aviso';
import { Panel } from '../controles';
import type { Grupo, Indicadores as Datos } from '../tipos';

const porcentaje = (n: number, de: number) => (de ? Math.round((n / de) * 100) : 0);

// Estados de la solicitud: cada uno con su color de estado, su icono y su nombre.
const ESTADOS = [
  { clave: 'aceptadas', nombre: 'Aceptadas', clase: 'aceptada', icono: 'fa-circle-check' },
  { clave: 'en_espera', nombre: 'En espera de revisión', clase: 'espera', icono: 'fa-hourglass-half' },
  { clave: 'rechazadas', nombre: 'Rechazadas', clase: 'rechazada', icono: 'fa-circle-xmark' },
  { clave: 'sin_iniciar', nombre: 'Sin iniciar trámite', clase: 'sin-iniciar', icono: 'fa-circle-pause' },
] as const;

function Tarjeta({ titulo, valor, icono, detalle, alPulsar }: { titulo: string; valor: number | string; icono: string; detalle?: string; alPulsar?: () => void }) {
  const Etiqueta = alPulsar ? 'button' : 'div';
  return (
    <Etiqueta className="indicador" type={alPulsar ? 'button' : undefined} onClick={alPulsar}>
      <i className={`fa-solid ${icono}`} />
      <span className="indicador-valor">{valor}</span>
      <span className="indicador-titulo">{titulo}</span>
      {detalle && <small>{detalle}</small>}
    </Etiqueta>
  );
}

// Barras horizontales de un solo color: la longitud es el número de alumnos.
function Barras({ titulo, icono, grupos, vacio }: { titulo: string; icono: string; grupos: Grupo[]; vacio: string }) {
  const max = Math.max(1, ...grupos.map((g) => g.total));
  return (
    <Panel titulo={titulo} icono={icono}>
      {grupos.length === 0 ? <p className="nota sin-margen">{vacio}</p> : (
        <ul className="barras">
          {grupos.map((g) => (
            <li key={g.nombre} title={`${g.nombre}: ${g.total} alumno${g.total === 1 ? '' : 's'}, ${g.aceptadas} aceptada${g.aceptadas === 1 ? '' : 's'}`}>
              <span className="barra-nombre">{g.nombre}</span>
              <span className="barra-pista"><span className="barra" style={{ width: `${(g.total / max) * 100}%` }} /></span>
              <span className="barra-valor">{g.total}<small> · {g.aceptadas} acept.</small></span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export default function Indicadores({ recargas, irA }: { recargas: number; irA: (vista: string) => void }) {
  const avisar = useAvisar();
  const [d, setD] = useState<Datos | null>(null);

  useEffect(() => {
    api<Datos>('/api/indicadores').then(setD)
      .catch((e) => { if (!(e instanceof SinSesion)) avisar((e as Error).message, 'error'); });
  }, [recargas, avisar]);

  if (!d) return <p className="nota">Cargando indicadores…</p>;
  const t = d.totales;
  const revisadas = t.aceptadas + t.rechazadas;
  return (
    <>
      <section className="indicadores">
        <Tarjeta titulo="Alumnos registrados" valor={t.alumnos} icono="fa-users" alPulsar={() => irA('estudiantes')} />
        <Tarjeta titulo="Por revisar" valor={t.en_espera} icono="fa-hourglass-half" detalle="Capturaron su solicitud y esperan revisión" alPulsar={() => irA('estudiantes')} />
        <Tarjeta titulo="Reenvíos pendientes" valor={d.reenvios.pendientes} icono="fa-rotate"
          detalle={`${d.reenvios.total} reenvío${d.reenvios.total === 1 ? '' : 's'} en total`} alPulsar={() => irA('estudiantes')} />
        <Tarjeta titulo="Lugares en vacantes" valor={`${d.vacantes.ocupados} / ${d.vacantes.lugares}`} icono="fa-briefcase"
          detalle={`${d.vacantes.publicadas} vacante${d.vacantes.publicadas === 1 ? '' : 's'} publicada${d.vacantes.publicadas === 1 ? '' : 's'}`} alPulsar={() => irA('vacantes')} />
        <Tarjeta titulo="Tasa de aceptación" valor={revisadas ? `${porcentaje(t.aceptadas, revisadas)}%` : '—'} icono="fa-chart-simple"
          detalle={`${t.aceptadas} de ${revisadas} solicitudes revisadas`} />
      </section>

      <Panel titulo="Estado de las solicitudes" icono="fa-list-check">
        {t.alumnos === 0 ? <p className="nota sin-margen">Aún no hay alumnos registrados.</p> : (
          <>
            <div className="estado-barra" role="img" aria-label={ESTADOS.map((e) => `${e.nombre}: ${t[e.clave]}`).join(', ')}>
              {ESTADOS.filter((e) => t[e.clave] > 0).map((e) => (
                <span key={e.clave} className={`segmento ${e.clase}`} style={{ flexGrow: t[e.clave] }} title={`${e.nombre}: ${t[e.clave]} (${porcentaje(t[e.clave], t.alumnos)}%)`} />
              ))}
            </div>
            <ul className="estado-leyenda">
              {ESTADOS.map((e) => (
                <li key={e.clave}>
                  <span className={`muestra ${e.clase}`} /><i className={`fa-solid ${e.icono}`} /> {e.nombre}
                  <b>{t[e.clave]}</b><small>{porcentaje(t[e.clave], t.alumnos)}%</small>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>

      <div className="indicadores-grupos">
        <Barras titulo="Alumnos por carrera" icono="fa-graduation-cap" grupos={d.carreras} vacio="Sin alumnos registrados." />
        <Barras titulo="Alumnos por dependencia" icono="fa-building" grupos={d.dependencias} vacio="Ningún alumno ha elegido dependencia." />
        <Barras titulo="Alumnos por periodo" icono="fa-calendar" grupos={d.periodos} vacio="Ningún alumno ha elegido periodo." />
        <Barras titulo="Alumnos por modalidad" icono="fa-shuffle" grupos={d.modalidades} vacio="Ningún alumno ha elegido modalidad." />
        <Barras titulo="Tipos de programa" icono="fa-tags" grupos={d.tipos_programa} vacio="Ningún alumno ha marcado tipo de programa." />
      </div>
    </>
  );
}
