import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Cours } from '../types';
import type { DemandeQuizIA, ReponseQuizIA } from '../lib/quizIA';
import { OngletQuizIA } from './OngletQuizIA';

const COURS: Cours = {
  id: 7,
  titre: 'Le système urinaire',
  sousTitre: '',
  icone: '',
  blocs: [
    { titre: 'Le néphron', html: '<p>Le néphron est l’unité fonctionnelle du rein.</p>' },
    { titre: 'La filtration', html: '<p>La filtration glomérulaire est passive.</p>' },
  ],
};

const Q1 = { question: 'Quelle est l’unité fonctionnelle du rein ?', choix: ['Le néphron', 'L’uretère', 'La vessie', 'Le hile'], bonneReponse: 0, citation: 'Le néphron est l’unité fonctionnelle du rein.' };
const Q2 = { question: 'Où se trouve le glomérule ?', choix: ['Dans la vessie', 'Dans le cortex', 'Dans l’uretère', 'Dans l’urètre'], bonneReponse: 1, citation: 'Le glomérule se trouve dans le cortex.' };
const succes = (questions = [Q1, Q2], ecartees = 0): ReponseQuizIA => ({ ok: true, questions, ecartees, titrePassage: 'Le néphron' });

function monter(reponses: (ReponseQuizIA | Promise<ReponseQuizIA>)[]) {
  const demandes: DemandeQuizIA[] = [];
  const signaux: AbortSignal[] = [];
  const demander = vi.fn(async (d: DemandeQuizIA, o: { signal: AbortSignal }) => {
    demandes.push(d);
    signaux.push(o.signal);
    return reponses[Math.min(demandes.length - 1, reponses.length - 1)];
  });
  const { unmount } = render(<OngletQuizIA cours={COURS} demander={demander} />);
  return { demandes, signaux, unmount, user: userEvent.setup() };
}

describe('Quiz IA', () => {
  it('propose de choisir un passage du cours, sans demander de clé', () => {
    monter([succes()]);
    const choix = screen.getByLabelText('Passage du cours');
    expect([...(choix as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(['Le néphron', 'La filtration']);
    expect(screen.queryByText(/clé/i)).not.toBeInTheDocument();
  });

  it('génère, corrige chaque réponse avec la phrase du cours, puis affiche le score', async () => {
    const { demandes, user } = monter([succes([Q1, Q2], 1)]);
    await user.selectOptions(screen.getByLabelText('Passage du cours'), 'La filtration');
    await user.click(screen.getByRole('button', { name: 'Générer 3 questions' }));
    expect(demandes[0]).toEqual({ coursId: 7, bloc: 1, nombre: 3, dejaPosees: [] });

    expect(screen.getByRole('heading', { name: Q1.question })).toHaveFocus();
    expect(screen.getByText('Passage : Le néphron')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Le néphron' }));
    expect(screen.getByText('✅ Correct !')).toBeInTheDocument();
    expect(screen.getByText('Ce que dit le cours')).toBeInTheDocument();
    expect(screen.getByText(`« ${Q1.citation} »`, { exact: false })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Question suivante →' }));
    expect(screen.getByRole('heading', { name: Q2.question })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Dans la vessie' }));
    expect(screen.getByText('❌ Incorrect.')).toBeInTheDocument();
    expect(screen.getByText(/La bonne réponse : Dans le cortex\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dans le cortex' })).toHaveClass('correct');
    expect(screen.getByRole('button', { name: 'Dans la vessie' })).toHaveClass('wrong');

    await user.click(screen.getByRole('button', { name: 'Voir le score' }));
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText('1 question écartée par les contrôles de fiabilité.')).toBeInTheDocument();
  });

  it('rappelle les questions déjà posées pour en obtenir de nouvelles', async () => {
    const { demandes, user } = monter([succes([Q1]), succes([Q2])]);
    await user.click(screen.getByRole('button', { name: 'Générer 3 questions' }));
    await user.click(screen.getByRole('button', { name: 'Le néphron' }));
    await user.click(screen.getByRole('button', { name: 'Voir le score' }));
    await user.click(screen.getByRole('button', { name: "Générer d'autres questions sur ce passage" }));
    expect(demandes[1]).toEqual({ coursId: 7, bloc: 0, nombre: 3, dejaPosees: [Q1.question] });
    expect(screen.getByRole('heading', { name: Q2.question })).toBeInTheDocument();
  });

  it('revient au choix du passage', async () => {
    const { user } = monter([succes([Q1])]);
    await user.click(screen.getByRole('button', { name: 'Générer 3 questions' }));
    await user.click(screen.getByRole('button', { name: 'Le hile' }));
    await user.click(screen.getByRole('button', { name: 'Voir le score' }));
    await user.click(screen.getByRole('button', { name: 'Choisir un autre passage' }));
    expect(screen.getByLabelText('Passage du cours')).toBeInTheDocument();
  });

  it('indique l’attente, permet d’annuler et revient au choix sans message d’erreur', async () => {
    let terminer: (r: ReponseQuizIA) => void = () => {};
    const enAttente = new Promise<ReponseQuizIA>((r) => (terminer = r));
    const { signaux, user } = monter([enAttente]);
    await user.click(screen.getByRole('button', { name: 'Générer 3 questions' }));
    expect(screen.getByRole('status')).toHaveTextContent('Génération des questions…');
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(signaux[0].aborted).toBe(true);
    terminer(succes());
    expect(await screen.findByLabelText('Passage du cours')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: Q1.question })).not.toBeInTheDocument();
  });

  it('affiche le message du serveur, l’attente conseillée, et laisse réessayer', async () => {
    const { demandes, user } = monter([{ ok: false, code: 'limite', message: 'Le service est très sollicité.', reessayerDansS: 20 }, succes()]);
    await user.click(screen.getByRole('button', { name: 'Générer 3 questions' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Le service est très sollicité. Réessayez dans 20 secondes. Les flashcards et les QCM restent disponibles.');
    await user.click(screen.getByRole('button', { name: 'Générer 3 questions' }));
    expect(demandes).toHaveLength(2);
    expect(screen.getByRole('heading', { name: Q1.question })).toBeInTheDocument();
  });

  it('explique quand aucune question n’a passé les contrôles', async () => {
    const { user } = monter([succes([], 3)]);
    await user.click(screen.getByRole('button', { name: 'Générer 3 questions' }));
    expect(screen.getByRole('alert')).toHaveTextContent("Aucune question n'a passé les contrôles de fiabilité cette fois.");
    expect(screen.getByLabelText('Passage du cours')).toBeInTheDocument();
  });

  it('abandonne la génération en cours quand on quitte l’onglet', async () => {
    const { signaux, unmount, user } = monter([new Promise<ReponseQuizIA>(() => {})]);
    await user.click(screen.getByRole('button', { name: 'Générer 3 questions' }));
    unmount();
    expect(signaux[0].aborted).toBe(true);
  });
});
