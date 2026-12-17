/**
 * Ce que l'appareil garde : la salle de l'apprenant jusqu'à minuit, la salle du formateur jusqu'à
 * « Fermer la salle ». Le stockage peut refuser (navigation privée) : tout reste alors en mémoire.
 */
import { valider, type Etat } from './modele';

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
}

export function lireApprenant(maintenant = Date.now()): SalleApprenant | null {
  const s = lire<SalleApprenant>(CLE_APPRENANT);
  if (!s || typeof s.code !== 'string' || !/^\d{4}$/.test(s.code) || !(s.expire > maintenant)) return null;
  return {
    code: s.code,
    expire: s.expire,
    etat: valider(s.etat, s.code, maintenant),
    vus: Array.isArray(s.vus) ? s.vus.filter((x) => typeof x === 'string').slice(0, 200) : [],
  };
}

export const ecrireApprenant = (s: SalleApprenant | null) => ecrire(CLE_APPRENANT, s);

export interface SalleFormateur {
  code: string;
  etat: Etat;
}

export function lireFormateur(): SalleFormateur | null {
  const s = lire<SalleFormateur>(CLE_FORMATEUR);
  const etat = s && valider(s.etat, s.code);
  return s && etat && !etat.ferme ? { code: s.code, etat } : null;
}

export const ecrireFormateur = (s: SalleFormateur | null) => ecrire(CLE_FORMATEUR, s);
