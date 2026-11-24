/**
 * L'ancien Quiz IA appelait l'API depuis le navigateur avec une clé saisie par l'utilisatrice,
 * et n'envoyait au modèle que les titres des chapitres. Il est retiré : la nouvelle version
 * (questions tirées du texte du cours, vérifiées avant affichage) le remplacera ici.
 */
export function OngletQuizIA() {
  return (
    <div className="quiz-notice">
      <strong>Quiz IA en cours de refonte</strong>
      <br />
      Il proposera bientôt des questions tirées du texte de ce cours, chacune reliée au passage qui la justifie. En
      attendant, les onglets Flashcards et QCM fonctionnent comme avant.
    </div>
  );
}
