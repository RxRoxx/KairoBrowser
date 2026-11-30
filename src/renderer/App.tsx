import { lazy, Suspense } from 'react';
import { ChromeOverlay } from './components/menu/ChromeOverlay';
import { SidebarPanel } from './components/layout/SidebarPanel';
import './theme';

const Shell = lazy(() =>
  import('./components/layout/Shell').then((module) => ({
    default: module.Shell,
  })),
);

export function App() {
  const panel = new URLSearchParams(window.location.search).get('panel');
  if (panel === 'sidebar') return <SidebarPanel />;
  if (panel === 'chrome') return <ChromeOverlay />;
  return (
    <Suspense fallback={null}>
      <Shell />
    </Suspense>
  );
}
