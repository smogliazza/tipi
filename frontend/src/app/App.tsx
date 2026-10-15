import { SystemStatus } from '../features/status/SystemStatus';

export function App() {
  return (
    <>
      <a className="skip-link" href="#main">
        Saltar al contenido
      </a>
      <header className="site-header">
        <p className="logo" aria-label="TIPI">
          TIPI
        </p>
      </header>
      <main id="main" className="container">
        <h1>Traducí algo hoy. Practicalo para recordarlo.</h1>
        <SystemStatus />
      </main>
    </>
  );
}
