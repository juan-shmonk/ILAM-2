import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

type Tipo = 'ok' | 'error' | 'info';
const Contexto = createContext<(texto: string, tipo?: Tipo) => void>(() => {});

export const useAvisar = () => useContext(Contexto);

export function ProveedorAviso({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<{ texto: string; tipo: Tipo } | null>(null);
  const reloj = useRef<number>();
  const avisar = useCallback((texto: string, tipo: Tipo = 'ok') => {
    setAviso({ texto, tipo });
    clearTimeout(reloj.current);
    reloj.current = window.setTimeout(() => setAviso(null), { ok: 3000, error: 7000, info: 8000 }[tipo]);
  }, []);
  return (
    <Contexto.Provider value={avisar}>
      {children}
      <div id="aviso" role="status" className={aviso?.tipo ?? ''}>
        {aviso && <i className={`fa-solid ${{ ok: 'fa-circle-check', error: 'fa-circle-exclamation', info: 'fa-bell' }[aviso.tipo]}`} />}
        <span>{aviso?.texto}</span>
      </div>
    </Contexto.Provider>
  );
}
