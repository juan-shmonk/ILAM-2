import type { ReactNode } from 'react';
import type { Fila } from './tipos';

export function Panel({ titulo, icono, children, className = '' }: { titulo: string; icono?: string; children?: ReactNode; className?: string }) {
  return (
    <section className={`panel ${className}`}>
      <h2>{icono && <i className={`fa-solid ${icono}`} />} {titulo}</h2>
      {children}
    </section>
  );
}

interface CampoProps {
  etiqueta: string;
  valor: string;
  alCambiar: (v: string) => void;
  tipo?: 'text' | 'tel' | 'email' | 'date' | 'number' | 'area';
  max?: number;
  req?: boolean;
  pista?: string;
  ancho?: boolean;
}

export function Campo({ etiqueta, valor, alCambiar, tipo = 'text', max, req, pista, ancho }: CampoProps) {
  return (
    <label className={ancho ? 'ancho' : ''}>
      {etiqueta}
      {tipo === 'area'
        ? <textarea value={valor} maxLength={max} onChange={(e) => alCambiar(e.target.value)} />
        : <input type={tipo} value={valor} maxLength={max} required={req} placeholder={pista} onChange={(e) => alCambiar(e.target.value)} />}
    </label>
  );
}

export function Lista({ etiqueta, valor, alCambiar, items, req, texto = (x) => x.nombre }:
  { etiqueta: string; valor: string; alCambiar: (v: string) => void; items: Fila[]; req?: boolean; texto?: (x: Fila) => string }) {
  return (
    <label>
      {etiqueta}
      <select value={valor} required={req} onChange={(e) => alCambiar(e.target.value)}>
        <option value="">Selecciona…</option>
        {items.map((x) => <option key={x.id} value={x.id}>{texto(x)}</option>)}
      </select>
    </label>
  );
}

export function Opciones({ etiqueta, valor, alCambiar, opciones }:
  { etiqueta: string; valor: string; alCambiar: (v: string) => void; opciones: [string, string][] }) {
  return (
    <label>
      {etiqueta}
      <select value={valor} onChange={(e) => alCambiar(e.target.value)}>
        <option value="">Selecciona…</option>
        {opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
}

export const SiNo = (p: { etiqueta: string; valor: string; alCambiar: (v: string) => void }) =>
  <Opciones {...p} opciones={[['true', 'Sí'], ['false', 'No']]} />;

export function Marcas({ items, marcados, alCambiar }: { items: Fila[]; marcados: number[]; alCambiar: (ids: number[]) => void }) {
  return (
    <div className="marcas">
      {items.map((x) => (
        <label key={x.id}>
          <input type="checkbox" checked={marcados.includes(x.id)}
            onChange={(e) => alCambiar(e.target.checked ? [...marcados, x.id] : marcados.filter((m) => m !== x.id))} />
          {x.nombre}
        </label>
      ))}
    </div>
  );
}

export const Dato = ({ etiqueta, valor }: { etiqueta: string; valor: unknown }) => (
  <div className="dato">{etiqueta}<b>{valor === null || valor === undefined || valor === '' ? '—' : String(valor)}</b></div>
);
