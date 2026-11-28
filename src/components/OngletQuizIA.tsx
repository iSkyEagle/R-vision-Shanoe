import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Cours } from '../types';
import { demanderQuizIA, type DemandeQuizIA, type QuestionIA, type ReponseQuizIA } from '../lib/quizIA';

export const QUESTIONS_PAR_SERIE = 3;
/** Énoncés rappelés au serveur pour éviter les redites (sa limite est de 30). */
const MAX_DEJA_POSEES = 30;

type Etat =
  | { etape: 'choix' }
  | { etape: 'chargement' }
  | { etape: 'erreur'; message: string }
  | { etape: 'quiz'; questions: QuestionIA[]; titre: string; ecartees: number; rang: number; choisie: number | null; score: number }
  | { etape: 'fin'; total: number; score: number; ecartees: number };

interface Props {
  cours: Cours;
  /** Remplaçable dans les tests. */
  demander?: (demande: DemandeQuizIA, options: { signal: AbortSignal }) => Promise<ReponseQuizIA>;
}

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

export function OngletQuizIA({ cours, demander = demanderQuizIA }: Props) {
  const [bloc, setBloc] = useState(0);
  const [etat, setEtat] = useState<Etat>({ etape: 'choix' });
  const [dejaPosees, setDejaPosees] = useState<Record<number, string[]>>({});
  const enCours = useRef<AbortController | null>(null);
  const titreQuestion = useRef<HTMLHeadingElement>(null);
  const rang = etat.etape === 'quiz' ? etat.rang : -1;

  // Une génération en cours est abandonnée si l'on quitte l'onglet.
  useEffect(() => () => enCours.current?.abort(), []);

  // Chaque nouvelle question prend le focus (et remonte à l'écran sur téléphone).
  useEffect(() => {
    if (rang >= 0) titreQuestion.current?.focus();
  }, [rang]);

  const generer = async (blocChoisi: number) => {
    const controleur = new AbortController();
    enCours.current = controleur;
    setEtat({ etape: 'chargement' });
    const reponse = await demander(
      { coursId: cours.id, bloc: blocChoisi, nombre: QUESTIONS_PAR_SERIE, dejaPosees: dejaPosees[blocChoisi] ?? [] },
      { signal: controleur.signal },
    );
    if (controleur.signal.aborted) return;
    enCours.current = null;

    if (!reponse.ok) {
      const attente = reponse.reessayerDansS ? ` Réessayez dans ${pluriel(reponse.reessayerDansS, 'seconde')}.` : '';
      setEtat({ etape: 'erreur', message: reponse.message + attente });
      return;
    }
    if (reponse.questions.length === 0) {
      setEtat({
        etape: 'erreur',
        message: "Aucune question n'a passé les contrôles de fiabilité cette fois. Réessayez, ou choisissez un autre passage.",
      });
      return;
    }
    setDejaPosees((d) => ({ ...d, [blocChoisi]: [...(d[blocChoisi] ?? []), ...reponse.questions.map((q) => q.question)].slice(-MAX_DEJA_POSEES) }));
    setEtat({ etape: 'quiz', questions: reponse.questions, titre: reponse.titrePassage || cours.blocs[blocChoisi]?.titre || '', ecartees: reponse.ecartees, rang: 0, choisie: null, score: 0 });
  };

  const annuler = () => {
    enCours.current?.abort();
    enCours.current = null;
    setEtat({ etape: 'choix' });
  };

  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    void generer(bloc);
  };

  if (cours.blocs.length === 0) return <p>Ce cours n'a pas encore de passage sur lequel générer des questions.</p>;

  const formulaire = (
    <form className="quiz-ia-form" onSubmit={envoyer}>
      <label htmlFor="quiz-ia-passage">Passage du cours</label>
      <select id="quiz-ia-passage" value={bloc} onChange={(e) => setBloc(Number(e.target.value))}>
        {cours.blocs.map((b, i) => (
          <option key={i} value={i}>
            {b.titre}
          </option>
        ))}
      </select>
      <button type="submit" className="btn btn-primary">
        Générer {QUESTIONS_PAR_SERIE} questions
      </button>
    </form>
  );

  const intro = (
    <p className="quiz-ia-intro">
      Des questions écrites par une I.A à partir d'un passage du cours. Chaque bonne réponse s'appuie sur une phrase du
      cours ; une question qui ne s'y appuie pas est écartée avant de vous être montrée.
    </p>
  );

  if (etat.etape === 'choix') {
    return (
      <>
        {intro}
        {formulaire}
      </>
    );
  }

  if (etat.etape === 'chargement') {
    return (
      <>
        {intro}
        <div className="quiz-ia-attente" role="status">
          Génération des questions… Cela peut prendre jusqu'à une trentaine de secondes.
        </div>
        <button type="button" className="btn btn-secondary" onClick={annuler}>
          Annuler
        </button>
      </>
    );
  }

  if (etat.etape === 'erreur') {
    return (
      <>
        <div className="quiz-notice" role="alert">
          {etat.message} Les flashcards et les QCM restent disponibles.
        </div>
        {formulaire}
      </>
    );
  }

  if (etat.etape === 'fin') {
    const pct = Math.round((etat.score / etat.total) * 100);
    return (
      <div className="qcm-score">
        <div style={{ fontSize: '3rem', marginBottom: 16 }} aria-hidden="true">
          {pct >= 80 ? '🏆' : pct >= 50 ? '👍' : '📚'}
        </div>
        <div className="score-big">
          {etat.score} / {etat.total}
        </div>
        <p style={{ color: 'var(--tl)', margin: '8px 0' }}>{pct}% de bonnes réponses</p>
        {etat.ecartees > 0 && (
          <p className="quiz-ia-ecartees">{pluriel(etat.ecartees, 'question')} écartée{etat.ecartees > 1 ? 's' : ''} par les contrôles de fiabilité.</p>
        )}
        <div className="quiz-ia-actions">
          <button type="button" className="btn btn-primary" onClick={() => void generer(bloc)}>
            Générer d'autres questions sur ce passage
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setEtat({ etape: 'choix' })}>
            Choisir un autre passage
          </button>
        </div>
      </div>
    );
  }

  const q = etat.questions[etat.rang];
  const repondu = etat.choisie !== null;
  const derniere = etat.rang === etat.questions.length - 1;

  return (
    <>
      <div className="qcm-progress">
        Question {etat.rang + 1} / {etat.questions.length} — Score : {etat.score}
      </div>
      <div className="qcm-question">
        <p className="quiz-ia-source">Passage : {etat.titre}</p>
        <h3 ref={titreQuestion} tabIndex={-1}>
          {q.question}
        </h3>
      </div>
      <div className="qcm-options">
        {q.choix.map((option, i) => {
          let classe = 'qcm-option';
          if (repondu) {
            classe += ' disabled';
            if (i === q.bonneReponse) classe += ' correct';
            else if (i === etat.choisie) classe += ' wrong';
          }
          return (
            <button
              key={i}
              type="button"
              className={classe}
              disabled={repondu}
              onClick={() => setEtat({ ...etat, choisie: i, score: etat.score + (i === q.bonneReponse ? 1 : 0) })}
            >
              {option}
            </button>
          );
        })}
      </div>
      <div aria-live="polite">
        {repondu && (
          <>
            <div className="qcm-explanation">
              <strong>{etat.choisie === q.bonneReponse ? '✅ Correct !' : '❌ Incorrect.'}</strong>
              {etat.choisie !== q.bonneReponse && <> La bonne réponse : {q.choix[q.bonneReponse]}.</>}
              <blockquote className="quiz-ia-citation">
                <span className="quiz-ia-citation-titre">Ce que dit le cours</span>« {q.citation} »
              </blockquote>
            </div>
            <div style={{ textAlign: 'center', marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  setEtat(derniere ? { etape: 'fin', total: etat.questions.length, score: etat.score, ecartees: etat.ecartees } : { ...etat, rang: etat.rang + 1, choisie: null })
                }
              >
                {derniere ? 'Voir le score' : 'Question suivante →'}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
