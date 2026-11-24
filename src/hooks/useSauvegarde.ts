import { useCallback, useEffect, useState } from 'react';
import type { Sauvegarde } from '../types';
import { chargerDepuisNavigateur, enregistrerDansNavigateur } from '../lib/stockage';

/** Progression de l'utilisatrice, relue au démarrage et réécrite à chaque changement. */
export function useSauvegarde(): [Sauvegarde, (modifier: (s: Sauvegarde) => Sauvegarde) => void] {
  const [sauvegarde, setSauvegarde] = useState<Sauvegarde>(chargerDepuisNavigateur);

  // Première écriture au démarrage : retire de l'ancienne sauvegarde la clé d'API
  // et l'historique du Quiz IA, sans toucher à la progression.
  useEffect(() => {
    enregistrerDansNavigateur(sauvegarde);
  }, [sauvegarde]);

  const modifier = useCallback((f: (s: Sauvegarde) => Sauvegarde) => setSauvegarde(f), []);
  return [sauvegarde, modifier];
}
