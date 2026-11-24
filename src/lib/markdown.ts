/**
 * Convertit le Markdown simple des fichiers de module en HTML.
 *
 * Ce n'est pas un convertisseur Markdown complet : il reprend à l'identique celui
 * de la première version de l'application, pour que les cours s'affichent comme avant.
 * Règles, ligne par ligne :
 * - ligne vide : ferme la liste ou le tableau en cours ;
 * - « | a | b | » : ligne de tableau (la première est l'en-tête, « |---|---| » est ignorée) ;
 * - « • » ou « — » en début de ligne : liste à puces ;
 * - « 1. » ou « 1) » : liste numérotée ;
 * - « → » : élément de liste à puces, flèche gardée ;
 * - « ⚠️ » : encadré d'avertissement ;
 * - sinon : paragraphe.
 * Puis **gras** et *italique* sur l'ensemble.
 */
export function markdownVersHtml(md: string): string {
  let html = '';
  let tableau = false;
  let puces = false;
  let numeros = false;
  let premiereLigne = true;

  const fermer = () => {
    if (puces) {
      html += '</ul>';
      puces = false;
    }
    if (numeros) {
      html += '</ol>';
      numeros = false;
    }
    if (tableau) {
      html += '</table>';
      tableau = false;
    }
  };

  for (const brute of md.split('\n')) {
    const ligne = brute.trim();
    if (!ligne) {
      fermer();
      continue;
    }
    // Ligne de séparation sous l'en-tête. La première version ne reconnaissait que « |---| » à une colonne
    // et affichait les autres comme une rangée de tirets.
    if (/^\|[\s\-:|]+\|$/.test(ligne)) continue;

    if (ligne.startsWith('|') && ligne.endsWith('|')) {
      if (!tableau) {
        fermer();
        html += '<table>';
        tableau = true;
        premiereLigne = true;
      }
      const cellules = ligne.slice(1, -1).split('|').map((c) => c.trim());
      const balise = premiereLigne ? 'th' : 'td';
      html += '<tr>' + cellules.map((c) => `<${balise}>${c}</${balise}>`).join('') + '</tr>';
      premiereLigne = false;
      continue;
    }
    if (tableau) {
      html += '</table>';
      tableau = false;
    }

    if (ligne.startsWith('• ') || ligne.startsWith('— ')) {
      if (numeros) {
        html += '</ol>';
        numeros = false;
      }
      if (!puces) {
        html += '<ul>';
        puces = true;
      }
      html += '<li>' + ligne.replace(/^[•—]\s*/, '') + '</li>';
      continue;
    }
    if (/^\d+[.)]\s/.test(ligne)) {
      if (puces) {
        html += '</ul>';
        puces = false;
      }
      if (!numeros) {
        html += '<ol>';
        numeros = true;
      }
      html += '<li>' + ligne.replace(/^\d+[.)]\s*/, '') + '</li>';
      continue;
    }
    if (ligne.startsWith('→')) {
      if (!puces) {
        fermer();
        html += '<ul>';
        puces = true;
      }
      html += '<li>' + ligne + '</li>';
      continue;
    }
    if (ligne.startsWith('⚠️')) {
      fermer();
      html += "<div class='warn'>" + ligne + '</div>';
      continue;
    }
    fermer();
    html += '<p>' + ligne + '</p>';
  }
  fermer();

  return html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

/** Encadré « À retenir » ajouté sous un bloc de module. */
export function encadreARetenir(texte: string): string {
  return "<div class='kp'>💡 <strong>À retenir</strong> : " + texte.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>') + '</div>';
}

/**
 * Entoure chaque tableau d'un conteneur qui défile horizontalement : sur téléphone,
 * les tableaux larges étaient coupés à droite sans moyen de lire la fin.
 */
export function tableauxDefilants(html: string): string {
  return html.replace(/<table>/g, '<div class="defilement-tableau"><table>').replace(/<\/table>/g, '</table></div>');
}
