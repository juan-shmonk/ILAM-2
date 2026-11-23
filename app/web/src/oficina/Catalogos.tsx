import { useRef, useState, type FormEvent } from 'react';
import { api, SinSesion } from '../api';
import { useAvisar } from '../aviso';
import { Campo, Lista, Panel } from '../controles';
import type { CampoCatalogo, DefinicionCatalogo, Fila, Inicio } from '../tipos';

export default function Catalogos({ I, recargar }: { I: Inicio; recargar: () => Promise<void> }) {
  return <>{Object.entries(I.definiciones ?? {}).map(([tabla, def]) => <PanelCatalogo key={tabla} tabla={tabla} def={def} I={I} recargar={recargar} />)}</>;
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
    <Panel titulo={def.titulo} icono="fa-table-list">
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
