import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './inbox/base.css';
import './i18n';
import { registerServiceWorker } from './registerServiceWorker';
import { ThemeProvider } from './contexts/ThemeContext';
import { installHeadlessApi } from './headless';
import Inbox from './inbox/Inbox';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <Inbox />
    </ThemeProvider>
  </StrictMode>,
);

installHeadlessApi();
registerServiceWorker();
