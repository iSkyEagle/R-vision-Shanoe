import { encadreARetenir, markdownVersHtml, tableauxDefilants } from './markdown';

describe('markdownVersHtml', () => {
  it('fait un paragraphe par ligne et convertit gras et italique', () => {
    expect(markdownVersHtml('Une **notion** clé.\nUn *terme* rare.')).toBe(
      '<p>Une <strong>notion</strong> clé.</p><p>Un <em>terme</em> rare.</p>',
    );
  });

  it('regroupe les puces « • » et « — » dans une même liste', () => {
    expect(markdownVersHtml('• premier\n— second\n\nfin')).toBe('<ul><li>premier</li><li>second</li></ul><p>fin</p>');
  });

  it('fait une liste numérotée avec « 1. » ou « 1) » et passe de l’une à l’autre', () => {
    expect(markdownVersHtml('1. un\n2) deux\n• puce')).toBe('<ol><li>un</li><li>deux</li></ol><ul><li>puce</li></ul>');
  });

  it('garde la flèche dans un élément de liste', () => {
    expect(markdownVersHtml('Cause\n→ conséquence')).toBe('<p>Cause</p><ul><li>→ conséquence</li></ul>');
  });

  it('fait un tableau dont la première ligne est l’en-tête', () => {
    expect(markdownVersHtml('| Classe | Exemple |\n|---|---|\n| SERM | tamoxifène |')).toBe(
      '<table><tr><th>Classe</th><th>Exemple</th></tr><tr><td>SERM</td><td>tamoxifène</td></tr></table>',
    );
  });

  it('ferme le tableau quand une ligne de texte suit', () => {
    expect(markdownVersHtml('| a |\n| b |\nsuite')).toBe('<table><tr><th>a</th></tr><tr><td>b</td></tr></table><p>suite</p>');
  });

  it('met les lignes « ⚠️ » dans un encadré d’avertissement', () => {
    expect(markdownVersHtml('• puce\n⚠️ Attention')).toBe("<ul><li>puce</li></ul><div class='warn'>⚠️ Attention</div>");
  });
});

describe('encadreARetenir', () => {
  it('ajoute l’encadré « À retenir » avec le gras converti', () => {
    expect(encadreARetenir('le **rein** filtre')).toBe(
      "<div class='kp'>💡 <strong>À retenir</strong> : le <strong>rein</strong> filtre</div>",
    );
  });
});

describe('tableauxDefilants', () => {
  it('place chaque tableau dans un conteneur qui défile', () => {
    expect(tableauxDefilants('<p>a</p><table><tr><td>1</td></tr></table>')).toBe(
      '<p>a</p><div class="defilement-tableau"><table><tr><td>1</td></tr></table></div>',
    );
  });
});
