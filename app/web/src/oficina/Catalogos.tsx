import { useRef, useState, type FormEvent } from 'react';
import { api, SinSesion } from '../api';
import { useAvisar } from '../aviso';
import { Campo, Lista, Panel } from '../controles';
import type { CampoCatalogo, DefinicionCatalogo, Fila, Inicio } from '../tipos';

// Icono y descripción de cada tarjeta; un catálogo nuevo usa los de respaldo.
const PRESENTACION: Record<string, { icono: string; texto: string }> = {
  carreras: { icono: 'fa-graduation-cap', texto: 'Carreras y créditos que piden para iniciar el servicio.' },
  periodos: { icono: 'fa-calendar-days', texto: 'Periodos en los que los alumnos pueden hacer su servicio.' },
  dependencias: { icono: 'fa-building', texto: 'Instituciones con su titular, puesto y ubicación.' },
  titulares_oficina_servicio_social: { icono: 'fa-user-tie', texto: 'Persona que firma las cartas de asignación.' },
};
const presentacion = (tabla: string) => PRESENTACION[tabla] ?? { icono: 'fa-table-list', texto: '' };

// Los catálogos se muestran como tarjetas; al abrir uno, una barra permite saltar a los demás sin volver.
export default function Catalogos({ I, recargar }: { I: Inicio; recargar: () => Promise<void> }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const definiciones = Object.entries(I.definiciones ?? {});
  const abrir = (tabla: string | null) => { setAbierto(tabla); window.scrollTo(0, 0); };
  const def = abierto ? I.definiciones?.[abierto] : undefined;

  if (abierto && def) {
    return (
      <>
        <nav className="catalogos-barra" aria-label="Catálogos">
          <button type="button" className="chip" onClick={() => abrir(null)}><i className="fa-solid fa-grip" /> Todos</button>
          {definiciones.map(([tabla, d]) => (
            <button key={tabla} type="button" className={`chip ${tabla === abierto ? 'activo' : ''}`} aria-current={tabla === abierto ? 'page' : undefined}
              onClick={() => abrir(tabla)}>
              <i className={`fa-solid ${presentacion(tabla).icono}`} /> {d.titulo}
            </button>
          ))}
        </nav>
        <PanelCatalogo key={abierto} tabla={abierto} def={def} I={I} recargar={recargar} />
      </>
    );
  }

  return (
    <section className="catalogos-tarjetas">
      {definiciones.map(([tabla, d]) => {
        const filas = I.catalogos[tabla] ?? [];
        const activo = tabla === 'titulares_oficina_servicio_social' ? filas.find((f) => f.activo) : undefined;
        const muestra = filas.slice(0, 3).map((f) => f.nombre).join(' · ');
        return (
          <button key={tabla} type="button" className="catalogo-tarjeta" onClick={() => abrir(tabla)}>
            <span className="catalogo-icono"><i className={`fa-solid ${presentacion(tabla).icono}`} /></span>
            <span className="catalogo-cuerpo">
              <strong>{d.titulo}</strong>
              <span className="catalogo-texto">{presentacion(tabla).texto}</span>
              <span className="catalogo-muestra">
                {filas.length === 0 ? 'Sin registros todavía' : activo ? `Activo: ${activo.nombre}` : `${muestra}${filas.length > 3 ? ` y ${filas.length - 3} más` : ''}`}
              </span>
            </span>
            <span className="catalogo-cuenta">{filas.length}<small>registro{filas.length === 1 ? '' : 's'}</small></span>
          </button>
        );
      })}
    </section>
  );
}

interface Props { tabla: string; def: DefinicionCatalogo; I: Inicio; recargar: () => Promise<void> }

function PanelCatalogo({ tabla, def, I, recargar }: Props) {
  const avisar = useAvisar();
  const editables = def.campos.filter((c) => c.t !== 'solo_lectura');
  const inicial = () => Object.fromEntries(editables.map((c) => [c.c, c.def === undefined ? '' : String(c.def)]));
  const [editando, setEditando] = useState<number | null>(null);
  const [v, setV] = useState<Record<string, string>>(inicial);
  const formRef = useRef<HTMLFormElement>(null);
  const filas = I.catalogos[tabla] ?? [];

  const limpiar = () => { setEditando(null); setV(inicial()); };
  const fallo = (e: unknown) => { if (!(e instanceof SinSesion)) avisar((e as Error).message, 'error'); };

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    try {
      await api(`/api/catalogo/${tabla}${editando ? `/${editando}` : ''}`, editando ? 'PUT' : 'POST', v);
      limpiar();
      await recargar();
      avisar('Guardado.');
    } catch (e) { fallo(e); }
  }

  async function eliminar(id: number) {
    if (!confirm(`¿Eliminar este registro de ${def.titulo}?`)) return;
    try {
      await api(`/api/catalogo/${tabla}/${id}`, 'DELETE');
      if (editando === id) limpiar();
      await recargar();
      avisar('Eliminado.');
    } catch (e) { fallo(e); }
  }

  const texto = (c: CampoCatalogo, f: Fila) => {
    if (c.t === 'ref') return I.catalogos[c.ref!]?.find((x) => x.id === f[c.c])?.nombre ?? '';
    if (c.t === 'solo_lectura') return f[c.c] ? 'Sí' : 'No';
    return String(f[c.c] ?? '');
  };

  return (
    <Panel titulo={def.titulo} icono={presentacion(tabla).icono}>
      {def.nota && <p className="nota">{def.nota}</p>}
      <form ref={formRef} className="rejilla" onSubmit={guardar}>
        {editables.map((c) => {
          const props = { etiqueta: c.e, valor: v[c.c], alCambiar: (x: string) => setV({ ...v, [c.c]: x }), req: c.req };
          if (c.t === 'ref') return <Lista key={c.c} items={I.catalogos[c.ref!] ?? []} {...props} />;
          return <Campo key={c.c} tipo={c.t === 'area' ? 'area' : c.t === 'number' ? 'number' : 'text'} ancho={c.t === 'area'} {...props} />;
        })}
        <div className="fila ancho">
          <button className="btn-primary" type="submit">{editando ? 'Guardar cambios' : 'Agregar'}</button>
          {editando && <button className="accion sec" type="button" onClick={limpiar}>Cancelar</button>}
        </div>
      </form>
      {filas.length === 0 ? <p className="nota separado">Sin registros todavía.</p> : (
        <div className="tablaEnvuelta">
          <table>
            <thead><tr>{def.campos.map((c) => <th key={c.c}>{c.e}</th>)}<th /></tr></thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id}>
                  {def.campos.map((c) => <td key={c.c}>{texto(c, f)}</td>)}
                  <td>
                    <div className="fila sin-margen nowrap">
                      <button className="accion sec" type="button" onClick={() => {
                        setEditando(f.id);
                        setV(Object.fromEntries(editables.map((c) => [c.c, f[c.c] === null || f[c.c] === undefined ? '' : String(f[c.c])])));
                        formRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                      }}>Editar</button>
                      <button className="accion peligro" type="button" onClick={() => eliminar(f.id)}>Eliminar</button>
                    </div>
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
