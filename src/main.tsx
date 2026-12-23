import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import SystemLockScreen from './components/SystemLockScreen.tsx';
import './index.css';
import { realmDB } from './lib/realm.ts';
import { startRealtimeSync } from './lib/firebaseSync.ts';
import { SYSTEM_LOCKED } from './lib/systemStatus.ts';

// Only initialize Cloud Firestore sync when the system is active
if (!SYSTEM_LOCKED) {
  startRealtimeSync(realmDB);
}

// Register service worker immediately to enable robust Direct Desktop & Mobile offline installation
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js')
    .then((reg) => {
      console.log('ServiceWorker registered successfully');
      reg.update();
    })
    .catch((err) => {
      console.log('ServiceWorker registration failed: ', err);
    });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {SYSTEM_LOCKED ? <SystemLockScreen /> : <App />}
  </StrictMode>,
);
