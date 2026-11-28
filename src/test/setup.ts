import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Les tests du serveur tournent sans navigateur simulé (// @vitest-environment node).
const navigateur = typeof window !== 'undefined';

afterEach(() => {
  if (!navigateur) return;
  cleanup();
  localStorage.clear();
  window.location.hash = '';
});

// jsdom n'implémente pas cette API du navigateur.
if (navigateur) window.scrollTo = () => {};
