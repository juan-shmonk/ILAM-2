export class SinSesion extends Error {}

let alPerderSesion = () => {};
export const cuandoSePierdaLaSesion = (fn: () => void) => { alPerderSesion = fn; };

export async function api<T = unknown>(ruta: string, metodo = 'GET', cuerpo?: unknown): Promise<T> {
  const r = await fetch(ruta, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const d = await r.json();
  if (r.status === 401 && ruta !== '/api/sesion') {
    alPerderSesion();
    throw new SinSesion(d.error);
  }
  if (!r.ok) throw new Error(d.error || 'Error');
  return d as T;
}

// Descarga el .docx; si faltan datos devuelve la lista de lo que falta.
export async function descargarFormato(alumnoId: number, clave: string): Promise<{ faltantes?: string[] }> {
  const r = await fetch(`/api/alumnos/${alumnoId}/formatos/${clave}`);
  if (r.status === 401) {
    alPerderSesion();
    throw new SinSesion();
  }
  if (r.status === 422) return r.json();
  if (!r.ok) throw new Error('No se pudo generar el documento.');
  const nombre = r.headers.get('Content-Disposition')?.match(/filename="(.+)"/)?.[1] ?? `${clave}.docx`;
  const url = URL.createObjectURL(await r.blob());
  Object.assign(document.createElement('a'), { href: url, download: nombre }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return {};
}

// Los <select> de sí/no guardan 'true'/'false'; el servidor espera booleanos.
export const aBooleanos = (obj: Record<string, string | boolean>) =>
  Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v === 'true' ? true : v === 'false' ? false : v]));

// Convierte un registro de la base en valores para los campos del formulario.
export const aTexto = (obj: Record<string, unknown> | null | undefined, campos: string[]) =>
  Object.fromEntries(campos.map((c) => [c, obj?.[c] === null || obj?.[c] === undefined ? '' : String(obj[c])]));

// Genera el formato sin descargarlo; con la captura en pantalla muestra lo que aún no se guarda.
export async function vistaPrevia(alumnoId: number, clave: string, captura?: unknown): Promise<{ blob: Blob; faltantes: string[] }> {
  const r = await fetch(`/api/alumnos/${alumnoId}/formatos/${clave}/vista-previa`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ captura }),
  });
  if (r.status === 401) {
    alPerderSesion();
    throw new SinSesion();
  }
  if (!r.ok) throw new Error('No se pudo generar la vista previa.');
  return { blob: await r.blob(), faltantes: JSON.parse(decodeURIComponent(r.headers.get('X-Faltantes') ?? '%5B%5D')) };
}
