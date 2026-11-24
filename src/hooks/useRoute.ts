import { useCallback, useEffect, useState } from 'react';
import { ecrireRoute, lireRoute, type Route } from '../lib/route';

export function useRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(() => lireRoute(window.location.hash));

  useEffect(() => {
    const suivre = () => setRoute(lireRoute(window.location.hash));
    window.addEventListener('hashchange', suivre);
    return () => window.removeEventListener('hashchange', suivre);
  }, []);

  const aller = useCallback((r: Route) => {
    const hash = ecrireRoute(r);
    if (hash !== window.location.hash) window.location.hash = hash;
    setRoute(r);
  }, []);

  return [route, aller];
}
