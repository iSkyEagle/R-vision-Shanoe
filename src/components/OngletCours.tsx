import { useState } from 'react';
import type { Cours } from '../types';
import { tableauxDefilants } from '../lib/markdown';

/** Les blocs du cours, fermés à l'ouverture, dépliables un par un. */
export function OngletCours({ cours }: { cours: Cours }) {
  const [ouverts, setOuverts] = useState<Record<number, boolean>>({});

  return (
    <>
      {cours.blocs.map((b, i) => {
        const ouvert = !!ouverts[i];
        const id = `bloc-${cours.id}-${i}`;
        return (
          <div className="block" key={id}>
            <button
              type="button"
              className={`block-header ${ouvert ? 'expanded' : ''}`}
              aria-expanded={ouvert}
              aria-controls={id}
              onClick={() => setOuverts((o) => ({ ...o, [i]: !o[i] }))}
            >
              <span>{b.titre}</span>
              <span className="arrow" aria-hidden="true">
                ▶
              </span>
            </button>
            <div
              id={id}
              className={`block-content ${ouvert ? 'expanded' : ''}`}
              aria-hidden={!ouvert}
              // Contenu écrit par nous dans les fichiers de données, jamais saisi par un visiteur.
              dangerouslySetInnerHTML={{ __html: tableauxDefilants(b.html) }}
            />
          </div>
        );
      })}
    </>
  );
}
