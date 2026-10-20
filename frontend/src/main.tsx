import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { AppProviders } from './app/providers';
import { registerServiceWorker } from './lib/pwa/serviceWorker';
import './styles/index.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('No se encontró el elemento #root');
}

registerServiceWorker();

createRoot(root).render(
  <StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </StrictMode>,
);
