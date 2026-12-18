/**
 * Apprenants connectés (spec 004) : chaque appareil d'apprenant publie un signe de vie toutes les
 * 30 s sur les relais MQTT ; le formateur compte les identifiants vus depuis 90 s (logique pure).
 */
import { fauxActif } from './faux-reseau';

export const PERIODE_PRESENCE = 30_000;
export const FENETRE_PRESENCE = 90_000;
/** Au-delà, les nouveaux identifiants sont ignorés (protection contre un envoi en masse). */
export const MAX_PRESENTS = 500;
const MAX_OCTETS = 100;

declare global {
  interface Window {
    /** Tests seulement (faux relais) : délais raccourcis. */
    __RELAIS_PRESENCE__?: { periode: number; fenetre: number };
  }
}

/** Délais en vigueur : ceux de la spec, ou ceux d'un test sur de faux relais. */
export function delaisPresence(): { periode: number; fenetre: number } {
  const essai = typeof window !== 'undefined' && fauxActif() ? window.__RELAIS_PRESENCE__ : undefined;
  return essai ?? { periode: PERIODE_PRESENCE, fenetre: FENETRE_PRESENCE };
}

/** Le signe de vie d'un appareil. */
export const signePresence = (ap: string) => JSON.stringify({ ap });

/** Identifiant de l'appareil d'un signe de vie reçu, ou null s'il est mal formé. */
export function lirePresence(texte: string): string | null {
  if (typeof texte !== 'string' || texte.length > MAX_OCTETS) return null;
  try {
    const o = JSON.parse(texte) as unknown;
    if (!o || typeof o !== 'object') return null;
    const ap = (o as { ap?: unknown }).ap;
    return typeof ap === 'string' && /^[a-z0-9]{1,24}$/.test(ap) ? ap : null;
  } catch {
    return null;
  }
}
