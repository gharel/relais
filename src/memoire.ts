/**
 * Ce que l'appareil garde : la salle de l'apprenant jusqu'à minuit, la salle du formateur jusqu'à
 * « Fermer la salle ». Le stockage peut refuser (navigation privée) : tout reste alors en mémoire.
 */
import type { Destinataire } from './boite';
import { nettoyerPrenom, nouvelId, validerContenu, valider, type Contenu, type Etat, type Sort } from './modele';

const CLE_APPRENANT = 'relais:apprenant';
const CLE_FORMATEUR = 'relais:formateur';

export function lire<T>(cle: string): T | null {
  try {
    const brut = localStorage.getItem(cle);
    return brut === null ? null : (JSON.parse(brut) as T);
  } catch {
    return null;
  }
}

export function ecrire(cle: string, valeur: unknown) {
  try {
    if (valeur === null) localStorage.removeItem(cle);
    else localStorage.setItem(cle, JSON.stringify(valeur));
    return true;
  } catch {
    return false;
  }
}

/** Minuit qui suit (heure locale). */
export function minuitSuivant(maintenant = Date.now()) {
  const d = new Date(maintenant);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

export interface SalleApprenant {
  code: string;
  expire: number;
  etat: Etat | null;
  /** Contenus déjà vus (pour ne surligner que les nouveaux). */
  vus: string[];
  /** Envois de l'apprenant, du plus récent au plus ancien. */
  envois?: EnvoiGarde[];
}

/** Un envoi de l'apprenant, gardé pour le renvoyer tant qu'il n'est pas accusé, et afficher son sort. */
export interface EnvoiGarde {
  id: string;
  pour: Destinataire;
  /** Résumé affiché dans « Mes envois ». */
  resume: string;
  /** Heure du dernier essai (ms) et nombre de renvois depuis. */
  h: number;
  n: number;
  /** L'envoi tel qu'il voyage (JSON) ; retiré une fois le sort connu. */
  texte?: string;
  sort?: Sort | 'perdu';
}

const envoiGarde = (x: unknown): x is EnvoiGarde => {
  const e = x as EnvoiGarde;
  return !!e && typeof e.id === 'string' && (e.pour === 'tous' || e.pour === 'formateur') && typeof e.resume === 'string' && Number.isFinite(e.h) && Number.isFinite(e.n);
};

export function lireApprenant(maintenant = Date.now()): SalleApprenant | null {
  const s = lire<SalleApprenant>(CLE_APPRENANT);
  if (!s || typeof s.code !== 'string' || !/^\d{4}$/.test(s.code) || !(s.expire > maintenant)) return null;
  return {
    code: s.code,
    expire: s.expire,
    etat: valider(s.etat, s.code, maintenant),
    vus: Array.isArray(s.vus) ? s.vus.filter((x) => typeof x === 'string').slice(0, 200) : [],
    envois: Array.isArray(s.envois) ? s.envois.filter(envoiGarde).slice(0, 20) : [],
  };
}

export const ecrireApprenant = (s: SalleApprenant | null) => ecrire(CLE_APPRENANT, s);

/** Envoi d'un apprenant gardé par le formateur : reçu (pour lui seul) ou en attente de validation. */
export interface Recu {
  /** Identifiant de l'envoi (celui des accusés). */
  id: string;
  contenu: Contenu;
}

export interface SalleFormateur {
  code: string;
  etat: Etat;
  recus?: Recu[];
  attente?: Recu[];
  /** Envois déjà traités (la boîte ntfy les rejoue pendant 12 h). */
  traites?: string[];
}

const recus = (x: unknown): Recu[] =>
  Array.isArray(x)
    ? x.flatMap((r) => {
        const c = validerContenu((r as Recu)?.contenu);
        return c && typeof (r as Recu).id === 'string' ? [{ id: (r as Recu).id, contenu: c }] : [];
      })
    : [];

export function lireFormateur(): SalleFormateur | null {
  const s = lire<SalleFormateur>(CLE_FORMATEUR);
  const etat = s && valider(s.etat, s.code);
  if (!s || !etat || etat.ferme) return null;
  return {
    code: s.code,
    etat,
    recus: recus(s.recus).slice(0, 100),
    attente: recus(s.attente).slice(0, 100),
    traites: Array.isArray(s.traites) ? s.traites.filter((x) => typeof x === 'string').slice(0, 500) : [],
  };
}

export const ecrireFormateur = (s: SalleFormateur | null) => ecrire(CLE_FORMATEUR, s);

const CLE_PRENOM = 'relais:prenom';
const CLE_APPAREIL = 'relais:appareil';

export const lirePrenom = () => nettoyerPrenom(lire<string>(CLE_PRENOM));
export const ecrirePrenom = (p: string) => ecrire(CLE_PRENOM, p);

/** Identifiant de l'appareil (au hasard, gardé) : le formateur limite le débit de chacun. */
export function appareil(): string {
  const a = lire<string>(CLE_APPAREIL);
  if (typeof a === 'string' && /^[a-z0-9]{1,24}$/.test(a)) return a;
  const nouveau = nouvelId();
  ecrire(CLE_APPAREIL, nouveau);
  return nouveau;
}
