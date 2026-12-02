import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import './i18n';
import App from './App';
import { registerServiceWorker } from './registerServiceWorker';
import { ThemeProvider } from './contexts/ThemeContext';
import { installHeadlessApi } from './headless';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
);

installHeadlessApi();
registerServiceWorker();
