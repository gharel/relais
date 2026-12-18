/**
 * Envois des apprenants : déposés dans la boîte de la salle (MQTT non conservé et ntfy gardé 12 h),
 * lus par l'appareil du formateur seulement, qui les contrôle puis les publie dans l'état ou les
 * garde pour lui. Logique pure, sans réseau.
 */
import { nettoyerPrenom, validerContenu, estCode, type Contenu, type ReglageEnvois, type Sort } from './modele';

export type Destinataire = 'tous' | 'formateur';

/** Ce que contient un envoi (en clair pour la salle, chiffré pour le formateur). */
export interface Corps {
  de: string;
  contenu: Contenu;
}

/** Un envoi tel qu'il voyage dans la boîte. */
export interface Envoi {
  app: 'relais';
  v: 2;
  code: string;
  /** Identifiant de l'envoi (repris dans les accusés). */
  id: string;
  /** Identifiant d'appareil de l'apprenant (pour limiter le débit). */
  ap: string;
  pour: Destinataire;
  h: number;
  /** Envoi à la salle : en clair. */
  corps?: Corps;
  /** Envoi au formateur : le corps chiffré pour sa clé publique. */
  x?: string;
}

const ID = /^[a-z0-9]{1,24}$/;
export const MAX_CHIFFRE = 48 * 1024;

export function validerCorps(x: unknown): Corps | null {
  if (!x || typeof x !== 'object') return null;
  const { de, contenu } = x as Partial<Corps>;
  const prenom = nettoyerPrenom(de);
  const c = validerContenu(contenu);
  if (!prenom || prenom !== de || !c || c.de !== prenom) return null;
  return { de: prenom, contenu: c };
}

/** Envoi reçu dans la boîte, contrôlé ; null s'il n'est pas acceptable. */
export function validerEnvoi(x: unknown, code: string): Envoi | null {
  if (!x || typeof x !== 'object') return null;
  const e = x as Partial<Envoi>;
  if (e.app !== 'relais' || e.v !== 2 || !estCode(e.code) || e.code !== code) return null;
  if (typeof e.id !== 'string' || !ID.test(e.id) || typeof e.ap !== 'string' || !ID.test(e.ap)) return null;
  if (!Number.isFinite(e.h)) return null;
  const base = { app: 'relais' as const, v: 2 as const, code, id: e.id, ap: e.ap, h: e.h as number };
  if (e.pour === 'tous') {
    const corps = validerCorps(e.corps);
    return corps && e.x === undefined ? { ...base, pour: 'tous', corps } : null;
  }
  if (e.pour === 'formateur') {
    if (typeof e.x !== 'string' || !e.x || e.x.length > MAX_CHIFFRE || !/^[A-Za-z0-9_.-]+$/.test(e.x) || e.corps !== undefined) return null;
    return { ...base, pour: 'formateur', x: e.x };
  }
  return null;
}

/** Ce que l'appareil du formateur fait d'un envoi, selon le réglage de la salle. */
export function decider(pour: Destinataire, reglage: ReglageEnvois): 'refuser' | 'recevoir' | 'attendre' | 'publier' {
  if (reglage === 'ferme') return 'refuser';
  if (pour === 'formateur') return 'recevoir';
  if (reglage === 'formateur') return 'refuser';
  return reglage === 'valides' ? 'attendre' : 'publier';
}

export const SORT_DECISION = { refuser: 'x', recevoir: 'r', attendre: 'a', publier: 'p' } as const satisfies Record<string, Sort>;

/** Débit d'un appareil : 1 envoi toutes les 10 s, 20 par heure. */
export class Debit {
  private envois = new Map<string, number[]>();

  constructor(
    private intervalle = 10_000,
    private parHeure = 20,
  ) {}

  /** Vrai si l'envoi est accepté (il est alors compté). */
  accepter(appareil: string, maintenant = Date.now()): boolean {
    const liste = (this.envois.get(appareil) ?? []).filter((t) => maintenant - t < 3600_000);
    const dernier = liste[liste.length - 1];
    if ((dernier !== undefined && maintenant - dernier < this.intervalle) || liste.length >= this.parHeure) {
      this.envois.set(appareil, liste);
      return false;
    }
    liste.push(maintenant);
    this.envois.set(appareil, liste);
    return true;
  }
}

/** Libellé du sort d'un envoi, côté apprenant. */
export const LIBELLE_SORT: Record<Sort | 'envoi' | 'perdu', string> = {
  envoi: 'Envoi…',
  r: 'Reçu par le formateur',
  a: 'En attente de validation',
  p: 'Publié',
  x: 'Refusé',
  d: 'Doucement : réessayez dans un instant.',
  perdu: 'Non remis',
};

/** Délais de renvoi d'un envoi sans accusé : 10 s, 30 s, 1 min, puis chaque minute, 10 min au plus. */
export const DELAIS_RENVOI = [10_000, 30_000, 60_000, 120_000, 180_000, 240_000, 300_000, 360_000, 420_000, 480_000, 540_000];
export const ABANDON = 600_000;
