import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './app/App';
import { appForPath } from './pwa/pwaApps';
import { applyPwaHead } from './pwa/pwaHead';
import { registerServiceWorker } from './pwa/registerServiceWorker';
import './index.css';

// The manifest is chosen from the entry URL before the first render, so the browser reads the right app.
applyPwaHead(appForPath(window.location.pathname));
registerServiceWorker();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
