import { CLE_STOCKAGE, chargerDepuisNavigateur, ecrireSauvegarde, lireSauvegarde, sauvegardeVide } from './stockage';

// Sauvegarde telle que l'écrivait la première version de l'application.
const ANCIENNE = JSON.stringify({
  statuses: { 1: 'completed', 6: 'inprogress' },
  fcProgress: { 61: { reps: 2, ef: 2.6, interval: 6, next: 1_800_000_000_000 } },
  qcmAnswers: { 46: 1, 201: 0 },
  apiKey: 'sk-ant-exemple',
  apiModel: 'claude-haiku-4-5',
  quizMessages: { 6: [{ role: 'user', content: 'Pose-moi une question sur ce cours.' }] },
});

describe('lireSauvegarde', () => {
  it('reprend la progression enregistrée par la première version', () => {
    expect(lireSauvegarde(ANCIENNE)).toEqual({
      statuses: { 1: 'completed', 6: 'inprogress' },
      fcProgress: { 61: { reps: 2, ef: 2.6, interval: 6, next: 1_800_000_000_000 } },
      qcmAnswers: { 46: 1, 201: 0 },
    });
  });

  it('repart de zéro si la sauvegarde est absente ou illisible', () => {
    expect(lireSauvegarde(null)).toEqual(sauvegardeVide());
    expect(lireSauvegarde('{pas du json')).toEqual(sauvegardeVide());
    expect(lireSauvegarde('[1,2]')).toEqual(sauvegardeVide());
  });

  it('ignore les entrées mal formées sans perdre les autres', () => {
    const s = lireSauvegarde(
      JSON.stringify({
        statuses: { 1: 'termine', 2: 'completed' },
        fcProgress: { 3: { reps: 1 }, x: { reps: 1, ef: 2, interval: 1, next: 0 } },
        qcmAnswers: { 4: '1', 5: 2 },
      }),
    );
    expect(s).toEqual({ statuses: { 2: 'completed' }, fcProgress: {}, qcmAnswers: { 5: 2 } });
  });
});

describe('ecrireSauvegarde', () => {
  it("n'écrit que la progression : la clé d'API et l'historique du quiz disparaissent", () => {
    const ecrit = JSON.parse(ecrireSauvegarde(lireSauvegarde(ANCIENNE)));
    expect(Object.keys(ecrit).sort()).toEqual(['fcProgress', 'qcmAnswers', 'statuses']);
    expect(JSON.stringify(ecrit)).not.toContain('sk-ant');
  });
});

describe('chargerDepuisNavigateur', () => {
  it('lit la clé « shanoe » du navigateur', () => {
    localStorage.setItem(CLE_STOCKAGE, ANCIENNE);
    expect(chargerDepuisNavigateur().qcmAnswers).toEqual({ 46: 1, 201: 0 });
  });
});
