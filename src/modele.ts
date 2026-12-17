/**
 * Modèle de la salle : l'état complet diffusé par le formateur, sa validation et ses changements.
 * Logique pure, sans accès au navigateur ni au réseau.
 */

export type TypeContenu = 'lien' | 'texte' | 'code';

export interface Contenu {
  /** Identifiant unique (change quand le contenu est renvoyé en haut). */
  id: string;
  type: TypeContenu;
  /** Le texte tel que saisi (l'adresse pour un lien). */
  t: string;
  /** Heure d'envoi (ms). */
  h: number;
}

/** Le seul message d'une salle : conservé par chaque relais, la plus haute version l'emporte. */
export interface Etat {
  app: 'relais';
  v: 1;
  code: string;
  version: number;
  /** Heure de publication (ms) : une salle sans nouvelle depuis 24 h est libre. */
  ts: number;
  ferme?: boolean;
  /** Du plus récent au plus ancien. */
  contenus: Contenu[];
}

export const MAX_CONTENUS = 30;
export const MAX_CARACTERES = 2000;
export const MAX_OCTETS = 32 * 1024;
/** Une salle dont l'état n'a pas été republié depuis ce délai est considérée comme libre. */
export const DUREE_ACTIVE = 24 * 3600 * 1000;
/** Une version ne peut pas dépasser l'heure actuelle de plus d'un jour (parade aux versions géantes). */
const AVANCE_MAX = 24 * 3600 * 1000;

const TYPES: TypeContenu[] = ['lien', 'texte', 'code'];

export const estCode = (code: unknown): code is string => typeof code === 'string' && /^\d{4}$/.test(code);

/** Taille en octets d'une chaîne une fois encodée en UTF-8. */
export const octets = (texte: string) => new TextEncoder().encode(texte).length;

/** Adresse web à ouvrir : seulement http(s), sinon null. */
export function adresseSure(texte: string): string | null {
  const brut = texte.trim();
  const candidat = /^www\.\S+\.\S+$/i.test(brut) ? `https://${brut}` : brut;
  if (!/^https?:\/\/\S+$/i.test(candidat)) return null;
  try {
    const url = new URL(candidat);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

const COMMANDES = /^\s*(npm|npx|pnpm|yarn|git|pip|python3?|node|docker|ssh|sudo|curl|wget|winget|choco|cd|ls|mkdir|code)\s/;
const MOTS_CODE = /\b(const|let|var|function|def|class|import|return|SELECT|INSERT|UPDATE|DELETE|CREATE)\b/;

/**
 * Type deviné d'après le texte : une adresse seule → lien ; plusieurs lignes ou des caractères
 * de code → code ; sinon texte.
 */
export function deviner(texte: string): TypeContenu {
  const t = texte.trim();
  if (adresseSure(t)) return 'lien';
  if (t.includes('\n')) return 'code';
  if (/[{}]|=>|<\/?[a-z][^>]*>|\(\)|;\s*$|==|!=|&&|\|\|/i.test(t) || COMMANDES.test(t) || MOTS_CODE.test(t)) return 'code';
  return 'texte';
}

/** Identifiant court, assez unique pour une salle. */
export const nouvelId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** Version suivante : au moins l'heure actuelle, toujours plus grande que la précédente. */
export const versionSuivante = (precedente: number, maintenant = Date.now()) => Math.max(precedente + 1, maintenant);

export function etatVide(code: string, maintenant = Date.now()): Etat {
  return { app: 'relais', v: 1, code, version: maintenant, ts: maintenant, contenus: [] };
}

/**
 * Valide un état reçu d'un relais (forme et tailles) : null s'il n'est pas acceptable.
 * Un contenu reçu n'est jamais affiché sans être passé par ici.
 */
export function valider(x: unknown, codeAttendu?: string, maintenant = Date.now()): Etat | null {
  if (!x || typeof x !== 'object') return null;
  const e = x as Partial<Etat>;
  if (e.app !== 'relais' || e.v !== 1 || !estCode(e.code)) return null;
  if (codeAttendu !== undefined && e.code !== codeAttendu) return null;
  if (!Number.isSafeInteger(e.version) || (e.version as number) <= 0 || (e.version as number) > maintenant + AVANCE_MAX) return null;
  if (!Number.isFinite(e.ts)) return null;
  if (e.ferme !== undefined && typeof e.ferme !== 'boolean') return null;
  if (!Array.isArray(e.contenus) || e.contenus.length > MAX_CONTENUS) return null;
  const contenus: Contenu[] = [];
  const vus = new Set<string>();
  for (const c of e.contenus as unknown[]) {
    if (!c || typeof c !== 'object') return null;
    const { id, type, t, h } = c as Partial<Contenu>;
    if (typeof id !== 'string' || !/^[a-z0-9]{1,24}$/.test(id) || vus.has(id)) return null;
    if (!TYPES.includes(type as TypeContenu)) return null;
    if (typeof t !== 'string' || !t.trim() || t.length > MAX_CARACTERES) return null;
    if (!Number.isFinite(h)) return null;
    vus.add(id);
    contenus.push({ id, type: type as TypeContenu, t, h: h as number });
  }
  const etat: Etat = { app: 'relais', v: 1, code: e.code, version: e.version as number, ts: e.ts as number, contenus };
  if (e.ferme) etat.ferme = true;
  return octets(JSON.stringify(etat)) <= MAX_OCTETS ? etat : null;
}

/** Une salle encore occupée : état valide, non fermé, republié depuis moins de 24 h. */
export const estActive = (etat: Etat | null, maintenant = Date.now()) => !!etat && !etat.ferme && maintenant - etat.ts < DUREE_ACTIVE;

/** Même contenu (indépendamment de la version et de l'heure de publication). */
export const memeContenu = (a: Etat, b: Etat) =>
  !!a.ferme === !!b.ferme && JSON.stringify(a.contenus) === JSON.stringify(b.contenus);

/** Ramène l'état dans les limites : 30 contenus et 32 Ko au plus, en retirant les plus anciens. */
function borner(etat: Etat): { etat: Etat; retires: number } {
  const contenus = etat.contenus.slice(0, MAX_CONTENUS);
  let suivant = { ...etat, contenus };
  while (contenus.length > 1 && octets(JSON.stringify(suivant)) > MAX_OCTETS) {
    contenus.pop();
    suivant = { ...etat, contenus };
  }
  return { etat: suivant, retires: etat.contenus.length - contenus.length };
}

function changer(etat: Etat, contenus: Contenu[], maintenant: number) {
  return borner({ ...etat, ferme: undefined, contenus, version: versionSuivante(etat.version, maintenant), ts: maintenant });
}

/** Ajoute un contenu en haut. `retires` : anciens contenus retirés pour rester dans les limites. */
export function ajouter(etat: Etat, texte: string, type: TypeContenu = deviner(texte), maintenant = Date.now()) {
  const t = texte.trim();
  if (!t) throw new Error('Rien à envoyer.');
  if (t.length > MAX_CARACTERES) throw new Error(`Trop long : ${MAX_CARACTERES} caractères au plus.`);
  const sur = type === 'lien' ? adresseSure(t) : null;
  const contenu: Contenu = { id: nouvelId(), type: type === 'lien' && !sur ? 'texte' : type, t: sur ?? t, h: maintenant };
  return changer(etat, [contenu, ...etat.contenus], maintenant);
}

export const supprimer = (etat: Etat, id: string, maintenant = Date.now()) =>
  changer(etat, etat.contenus.filter((c) => c.id !== id), maintenant).etat;

/** Renvoie un contenu en haut : nouvel identifiant et nouvelle heure, il réapparaît comme nouveau. */
export function remonter(etat: Etat, id: string, maintenant = Date.now()): Etat {
  const c = etat.contenus.find((x) => x.id === id);
  if (!c) return etat;
  const autres = etat.contenus.filter((x) => x.id !== id);
  return changer(etat, [{ ...c, id: nouvelId(), h: maintenant }, ...autres], maintenant).etat;
}

export const toutEffacer = (etat: Etat, maintenant = Date.now()) => changer(etat, [], maintenant).etat;

export const fermer = (etat: Etat, maintenant = Date.now()): Etat => ({
  ...etat,
  contenus: [],
  ferme: true,
  version: versionSuivante(etat.version, maintenant),
  ts: maintenant,
});

/** Republication périodique : même contenu, heure de publication à jour. */
export const rafraichir = (etat: Etat, maintenant = Date.now()): Etat => ({ ...etat, ts: maintenant });

/**
 * Le formateur reçoit sur son propre sujet un état qui n'est pas le sien (version au moins égale,
 * contenu différent) : il reprend la main avec une version plus haute. Null : rien à faire.
 */
export function reprendre(mien: Etat, recu: Etat, maintenant = Date.now()): Etat | null {
  if (recu.version < mien.version) return null;
  if (memeContenu(mien, recu)) return recu.version > mien.version ? { ...mien, version: recu.version } : null;
  return { ...mien, version: versionSuivante(recu.version, maintenant), ts: maintenant };
}

/** Choisit un code libre, au hasard, parmi 1000 à 9999. */
export function tirerCode(occupes: Set<string>, hasard = Math.random): string {
  for (let i = 0; i < 200; i++) {
    const code = String(1000 + Math.floor(hasard() * 9000));
    if (!occupes.has(code)) return code;
  }
  return String(1000 + Math.floor(hasard() * 9000));
}
