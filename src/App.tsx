import { useSyncExternalStore } from 'react';
import NotFound from './components/NotFound.tsx';
import StudioShell from './components/StudioShell.tsx';
import { useMadctrlEngine } from './hooks/useMadctrlEngine.ts';
import { readRoute } from './routes';

function StudioApp() {
  useMadctrlEngine();
  return <StudioShell />;
}

function subscribeToHistory(notify: () => void) {
  window.addEventListener('popstate', notify);
  return () => window.removeEventListener('popstate', notify);
}

// The engine already handles navigation inside the studio. React only needs
// to switch shells when the URL points to an unknown page.
function missingPath() {
  return readRoute() ? null : window.location.pathname;
}

export default function App() {
  const path = useSyncExternalStore(subscribeToHistory, missingPath);
  if (path !== null) return <NotFound path={path || '/'} />;
  return <StudioApp />;
}
