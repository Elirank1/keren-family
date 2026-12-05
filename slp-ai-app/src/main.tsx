import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { router } from '@/app/router';
import '@fontsource/heebo/400.css';
import '@fontsource/heebo/500.css';
import '@fontsource/heebo/700.css';
import '@fontsource/heebo/900.css';
import '@/styles/index.css';
import { installAudioUnlock } from '@/lib/audio';

// iOS: open the shared audio channel on the first tap anywhere.
installAudioUnlock();

// Screens load as separate chunks. If a new version was deployed while this page
// was open, an old chunk may be gone: reload once onto the new version instead
// of showing an error. The flag prevents a reload loop when truly offline.
window.addEventListener('vite:preloadError', (event) => {
  if (sessionStorage.getItem('slp-chunk-reload')) return;
  sessionStorage.setItem('slp-chunk-reload', '1');
  event.preventDefault();
  window.location.reload();
});
window.addEventListener('load', () => setTimeout(() => sessionStorage.removeItem('slp-chunk-reload'), 10000));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={router} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
);
