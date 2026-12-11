import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './auth';
import { ToastProvider } from './components/Toast';
import { initTheme } from './theme';
import App from './App';

initTheme();
import './styles.css';
import './styles/admin.css';
import './styles/jobs.css';
import './styles/leads.css';
import './styles/job-detail.css';
import './styles/dashboard.css';
import './styles/reports.css';
import './styles/calendar.css';
import './styles/toast.css';
import './styles/short-links.css';
import './styles/chat.css';
import './styles/chat-slack.css';
import './styles/feeds.css';
import './styles/products.css';
import './styles/portal.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
