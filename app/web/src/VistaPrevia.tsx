import { renderAsync } from 'docx-preview';
import { useEffect, useRef, useState } from 'react';
import { SinSesion, vistaPrevia } from './api';
import type { Captura, Formato } from './tipos';

const ANCHO_HOJA = 850;

interface Props {
  alumnoId: number;
  formatos: Formato[];
  clave: string;
  alCambiarClave: (clave: string) => void;
  // Lo que el alumno tiene en pantalla; sin ella se usan los datos guardados.
  captura?: Captura;
  alCerrar: () => void;
}

// Muestra el formato de Word tal como se generaría, y se actualiza mientras el alumno escribe.
export default function VistaPrevia({ alumnoId, formatos, clave, alCambiarClave, captura, alCerrar }: Props) {
  const hoja = useRef<HTMLDivElement>(null);
  const [faltantes, setFaltantes] = useState<string[]>([]);
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error'>('cargando');
  const datos = JSON.stringify(captura ?? null);

  useEffect(() => {
    let vigente = true;
    setEstado('cargando');
    // Espera a que el alumno deje de escribir para no generar un documento por cada tecla.
    const reloj = window.setTimeout(async () => {
      try {
        const r = await vistaPrevia(alumnoId, clave, JSON.parse(datos) ?? undefined);
        if (!vigente || !hoja.current) return;
        await renderAsync(r.blob, hoja.current, undefined, { inWrapper: true, ignoreLastRenderedPageBreak: true, breakPages: true });
        if (!vigente) return;
        setFaltantes(r.faltantes);
        setEstado('listo');
      } catch (e) {
        if (vigente && !(e instanceof SinSesion)) setEstado('error');
      }
    }, 600);
    return () => { vigente = false; clearTimeout(reloj); };
  }, [alumnoId, clave, datos]);

  // Reduce la hoja para que quepa completa en el ancho del panel.
  useEffect(() => {
    const el = hoja.current;
    if (!el) return;
    const ajustar = () => el.style.setProperty('--escala', String(Math.min(1, el.clientWidth / ANCHO_HOJA)));
    const observador = new ResizeObserver(ajustar);
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar(); };
    document.body.classList.add('con-vista-previa');
    window.addEventListener('keydown', tecla);
    return () => { document.body.classList.remove('con-vista-previa'); window.removeEventListener('keydown', tecla); };
  }, [alCerrar]);

  return (
    <aside className="vista-previa" aria-label="Vista previa del formato">
      <div className="vista-previa-encabezado">
        <i className="fa-solid fa-eye" />
        <select value={clave} onChange={(e) => alCambiarClave(e.target.value)} aria-label="Formato">
          {formatos.map((f) => <option key={f.clave} value={f.clave}>{f.nombre}</option>)}
        </select>
        <span className={`vista-previa-estado ${estado}`}>
          {estado === 'cargando' ? 'Actualizando…' : estado === 'error' ? 'No se pudo generar' : captura ? 'En tiempo real' : 'Datos guardados'}
        </span>
        <button type="button" className="icon-btn" aria-label="Cerrar vista previa" onClick={alCerrar}><i className="fa-solid fa-xmark" /></button>
      </div>
      {faltantes.length > 0 && (
        <details className="vista-previa-faltantes">
          <summary><i className="fa-solid fa-triangle-exclamation" /> Faltan {faltantes.length} dato{faltantes.length > 1 ? 's' : ''} para poder descargarlo</summary>
          <ul>{faltantes.map((x) => <li key={x}>{x}</li>)}</ul>
        </details>
      )}
      <div className="vista-previa-hoja" ref={hoja} />
    </aside>
  );
}
