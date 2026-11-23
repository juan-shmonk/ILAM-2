import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fortawesome/fontawesome-free/css/all.min.css';
import './estilos.css';
import App from './App';
import { ProveedorAviso } from './aviso';

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <ProveedorAviso>
      <App />
    </ProveedorAviso>
  </StrictMode>,
);
