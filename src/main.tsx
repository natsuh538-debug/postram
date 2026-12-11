import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { AppProvider } from './store.tsx';
import { Toaster } from 'react-hot-toast';
import ErrorBoundary from './components/ErrorBoundary';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AppProvider>
        <App />
        <Toaster position="top-right" />
      </AppProvider>
    </ErrorBoundary>
  </StrictMode>,
);
