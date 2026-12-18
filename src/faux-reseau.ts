/**
 * Faux relais pour les tests de parcours (Playwright) : même interface que les vrais, mais les
 * messages passent par BroadcastChannel et les messages conservés par localStorage, entre les
 * onglets d'un même navigateur. Activé seulement si la page définit `window.__RELAIS_FAUX__`.
 * `window.__RELAIS_PANNES__` (indices 0 à 7) simule des relais injoignables.
 */
import type { Canal, EtatCanal, Ecoute } from './reseau';
import { RELAIS } from './reseau';

declare global {
  interface Window {
    __RELAIS_FAUX__?: boolean;
    __RELAIS_PANNES__?: number[];
  }
}

export const fauxActif = () => typeof window !== 'undefined' && window.__RELAIS_FAUX__ === true;

const enPanne = (i: number) => (window.__RELAIS_PANNES__ ?? []).includes(i);
const correspond = (motif: string, sujet: string) =>
  new RegExp(`^${motif.replace(/[.*?^${}()|[\]\\]/g, '\\$&').replace(/\+/g, '[^/]+')}$`).test(sujet);

export function canalFaux(index: number, motif: string, ecoute: Ecoute, boite?: string): Canal {
  const canalBc = new BroadcastChannel(`relais-faux-${index}`);
  let etat: EtatCanal = 'connexion';
  let dernier: { sujet: string; texte: string } | null = null;
  const sujetPublie = motif.includes('+') ? null : motif;
  const prefixe = `relais-faux:${index}:`;
  /** Boîte : les envois sont gardés (comme ntfy, 12 h) dans une liste, relue à la reconnexion. */
  const cleBoite = `relais-faux-boite:${index}:${boite}`;
  const relireBoite = () => {
    if (!boite || !ecoute.boite) return;
    for (const t of JSON.parse(localStorage.getItem(cleBoite) ?? '[]') as string[]) ecoute.boite(t);
  };

  const changer = (e: EtatCanal) => {
    if (e !== etat) {
      etat = e;
      ecoute.statut();
    }
  };
  const relireConserves = () => {
    for (let k = 0; k < localStorage.length; k++) {
      const cle = localStorage.key(k)!;
      if (!cle.startsWith(prefixe)) continue;
      const sujet = cle.slice(prefixe.length);
      if (correspond(motif, sujet)) ecoute.recevoir(localStorage.getItem(cle)!, sujet);
    }
    relireBoite();
  };
  const ecrire = (sujet: string, texte: string) => {
    localStorage.setItem(prefixe + sujet, texte);
    canalBc.postMessage({ sujet, texte });
  };

  canalBc.onmessage = (ev: MessageEvent<{ sujet: string; texte: string }>) => {
    if (enPanne(index)) return;
    if (boite && ev.data.sujet === boite) ecoute.boite?.(ev.data.texte);
    else if (correspond(motif, ev.data.sujet)) ecoute.recevoir(ev.data.texte, ev.data.sujet);
  };
  // Surveille les pannes simulées : un relais qui revient se comporte comme une reconnexion.
  const veille = window.setInterval(() => {
    if (enPanne(index)) return changer('hs');
    if (etat !== 'ok') {
      changer('ok');
      if (dernier) ecrire(dernier.sujet, dernier.texte);
      relireConserves();
    }
  }, 200);

  return {
    nom: RELAIS[index].nom,
    get etat() {
      return etat;
    },
    publier(texte) {
      if (!sujetPublie) return;
      dernier = { sujet: sujetPublie, texte };
      if (!enPanne(index)) ecrire(sujetPublie, texte);
    },
    deposer(texte) {
      if (!boite || enPanne(index)) return;
      const liste = JSON.parse(localStorage.getItem(cleBoite) ?? '[]') as string[];
      localStorage.setItem(cleBoite, JSON.stringify([...liste, texte].slice(-50)));
      canalBc.postMessage({ sujet: boite, texte });
    },
    relire() {
      if (!enPanne(index)) relireConserves();
    },
    fermer() {
      window.clearInterval(veille);
      canalBc.close();
    },
  };
}
