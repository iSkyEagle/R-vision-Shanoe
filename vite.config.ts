/// <reference types="vitest/config" />
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * En développement (npm run dev), sert /api/quiz avec le même code que la fonction Vercel,
 * réglé par .env.local : on peut essayer le Quiz IA avec une vraie clé sans rien déployer.
 */
function serveurQuizLocal(): Plugin {
  return {
    name: 'serveur-quiz-local',
    apply: 'serve',
    configureServer(serveur: ViteDevServer) {
      const env = loadEnv(serveur.config.mode, serveur.config.root, '');
      let gerer: ((requete: Request) => Promise<Response>) | undefined;
      serveur.middlewares.use('/api/quiz', async (req: IncomingMessage & { originalUrl?: string }, res: ServerResponse) => {
        try {
          if (!gerer) {
            const { creerGestionnaire } = await serveur.ssrLoadModule('/src/serveur/quiz.ts');
            // QUIZ_SIMULE=1 : questions fabriquées sans modèle, pour voir l'écran sans clé.
            const demo = env.QUIZ_SIMULE === '1' ? [(await serveur.ssrLoadModule('/src/ia/simule.ts')).creerFournisseurDemo()] : undefined;
            gerer = creerGestionnaire({ env, fournisseurs: demo }) as (requete: Request) => Promise<Response>;
          }
          const morceaux: Buffer[] = [];
          for await (const morceau of req) morceaux.push(morceau as Buffer);
          const corps = morceaux.length > 0 ? Buffer.concat(morceaux) : undefined;
          const enTetes = new Headers();
          for (const [nom, valeur] of Object.entries(req.headers)) if (typeof valeur === 'string') enTetes.set(nom, valeur);
          const reponse = await gerer(
            new Request(`http://${req.headers.host ?? 'localhost'}${req.originalUrl ?? '/api/quiz'}`, {
              method: req.method,
              headers: enTetes,
              body: req.method === 'GET' || req.method === 'HEAD' ? undefined : corps,
            }),
          );
          res.statusCode = reponse.status;
          reponse.headers.forEach((valeur, nom) => res.setHeader(nom, valeur));
          res.end(Buffer.from(await reponse.arrayBuffer()));
        } catch (e) {
          serveur.config.logger.error(`[serveur-quiz-local] ${(e as Error).message}`);
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ erreur: 'erreur_locale', message: 'Erreur du serveur local, voir le terminal.' }));
        }
      });
    },
  };
}

// Base relative : le site fonctionne aussi bien à la racine que dans un sous-dossier (GitHub Pages).
// Seules les variables préfixées VITE_ arrivent dans le site : les clés d'API restent côté serveur.
export default defineConfig({
  base: './',
  plugins: [react(), serveurQuizLocal()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    css: false,
  },
});
