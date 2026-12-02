import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import './i18n';
import App from './App';
import { registerServiceWorker } from './registerServiceWorker';
import { ThemeProvider } from './contexts/ThemeContext';
import { installHeadlessApi } from './headless';

// The rewritten interface is opt-in until it covers everything the current one does.
const Inbox = lazy(() => import('./inbox/Inbox'));
const next = new URLSearchParams(window.location.search).get('ui') === 'next';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      {next ? (
        <Suspense fallback={null}>
          <Inbox />
        </Suspense>
      ) : (
        <App />
      )}
    </ThemeProvider>
  </StrictMode>,
);

installHeadlessApi();
registerServiceWorker();
