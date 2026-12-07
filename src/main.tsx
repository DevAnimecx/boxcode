import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { BoxAuthProvider } from './auth/supabaseAuth';
import './styles/index.css';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BoxAuthProvider>
      <App />
    </BoxAuthProvider>
  </React.StrictMode>
);
