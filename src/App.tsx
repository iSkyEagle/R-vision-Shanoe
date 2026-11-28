import { useCallback, useEffect, useRef, useState } from 'react';
import type { Cours, Flashcard, Qcm } from './types';
import { COURS, FLASHCARDS, QCMS } from './data';
import { ONGLETS, type Onglet } from './lib/route';
import { statutSuivant } from './lib/revision';
import { useRoute } from './hooks/useRoute';
import { useSauvegarde } from './hooks/useSauvegarde';
import { Bibliotheque } from './components/Bibliotheque';
import { OngletCours } from './components/OngletCours';
import { OngletFlashcards } from './components/OngletFlashcards';
import { OngletQcm } from './components/OngletQcm';
import { OngletQuizIA } from './components/OngletQuizIA';

const LIBELLES_ONGLETS: Record<Onglet, string> = {
  cours: '📖 Cours',
  flashcards: '📇 Flashcards',
  qcm: '✅ QCM',
  quiz: '🤖 Quiz IA',
};

interface Donnees {
  cours: Cours[];
  flashcards: Flashcard[];
  qcms: Qcm[];
}

/** Message bref en bas de l'écran, lu aussi par les lecteurs d'écran. */
function useToast(): [string, boolean, (m: string) => void] {
  const [message, setMessage] = useState('');
  const [visible, setVisible] = useState(false);
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined);
  const annoncer = useCallback((m: string) => {
    setMessage(m);
    setVisible(true);
    clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => setVisible(false), 2500);
  }, []);
  useEffect(() => () => clearTimeout(minuteur.current), []);
  return [message, visible, annoncer];
}

export function App({ donnees = { cours: COURS, flashcards: FLASHCARDS, qcms: QCMS } }: { donnees?: Donnees }) {
  const [route, aller] = useRoute();
  const [sauvegarde, modifier] = useSauvegarde();
  const [message, visible, annoncer] = useToast();

  const coursId = route.page === 'cours' ? route.coursId : null;
  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, [coursId]);

  const changerStatut = (id: number) =>
    modifier((s) => ({ ...s, statuses: { ...s.statuses, [id]: statutSuivant(s.statuses[id]) } }));

  let contenu;
  if (route.page === 'bibliotheque') {
    contenu = (
      <Bibliotheque
        cours={donnees.cours}
        flashcards={donnees.flashcards}
        qcms={donnees.qcms}
        sauvegarde={sauvegarde}
        ouvrir={(id) => aller({ page: 'cours', coursId: id, onglet: 'cours' })}
        changerStatut={changerStatut}
      />
    );
  } else {
    const cours = donnees.cours.find((c) => c.id === route.coursId);
    const retour = (
      <button type="button" className="back-btn" onClick={() => aller({ page: 'bibliotheque' })}>
        ← Retour à la bibliothèque
      </button>
    );
    if (!cours) {
      contenu = (
        <main className="main">
          {retour}
          <p>Cours introuvable.</p>
        </main>
      );
    } else {
      const onglet = route.onglet;
      const cartes = donnees.flashcards.filter((f) => f.coursId === cours.id);
      const qcms = donnees.qcms.filter((q) => q.coursId === cours.id);
      contenu = (
        <main className="main">
          {retour}
          <div className="course-header">
            <h2>
              <span aria-hidden="true">{cours.icone}</span> {cours.titre}
            </h2>
          </div>
          <div className="tabs" role="tablist" aria-label="Façons de réviser">
            {ONGLETS.map((o) => (
              <button
                key={o}
                type="button"
                role="tab"
                id={`onglet-${o}`}
                aria-selected={onglet === o}
                aria-controls="contenu-onglet"
                className={`tab-btn ${onglet === o ? 'active' : ''}`}
                tabIndex={onglet === o ? 0 : -1}
                onClick={() => aller({ page: 'cours', coursId: cours.id, onglet: o })}
                onKeyDown={(e) => {
                  // Flèches gauche et droite : onglet voisin, comme dans une barre d'onglets classique.
                  const pas = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                  if (!pas) return;
                  e.preventDefault();
                  const voisin = ONGLETS[(ONGLETS.indexOf(o) + pas + ONGLETS.length) % ONGLETS.length];
                  aller({ page: 'cours', coursId: cours.id, onglet: voisin });
                  document.getElementById(`onglet-${voisin}`)?.focus();
                }}
              >
                {LIBELLES_ONGLETS[o]}
              </button>
            ))}
          </div>
          {/* La clé remet l'onglet à zéro quand on change de cours ou d'onglet, comme avant. */}
          <div className="tab-content" role="tabpanel" id="contenu-onglet" aria-labelledby={`onglet-${onglet}`} key={`${cours.id}-${onglet}`}>
            {onglet === 'cours' && <OngletCours cours={cours} />}
            {onglet === 'flashcards' && (
              <OngletFlashcards cartes={cartes} sauvegarde={sauvegarde} modifier={modifier} annoncer={annoncer} />
            )}
            {onglet === 'qcm' && <OngletQcm qcms={qcms} modifier={modifier} />}
            {onglet === 'quiz' && <OngletQuizIA cours={cours} />}
          </div>
        </main>
      );
    }
  }

  return (
    <>
      <header className="header">
        <div>
          <h1>Shanoe</h1>
          <p>Révisions médicales et pharmaceutiques</p>
        </div>
      </header>
      {contenu}
      <div className={`toast ${visible ? 'show' : ''}`} role="status" aria-live="polite">
        {message}
      </div>
    </>
  );
}
