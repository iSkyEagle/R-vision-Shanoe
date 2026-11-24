import { useEffect, useRef, useState } from 'react';
import type { Qcm, Sauvegarde } from '../types';
import { melanger } from '../lib/revision';

interface Props {
  qcms: Qcm[];
  modifier: (f: (s: Sauvegarde) => Sauvegarde) => void;
}

/** Une série : toutes les questions du cours dans un ordre tiré au hasard. */
export function OngletQcm({ qcms, modifier }: Props) {
  const [ordre, setOrdre] = useState(() => melanger(qcms.map((q) => q.id)));
  const [rang, setRang] = useState(0);
  const [score, setScore] = useState(0);
  const [choisie, setChoisie] = useState<number | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const aChange = useRef(false);

  // Après « Suivant », la nouvelle question prend le focus (et remonte à l'écran sur téléphone).
  useEffect(() => {
    if (aChange.current) titre.current?.focus();
    aChange.current = true;
  }, [rang]);

  if (qcms.length === 0) return <p>Aucun QCM disponible.</p>;

  const recommencer = () => {
    setOrdre(melanger(qcms.map((q) => q.id)));
    aChange.current = false;
    setRang(0);
    setScore(0);
    setChoisie(null);
  };

  if (rang >= ordre.length) {
    const pct = Math.round((score / ordre.length) * 100);
    return (
      <div className="qcm-score">
        <div style={{ fontSize: '3rem', marginBottom: 16 }} aria-hidden="true">
          {pct >= 80 ? '🏆' : pct >= 50 ? '👍' : '📚'}
        </div>
        <div className="score-big">
          {score} / {ordre.length}
        </div>
        <p style={{ color: 'var(--tl)', margin: '8px 0' }}>{pct}% de bonnes réponses</p>
        <button type="button" className="btn btn-primary" style={{ marginTop: 16 }} onClick={recommencer}>
          🔄 Recommencer
        </button>
      </div>
    );
  }

  const qcm = qcms.find((q) => q.id === ordre[rang]);
  if (!qcm) return <p>Erreur.</p>;
  const repondu = choisie !== null;

  const repondre = (i: number) => {
    if (repondu) return;
    setChoisie(i);
    if (i === qcm.reponse) setScore((s) => s + 1);
    modifier((s) => ({ ...s, qcmAnswers: { ...s.qcmAnswers, [qcm.id]: i } }));
  };

  return (
    <>
      <div className="qcm-progress">
        Question {rang + 1} / {ordre.length} — Score : {score}
      </div>
      <div className="qcm-question">
        <h3 ref={titre} tabIndex={-1}>
          {qcm.question}
        </h3>
      </div>
      <div className="qcm-options">
        {qcm.options.map((option, i) => {
          let classe = 'qcm-option';
          if (repondu) {
            classe += ' disabled';
            if (i === qcm.reponse) classe += ' correct';
            else if (i === choisie) classe += ' wrong';
          }
          return (
            <button key={i} type="button" className={classe} disabled={repondu} onClick={() => repondre(i)}>
              {option}
            </button>
          );
        })}
      </div>
      <div aria-live="polite">
        {repondu && (
          <>
            <div className="qcm-explanation">
              <strong>{choisie === qcm.reponse ? '✅ Correct !' : '❌ Incorrect.'}</strong>
              <br />
              {qcm.explication}
            </div>
            <div style={{ textAlign: 'center', marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setRang((r) => r + 1);
                  setChoisie(null);
                }}
              >
                Suivant →
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
