import type { Cours, Flashcard, Qcm, Sauvegarde } from '../types';
import { avancement, LIBELLES_STATUT } from '../lib/revision';

interface Props {
  cours: Cours[];
  flashcards: Flashcard[];
  qcms: Qcm[];
  sauvegarde: Sauvegarde;
  ouvrir: (coursId: number) => void;
  changerStatut: (coursId: number) => void;
}

export function Bibliotheque({ cours, flashcards, qcms, sauvegarde, ouvrir, changerStatut }: Props) {
  return (
    <main className="main">
      <div className="section-header">
        <h2>Bibliothèque de cours</h2>
        <p>Sélectionnez un cours pour commencer vos révisions</p>
      </div>
      <div className="course-grid">
        {cours.map((c) => {
          const fc = flashcards.filter((f) => f.coursId === c.id);
          const qc = qcms.filter((q) => q.coursId === c.id);
          const pct = avancement(fc, qc, sauvegarde);
          const statut = sauvegarde.statuses[c.id] ?? 'upcoming';
          return (
            // Toute la carte est cliquable : le bouton du titre la recouvre (voir styles.css).
            <article className="course-card" key={c.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
                <div className="icon" aria-hidden="true">
                  {c.icone}
                </div>
                <button
                  type="button"
                  className={`status-badge status-${statut}`}
                  aria-label={`Statut : ${LIBELLES_STATUT[statut]}. Changer le statut de « ${c.titre} »`}
                  onClick={() => changerStatut(c.id)}
                >
                  {LIBELLES_STATUT[statut]}
                </button>
              </div>
              <h3>
                <button
                  type="button"
                  className="course-card-open"
                  onClick={() => ouvrir(c.id)}
                >
                  {c.titre}
                </button>
              </h3>
              <p className="subtitle">{c.sousTitre}</p>
              <div style={{ display: 'flex', gap: 12, fontSize: '.8rem', color: 'var(--tl)', marginBottom: 8 }}>
                <span>📇 {fc.length} flashcards</span>
                <span>✅ {qc.length} QCM</span>
              </div>
              <div
                className="progress-bar"
                role="progressbar"
                aria-label={`Avancement de « ${c.titre} »`}
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="progress-fill" style={{ width: `${pct}%` }} />
              </div>
              <div style={{ textAlign: 'right', fontSize: '.8rem', color: 'var(--tl)', marginTop: 4 }} aria-hidden="true">
                {pct}%
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}
