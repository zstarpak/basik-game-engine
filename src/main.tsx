import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GwConsole } from './console/GwConsole';
import { Studio } from './studio/Studio';
import './console/console.css';

/** "#console" shows the full-screen GW-BASIC console; anything else is the game studio. */
function App() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  if (hash === '#console') {
    return (
      <div className="console-page">
        <a className="back-link" href="#">
          ← Back to the studio
        </a>
        <GwConsole />
      </div>
    );
  }
  return <Studio />;
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
