/**
 * Faux relais pour les tests de parcours (Playwright) : même interface que les vrais, mais les
 * messages passent par BroadcastChannel et les messages conservés par localStorage, entre les
 * onglets d'un même navigateur. Activé seulement si la page définit `window.__RELAIS_FAUX__`.
 * `window.__RELAIS_PANNES__` (indices 0 à 7) simule des relais injoignables.
 */
import type { Canal, EtatCanal, Ecoute } from './reseau';
import { RELAIS, RELAIS_MQTT } from './reseau';

const versB64 = (o: Uint8Array) => btoa(String.fromCharCode(...o));
const depuisB64 = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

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
  /** Écran : relais MQTT seulement (indices 0 à 5), morceaux en base64 conservés dans localStorage. */
  const ecran = sujetPublie && index < RELAIS_MQTT.length ? sujetPublie.replace(/\/etat$/, '/ecran') : null;
  let ecouteEcran = false;
  let dernierEcran: Uint8Array[] | null | undefined;
  const cleEcran = (i: number) => `relais-faux-ecran:${index}:${ecran}/${i}`;
  /** Signes de vie : relais MQTT seulement, non conservés. */
  const presence = sujetPublie && index < RELAIS_MQTT.length ? sujetPublie.replace(/\/etat$/, '/presence') : null;
  let signe: string | null = null;
  const ecrireEcran = () => {
    if (!ecran || dernierEcran === undefined) return;
    for (let i = 1; i <= 8; i++) {
      const m = dernierEcran?.[i - 1];
      if (m) localStorage.setItem(cleEcran(i), versB64(m));
      else localStorage.removeItem(cleEcran(i));
      if (m) canalBc.postMessage({ sujet: `${ecran}/${i}`, ecran: versB64(m) });
    }
  };
  const relireEcran = () => {
    if (!ecran || !ecouteEcran) return;
    for (let i = 1; i <= 8; i++) {
      const b = localStorage.getItem(cleEcran(i));
      if (b) ecoute.ecran?.(depuisB64(b));
    }
  };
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
    relireEcran();
  };
  const ecrire = (sujet: string, texte: string) => {
    localStorage.setItem(prefixe + sujet, texte);
    canalBc.postMessage({ sujet, texte });
  };

  canalBc.onmessage = (ev: MessageEvent<{ sujet: string; texte: string; ecran?: string }>) => {
    if (enPanne(index)) return;
    if (ev.data.ecran !== undefined) {
      if (ecran && ecouteEcran && ev.data.sujet.startsWith(`${ecran}/`)) ecoute.ecran?.(depuisB64(ev.data.ecran));
      return;
    }
    if (presence && ev.data.sujet === presence) ecoute.presence?.(ev.data.texte);
    else if (boite && ev.data.sujet === boite) ecoute.boite?.(ev.data.texte);
    else if (correspond(motif, ev.data.sujet)) ecoute.recevoir(ev.data.texte, ev.data.sujet);
  };
  // Surveille les pannes simulées : un relais qui revient se comporte comme une reconnexion.
  const veille = window.setInterval(() => {
    if (enPanne(index)) return changer('hs');
    if (etat !== 'ok') {
      changer('ok');
      if (dernier) ecrire(dernier.sujet, dernier.texte);
      if (presence && signe !== null) canalBc.postMessage({ sujet: presence, texte: signe });
      ecrireEcran();
      relireConserves();
    }
  }, 200);

  return {
    nom: RELAIS[index].nom,
    get etat() {
      return etat;
    },
    porteEcran: ecran !== null,
    publier(texte) {
      if (!sujetPublie) return;
      dernier = { sujet: sujetPublie, texte };
      if (!enPanne(index)) ecrire(sujetPublie, texte);
    },
    publierEcran(morceaux) {
      dernierEcran = morceaux;
      if (!enPanne(index)) ecrireEcran();
    },
    ecouterEcran(oui) {
      ecouteEcran = oui;
      if (oui && !enPanne(index) && etat === 'ok') relireEcran();
    },
    deposer(texte) {
      if (!boite || enPanne(index)) return;
      const liste = JSON.parse(localStorage.getItem(cleBoite) ?? '[]') as string[];
      localStorage.setItem(cleBoite, JSON.stringify([...liste, texte].slice(-50)));
      canalBc.postMessage({ sujet: boite, texte });
    },
    signaler(texte) {
      if (!presence) return;
      signe = texte;
      if (!enPanne(index)) canalBc.postMessage({ sujet: presence, texte });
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
