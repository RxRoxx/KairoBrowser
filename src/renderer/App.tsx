import { lazy, Suspense } from 'react';
import './theme';

const Shell = lazy(() =>
  import('./components/layout/Shell').then((module) => ({
    default: module.Shell,
  })),
);
const SidebarPanel = lazy(() =>
  import('./components/layout/SidebarPanel').then((module) => ({
    default: module.SidebarPanel,
  })),
);
const ChromeOverlay = lazy(() =>
  import('./components/menu/ChromeOverlay').then((module) => ({
    default: module.ChromeOverlay,
  })),
);

export function App() {
  const panel = new URLSearchParams(window.location.search).get('panel');
  const view =
    panel === 'sidebar' ? <SidebarPanel /> : panel === 'chrome' ? <ChromeOverlay /> : <Shell />;
  return <Suspense fallback={null}>{view}</Suspense>;
}
