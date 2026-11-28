import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { CLE_STOCKAGE } from './lib/stockage';
import type { Cours, Flashcard, Qcm } from './types';

const cours: Cours[] = [
  {
    id: 1,
    titre: 'Le rein',
    sousTitre: 'Module test',
    icone: '🫘',
    blocs: [
      { titre: 'Filtration', html: '<p>La filtration est un processus <strong>passif</strong>.</p>' },
      { titre: 'Réabsorption', html: '<p>99 % du filtrat est réabsorbé.</p>' },
    ],
  },
  { id: 2, titre: 'Le poumon', sousTitre: 'Autre module', icone: '🫁', blocs: [] },
];
const flashcards: Flashcard[] = [
  { id: 1, coursId: 1, recto: 'Unité fonctionnelle du rein ?', verso: 'Le néphron.' },
  { id: 2, coursId: 1, recto: 'Volume filtré par jour ?', verso: '180 L.' },
];
const qcms: Qcm[] = [
  { id: 1, coursId: 1, question: 'La filtration est :', options: ['active', 'passive'], reponse: 1, explication: 'Elle est passive.' },
  { id: 2, coursId: 1, question: 'Part réabsorbée :', options: ['50 %', '99 %'], reponse: 1, explication: '99 % est réabsorbé.' },
];
const donnees = { cours, flashcards, qcms };

const sauvegarde = () => JSON.parse(localStorage.getItem(CLE_STOCKAGE) ?? '{}');

function ouvrirLeRein() {
  render(<App donnees={donnees} />);
  return userEvent.setup();
}

describe('bibliothèque', () => {
  it('affiche les sept cours réels avec leurs nombres de flashcards et de QCM', () => {
    render(<App />);
    const cartes = screen.getAllByRole('article');
    expect(cartes).toHaveLength(7);
    expect(within(cartes[5]).getByText("L'Appareil Respiratoire")).toBeInTheDocument();
    expect(within(cartes[5]).getByText('📇 60 flashcards')).toBeInTheDocument();
    expect(within(cartes[5]).getByText('✅ 40 QCM')).toBeInTheDocument();
  });

  it('change le statut sans ouvrir le cours, et le garde en mémoire', async () => {
    const user = ouvrirLeRein();
    await user.click(screen.getByRole('button', { name: /Statut : À venir.*Le rein/ }));
    expect(screen.getByRole('button', { name: /Statut : En cours.*Le rein/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bibliothèque de cours' })).toBeInTheDocument();
    expect(sauvegarde().statuses).toEqual({ 1: 'inprogress' });
  });

  it('reprend la progression laissée par la première version et retire la clé d’API', () => {
    localStorage.setItem(
      CLE_STOCKAGE,
      JSON.stringify({ statuses: { 1: 'completed' }, fcProgress: {}, qcmAnswers: { 1: 1, 2: 0 }, apiKey: 'sk-ant-exemple' }),
    );
    render(<App donnees={donnees} />);
    expect(screen.getByRole('button', { name: /Statut : Terminé.*Le rein/ })).toBeInTheDocument();
    expect(screen.getAllByRole('progressbar')[0]).toHaveAttribute('aria-valuenow', '50');
    expect(localStorage.getItem(CLE_STOCKAGE)).not.toContain('sk-ant');
  });
});

describe('page d’un cours', () => {
  it('ouvre le cours, déplie un bloc et revient à la bibliothèque', async () => {
    const user = ouvrirLeRein();
    await user.click(screen.getByRole('button', { name: 'Le rein' }));
    expect(window.location.hash).toBe('#/cours/1');
    expect(screen.getByRole('tab', { name: '📖 Cours' })).toHaveAttribute('aria-selected', 'true');

    const bloc = screen.getByRole('button', { name: /Filtration/ });
    expect(bloc).toHaveAttribute('aria-expanded', 'false');
    await user.click(bloc);
    expect(bloc).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('passif')).toBeVisible();

    await user.click(screen.getByRole('button', { name: '← Retour à la bibliothèque' }));
    expect(screen.getByRole('heading', { name: 'Bibliothèque de cours' })).toBeInTheDocument();
  });

  it('suit le bouton Retour du navigateur', async () => {
    render(<App donnees={donnees} />);
    act(() => {
      window.location.hash = '#/cours/1/qcm';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByRole('tab', { name: '✅ QCM' })).toHaveAttribute('aria-selected', 'true');
    act(() => {
      window.location.hash = '#/';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByRole('heading', { name: 'Bibliothèque de cours' })).toBeInTheDocument();
  });

  it('passe d’un onglet à l’autre avec les flèches du clavier', async () => {
    const user = ouvrirLeRein();
    await user.click(screen.getByRole('button', { name: 'Le rein' }));
    await user.click(screen.getByRole('tab', { name: '📖 Cours' }));
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: '📇 Flashcards' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: '📇 Flashcards' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('tab', { name: '🤖 Quiz IA' })).toHaveAttribute('aria-selected', 'true');
  });

  it('signale un cours introuvable avec un moyen de revenir', () => {
    window.location.hash = '#/cours/99';
    render(<App donnees={donnees} />);
    expect(screen.getByText('Cours introuvable.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '← Retour à la bibliothèque' })).toBeInTheDocument();
  });

  it('propose le Quiz IA sur les passages du cours, sans demander de clé d’API', async () => {
    const user = ouvrirLeRein();
    await user.click(screen.getByRole('button', { name: 'Le rein' }));
    await user.click(screen.getByRole('tab', { name: '🤖 Quiz IA' }));
    const choix = screen.getByLabelText('Passage du cours') as HTMLSelectElement;
    expect([...choix.options].map((o) => o.textContent)).toEqual(['Filtration', 'Réabsorption']);
    expect(screen.queryByText(/clé/i)).not.toBeInTheDocument();
  });

  it('garde les autres onglets utilisables quand le serveur du Quiz IA est absent', async () => {
    const fetchAvant = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response('<!DOCTYPE html>', { status: 404 })) as unknown as typeof fetch;
    try {
      const user = ouvrirLeRein();
      await user.click(screen.getByRole('button', { name: 'Le rein' }));
      await user.click(screen.getByRole('tab', { name: '🤖 Quiz IA' }));
      await user.click(screen.getByRole('button', { name: 'Générer 3 questions' }));
      expect(await screen.findByRole('alert')).toHaveTextContent("Le Quiz IA n'est pas disponible pour le moment.");
      await user.click(screen.getByRole('tab', { name: '✅ QCM' }));
      expect(screen.getByText('Question 1 / 2 — Score : 0')).toBeInTheDocument();
    } finally {
      globalThis.fetch = fetchAvant;
    }
  });
});

describe('flashcards', () => {
  it('retourne la carte, la note et passe à la suivante en sauvegardant', async () => {
    const user = ouvrirLeRein();
    await user.click(screen.getByRole('button', { name: 'Le rein' }));
    await user.click(screen.getByRole('tab', { name: '📇 Flashcards' }));

    expect(screen.getByText('Carte 1 / 2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '👍 Bien' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Retourner la carte/ }));
    await user.click(screen.getByRole('button', { name: '👍 Bien' }));

    expect(screen.getByText('Carte 2 / 2')).toBeInTheDocument();
    expect(screen.getByText('Volume filtré par jour ?')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Progression sauvegardée');
    expect(sauvegarde().fcProgress[1]).toMatchObject({ reps: 1, interval: 1 });
  });

  it('garde les raccourcis clavier : Espace retourne, 1 à 4 notent', async () => {
    const user = ouvrirLeRein();
    await user.click(screen.getByRole('button', { name: 'Le rein' }));
    await user.click(screen.getByRole('tab', { name: '📇 Flashcards' }));

    await user.keyboard(' '); // le focus est encore sur l'onglet, comme dans la première version
    expect(screen.getByRole('group', { name: 'Noter la carte' })).toBeInTheDocument();
    await user.keyboard('1');
    expect(sauvegarde().fcProgress[1]).toMatchObject({ reps: 0 });
    await user.keyboard(' ');
    await user.keyboard('4');

    expect(screen.getByRole('heading', { name: 'Bravo !' })).toBeInTheDocument();
    expect(screen.getByText('Maîtrisées').previousElementSibling).toHaveTextContent('1');
  });
});

describe('QCM', () => {
  it('corrige chaque réponse, compte le score et propose de recommencer', async () => {
    const user = ouvrirLeRein();
    await user.click(screen.getByRole('button', { name: 'Le rein' }));
    await user.click(screen.getByRole('tab', { name: '✅ QCM' }));

    for (let i = 0; i < 2; i++) {
      const enonce = screen.getByRole('heading', { level: 3 }).textContent;
      const juste = enonce === 'La filtration est :' ? 'passive' : '99 %';
      const choix = i === 0 ? juste : screen.getAllByRole('button').find((b) => b.classList.contains('qcm-option') && b.textContent !== juste)!.textContent!;
      await user.click(screen.getByRole('button', { name: choix }));
      expect(screen.getByText(i === 0 ? '✅ Correct !' : '❌ Incorrect.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: juste })).toHaveClass('correct');
      await user.click(screen.getByRole('button', { name: 'Suivant →' }));
    }

    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText('50% de bonnes réponses')).toBeInTheDocument();
    expect(Object.keys(sauvegarde().qcmAnswers).sort()).toEqual(['1', '2']);

    await user.click(screen.getByRole('button', { name: '🔄 Recommencer' }));
    expect(screen.getByText('Question 1 / 2 — Score : 0')).toBeInTheDocument();
  });
});
