/**
 * Texte brut d'un bloc de cours écrit en HTML.
 *
 * C'est ce texte qui est envoyé au modèle, et c'est dans ce même texte que le garde-fou
 * cherche la citation : les deux doivent être identiques. Chaque paragraphe, élément de
 * liste ou ligne de tableau devient une ligne ; les cellules d'une ligne sont séparées
 * par « | ». Sans dépendance au navigateur : le serveur s'en sert.
 */

const ENTITES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  laquo: '«',
  raquo: '»',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  deg: '°',
  eacute: 'é',
  egrave: 'è',
  agrave: 'à',
  ccedil: 'ç',
};

function decoderEntites(texte: string): string {
  return texte.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entite, nom: string) => {
    if (nom[0] === '#') {
      const code = nom[1] === 'x' || nom[1] === 'X' ? parseInt(nom.slice(2), 16) : parseInt(nom.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entite;
    }
    return ENTITES[nom.toLowerCase()] ?? entite;
  });
}

const BLOCS = 'p|div|li|ul|ol|table|tr|h[1-6]|blockquote|section|article';

export function texteDuBloc(html: string): string {
  const texte = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/t[dh]>\s*<t[dh]\b[^>]*>/gi, ' | ')
    .replace(new RegExp(`</?(?:${BLOCS})\\b[^>]*>`, 'gi'), '\n')
    .replace(/<[^>]+>/g, '');
  return decoderEntites(texte)
    .split('\n')
    .map((ligne) => ligne.replace(/[ \t ]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}
