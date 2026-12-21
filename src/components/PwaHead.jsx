import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { appForPath } from '../pwa/pwaApps';
import { applyPwaHead } from '../pwa/pwaHead';

/** Keeps the manifest and the iOS home-screen tags in sync with the current route. Renders nothing. */
export default function PwaHead() {
  const { pathname } = useLocation();
  useEffect(() => {
    applyPwaHead(appForPath(pathname));
  }, [pathname]);
  return null;
}
