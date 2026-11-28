// Fonction Vercel du Quiz IA. Toute la logique est dans src/serveur/quiz.ts.
// Réglages (Vercel → Settings → Environment Variables) : voir .env.example.
import { creerGestionnaire } from '../src/serveur/quiz.js';

const gerer = creerGestionnaire({ env: process.env });

export default { fetch: gerer };
