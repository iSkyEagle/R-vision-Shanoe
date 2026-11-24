import { useEffect, useState } from 'react';
import type { Flashcard, Sauvegarde } from '../types';
import { compteurs, fileDeRevision, sm2 } from '../lib/revision';

interface Props {
  cartes: Flashcard[];
  sauvegarde: Sauvegarde;
  modifier: (f: (s: Sauvegarde) => Sauvegarde) => void;
  annoncer: (message: string) => void;
}

const NOTES = [
  { qualite: 1, touche: '1', classe: 'rate-again', libelle: '🔄 À revoir' },
  { qualite: 3, touche: '2', classe: 'rate-hard', libelle: '😤 Difficile' },
  { qualite: 4, touche: '3', classe: 'rate-good', libelle: '👍 Bien' },
  { qualite: 5, touche: '4', classe: 'rate-easy', libelle: '✨ Facile' },
];

/** Les raccourcis ne s'appliquent ni dans un champ de saisie ni sur les boutons de notation (Espace les active). */
function raccourciIgnore(cible: EventTarget | null): boolean {
  if (!(cible instanceof HTMLElement)) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(cible.tagName) || !!cible.closest('.fc-rating');
}

export function OngletFlashcards({ cartes, sauvegarde, modifier, annoncer }: Props) {
  const file = fileDeRevision(cartes, sauvegarde.fcProgress);
  const stats = compteurs(cartes, sauvegarde.fcProgress);
  // Une carte notée sort de la file (sa prochaine révision est au plus tôt demain) :
  // la carte affichée est toujours la première de la file.
  const [totalSeance] = useState(file.length);
  const [notees, setNotees] = useState(0);
  const [retournee, setRetournee] = useState(false);
  const carte = file[0];

  const noter = (qualite: number) => {
    if (!carte) return;
    modifier((s) => ({ ...s, fcProgress: { ...s.fcProgress, [carte.id]: sm2(qualite, s.fcProgress[carte.id]) } }));
    setRetournee(false);
    setNotees((n) => n + 1);
    annoncer('Progression sauvegardée');
  };

  // Raccourcis clavier de la première version : Espace retourne, 1 à 4 notent.
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (!carte || raccourciIgnore(e.target)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setRetournee((r) => !r);
        return;
      }
      const note = NOTES.find((n) => n.touche === e.key);
      if (note && retournee) noter(note.qualite);
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  });

  return (
    <>
      <div className="fc-stats">
        <div className="fc-stat">
          <div className="num" style={{ color: 'var(--e)' }}>
            {stats.aRevoir}
          </div>
          <div className="label">À revoir</div>
        </div>
        <div className="fc-stat">
          <div className="num" style={{ color: 'var(--p)' }}>
            {stats.nouvelles}
          </div>
          <div className="label">Nouvelles</div>
        </div>
        <div className="fc-stat">
          <div className="num" style={{ color: 'var(--s)' }}>
            {stats.maitrisees}
          </div>
          <div className="label">Maîtrisées</div>
        </div>
      </div>

      {!carte ? (
        <div className="fc-done">
          <div className="emoji" aria-hidden="true">
            🎉
          </div>
          <h3>Bravo !</h3>
          <p style={{ color: 'var(--tl)', marginTop: 8 }}>
            Toutes les flashcards ont été révisées. Revenez plus tard pour les révisions espacées.
          </p>
        </div>
      ) : (
        <>
          <div className="fc-counter">
            Carte {notees + 1} / {Math.max(totalSeance, notees + 1)}
          </div>
          <div className="fc-card-container">
            <div
              className={`fc-card ${retournee ? 'flipped' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={retournee ? 'Réponse affichée. Retourner la carte' : 'Retourner la carte pour voir la réponse'}
              onClick={() => setRetournee((r) => !r)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') setRetournee((r) => !r);
              }}
            >
              <div className="fc-front" aria-hidden={retournee}>
                <p>{carte.recto}</p>
                <div className="fc-hint">Cliquez ou Espace pour retourner</div>
              </div>
              <div className="fc-back" aria-hidden={!retournee}>
                <p>{carte.verso}</p>
              </div>
            </div>
          </div>
          {retournee && (
            <div className="fc-rating" role="group" aria-label="Noter la carte">
              {NOTES.map((n) => (
                <button key={n.qualite} type="button" className={n.classe} onClick={() => noter(n.qualite)}>
                  {n.libelle}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
