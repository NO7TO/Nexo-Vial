import { Suspense, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router';
import { SiteHeader } from './SiteHeader.jsx';
import { SiteFooter } from './SiteFooter.jsx';
import { PageLoader } from './PageLoader.jsx';

/** Al cambiar de página vuelve arriba; si la URL tiene #ancla, desplaza hasta esa sección. */
function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) {
        el.scrollIntoView({ block: 'start' });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

export function Layout() {
  return (
    <>
      <ScrollManager />
      <SiteHeader />
      <main id="contenido" tabIndex={-1}>
        <Suspense fallback={<PageLoader fullHeight />}>
          <Outlet />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}
