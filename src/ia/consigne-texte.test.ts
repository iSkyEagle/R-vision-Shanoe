import banc from './consigne-banc.json';
import { CONSIGNE_SYSTEME, construireConsigne, MAX_RAPPELS } from './consigne';
import { texteDuBloc } from './texte';
import { COURS } from '../data';

describe('consigne', () => {
  // consigne-banc.json : sortie de banc/generer.py (CONSIGNE.format) pour un passage piégé.
  it('reprend mot pour mot la consigne du banc', () => {
    expect(CONSIGNE_SYSTEME).toBe(banc.systeme);
    expect(construireConsigne(banc.passage, 2)).toBe(banc.consigne);
  });

  it('laisse intacts les « {n} », « $& » et accolades du passage', () => {
    expect(construireConsigne(banc.passage, 3)).toContain("l'inspection {ergonomique} {n} $& $1.");
  });

  it('rappelle au plus dix questions déjà posées, les plus récentes', () => {
    const posees = Array.from({ length: 12 }, (_, i) => `Question ${i + 1} ?`);
    const consigne = construireConsigne('Passage.', 2, posees);
    expect(consigne.startsWith(construireConsigne('Passage.', 2))).toBe(true);
    expect(consigne).toContain('Ne reprends pas ces questions déjà posées :\n- Question 3 ?');
    expect(consigne).not.toContain('- Question 2 ?');
    expect(consigne.match(/^- Question/gm)).toHaveLength(MAX_RAPPELS);
  });
});

describe('texteDuBloc', () => {
  it('met paragraphes, éléments de liste et lignes de tableau sur des lignes distinctes', () => {
    const html = '<p>Intro <strong>gras</strong>.</p><ul><li>un</li><li>deux</li></ul><table><tr><th>Classe</th><th>Exemple</th></tr><tr><td>SERM</td><td>tamoxifène</td></tr></table>';
    expect(texteDuBloc(html)).toBe('Intro gras.\nun\ndeux\nClasse | Exemple\nSERM | tamoxifène');
  });

  it('décode les entités et garde les symboles', () => {
    expect(texteDuBloc('<p>O&#8322; &amp; CO&#x2082; &gt; 0 &nbsp;&laquo;&nbsp;air&nbsp;&raquo; &inconnue;</p>')).toBe('O₂ & CO₂ > 0 « air » &inconnue;');
  });

  it('coupe aux retours à la ligne et ignore styles et scripts', () => {
    expect(texteDuBloc("<div class='kp'>A<br>B<br/>C</div><style>p{}</style><script>x()</script>")).toBe('A\nB\nC');
  });

  it('donne un texte propre pour chaque bloc des sept cours', () => {
    for (const cours of COURS) {
      for (const bloc of cours.blocs) {
        const texte = texteDuBloc(bloc.html);
        expect(texte.length, `${cours.id} · ${bloc.titre}`).toBeGreaterThan(20);
        expect(texte, `${cours.id} · ${bloc.titre}`).not.toMatch(/<[a-z/]|&[a-z]+;|&#/i);
      }
    }
  });
});
