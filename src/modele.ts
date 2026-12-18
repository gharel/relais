/**
 * Modèle de la salle : l'état complet diffusé par le formateur, sa validation et ses changements.
 * Logique pure, sans accès au navigateur ni au réseau.
 */

export type TypeContenu = 'lien' | 'texte' | 'code' | 'documents';

/** Une copie d'un document chiffré, déposée en pièce jointe sur un serveur ntfy. */
export interface Source {
  /** Adresse du fichier chiffré (`https://<serveur>/file/<id>`). */
  u: string;
  /** Heure d'expiration (ms). */
  x: number;
}

/** Fiche d'un document : le fichier lui-même n'est pas dans l'état, seulement de quoi l'obtenir. */
export interface Fiche {
  id: string;
  nom: string;
  /** Taille du fichier en clair (octets). */
  taille: number;
  /** Empreinte SHA-256 du fichier en clair (hexadécimal). */
  e: string;
  /** Clé AES-GCM 256 (base64url). */
  k: string;
  src: Source[];
}

export interface Contenu {
  /** Identifiant unique (change quand le contenu est renvoyé en haut). */
  id: string;
  type: TypeContenu;
  /** Le texte tel que saisi (l'adresse pour un lien, la légende, éventuellement vide, des documents). */
  t: string;
  /** Heure d'envoi (ms). */
  h: number;
  /** Prénom de l'apprenant qui l'a envoyé ; absent : le formateur. */
  de?: string;
  /** Documents (type `documents`). */
  docs?: Fiche[];
}

/** Envois des apprenants : fermés, au formateur seulement, à la salle après validation, à la salle directement. */
export type ReglageEnvois = 'ferme' | 'formateur' | 'valides' | 'tous';
export const REGLAGE_DEFAUT: ReglageEnvois = 'valides';
const REGLAGES: ReglageEnvois[] = ['ferme', 'formateur', 'valides', 'tous'];

/** Sort d'un envoi d'apprenant : reçu (par le formateur), attente (de validation), publié, refusé, débit dépassé. */
export type Sort = 'r' | 'a' | 'p' | 'x' | 'd';
const SORTS: Sort[] = ['r', 'a', 'p', 'x', 'd'];
export interface Accuse {
  id: string;
  s: Sort;
}

/** Clé publique ECDH P-256 du formateur (coordonnées base64url). */
export interface ClePublique {
  x: string;
  y: string;
}

/** Le seul message d'une salle : conservé par chaque relais, la plus haute version l'emporte. */
export interface Etat {
  app: 'relais';
  v: 2;
  code: string;
  version: number;
  /** Heure de publication (ms) : une salle sans nouvelle depuis 24 h est libre. */
  ts: number;
  ferme?: boolean;
  /** Du plus récent au plus ancien. */
  contenus: Contenu[];
  /** Réglage des envois des apprenants (absent : réglage par défaut). */
  envois?: ReglageEnvois;
  /** Clé publique du formateur, pour les envois qui lui sont réservés. */
  cle?: ClePublique;
  /** Envois des apprenants traités, du plus récent au plus ancien. */
  accuses?: Accuse[];
  /** Partage d'écran en cours : heure de début (ms). */
  ecran?: number;
}

export const MAX_CONTENUS = 30;
export const MAX_CARACTERES = 2000;
export const MAX_OCTETS = 32 * 1024;
export const MAX_DOCS = 10;
export const MAX_TAILLE_DOC = 10 * 1024 * 1024;
/** Documents en ligne dans une salle (le quota d'un serveur ntfy est de 100 Mo par adresse IP). */
export const MAX_TAILLE_SALLE = 80 * 1024 * 1024;
export const MAX_ACCUSES = 100;
export const MAX_PRENOM = 30;
/** Serveurs autorisés pour les documents (pièces jointes ntfy). */
export const SERVEURS_FICHIERS = ['https://ntfy.adminforge.de', 'https://push.tchncs.de'];

/** Extensions autorisées (spec 002, liste fermée du 18 décembre 2026). */
export const EXTENSIONS = [
  'pdf', 'txt', 'md', 'csv', 'rtf', 'odt', 'ods', 'odp', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'svg',
  'zip',
  'html', 'css', 'js', 'ts', 'json', 'xml', 'sql', 'py', 'php', 'java', 'c', 'cpp', 'cs', 'sh', 'yml', 'yaml',
];
export const extension = (nom: string) => (/\.([a-z0-9]{1,5})$/i.exec(nom)?.[1] ?? '').toLowerCase();
export const extensionPermise = (nom: string) => EXTENSIONS.includes(extension(nom));
export const MESSAGE_TYPE_REFUSE = 'Type de fichier non accepté : PDF, Office, texte, images, ZIP ou code.';

/** Nom de fichier nettoyé : sans chemin ni caractère de contrôle, 120 caractères au plus (extension gardée). */
export function nettoyerNom(nom: string): string {
  let n = nom.split(/[\\/]/).pop() ?? '';
  n = n.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  if (n.length > 120) {
    const ext = extension(n);
    n = ext ? `${n.slice(0, 119 - ext.length).trim()}.${ext}` : n.slice(0, 120);
  }
  return n || 'document';
}

/** Prénom nettoyé (1 à 30 caractères), ou null. */
export function nettoyerPrenom(prenom: unknown): string | null {
  if (typeof prenom !== 'string') return null;
  const p = prenom.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  return p.length >= 1 && p.length <= MAX_PRENOM ? p : null;
}

/** Une salle dont l'état n'a pas été republié depuis ce délai est considérée comme libre. */
export const DUREE_ACTIVE = 24 * 3600 * 1000;
/** Une version ne peut pas dépasser l'heure actuelle de plus d'un jour (parade aux versions géantes). */
const AVANCE_MAX = 24 * 3600 * 1000;

const TYPES: TypeContenu[] = ['lien', 'texte', 'code', 'documents'];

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
  return { app: 'relais', v: 2, code, version: maintenant, ts: maintenant, contenus: [] };
}

const ID = /^[a-z0-9]{1,24}$/;
const B64URL = /^[A-Za-z0-9_-]+$/;

/** Fiche de document valide, ou null : nom permis, taille, empreinte, clé, sources sur les serveurs connus. */
export function validerFiche(x: unknown): Fiche | null {
  if (!x || typeof x !== 'object') return null;
  const { id, nom, taille, e, k, src } = x as Partial<Fiche>;
  if (typeof id !== 'string' || !ID.test(id)) return null;
  if (typeof nom !== 'string' || !nom || nom.length > 120 || nettoyerNom(nom) !== nom || !extensionPermise(nom)) return null;
  if (!Number.isSafeInteger(taille) || (taille as number) < 0 || (taille as number) > MAX_TAILLE_DOC) return null;
  if (typeof e !== 'string' || !/^[0-9a-f]{64}$/.test(e)) return null;
  if (typeof k !== 'string' || k.length !== 43 || !B64URL.test(k)) return null;
  if (!Array.isArray(src) || src.length > SERVEURS_FICHIERS.length) return null;
  const sources: Source[] = [];
  for (const s of src as unknown[]) {
    if (!s || typeof s !== 'object') return null;
    const { u, x: exp } = s as Partial<Source>;
    if (typeof u !== 'string' || u.length > 200 || !Number.isFinite(exp)) return null;
    if (!SERVEURS_FICHIERS.some((base) => new RegExp(`^${base.replace(/\./g, '\\.')}/file/[A-Za-z0-9]{1,40}(\\.[a-z0-9]{1,8})?$`).test(u))) return null;
    sources.push({ u, x: exp as number });
  }
  return { id, nom, taille: taille as number, e, k, src: sources };
}

/** Contenu valide (texte, lien, code ou documents), ou null. */
export function validerContenu(c: unknown): Contenu | null {
  if (!c || typeof c !== 'object') return null;
  const { id, type, t, h, de, docs } = c as Partial<Contenu>;
  if (typeof id !== 'string' || !ID.test(id)) return null;
  if (!TYPES.includes(type as TypeContenu)) return null;
  if (typeof t !== 'string' || t.length > MAX_CARACTERES) return null;
  if (type !== 'documents' && !t.trim()) return null;
  if (!Number.isFinite(h)) return null;
  const contenu: Contenu = { id, type: type as TypeContenu, t, h: h as number };
  if (de !== undefined) {
    const p = nettoyerPrenom(de);
    if (p === null || p !== de) return null;
    contenu.de = p;
  }
  if (type === 'documents') {
    if (!Array.isArray(docs) || !docs.length || docs.length > MAX_DOCS) return null;
    const fiches = docs.map(validerFiche);
    if (fiches.some((f) => !f) || new Set(fiches.map((f) => f!.id)).size !== fiches.length) return null;
    contenu.docs = fiches as Fiche[];
  } else if (docs !== undefined) return null;
  return contenu;
}

/**
 * Valide un état reçu d'un relais (forme et tailles) : null s'il n'est pas acceptable.
 * Un contenu reçu n'est jamais affiché sans être passé par ici.
 */
export function valider(x: unknown, codeAttendu?: string, maintenant = Date.now()): Etat | null {
  if (!x || typeof x !== 'object') return null;
  const e = x as Partial<Etat>;
  if (e.app !== 'relais' || ((e.v as number) !== 1 && e.v !== 2) || !estCode(e.code)) return null;
  if (codeAttendu !== undefined && e.code !== codeAttendu) return null;
  if (!Number.isSafeInteger(e.version) || (e.version as number) <= 0 || (e.version as number) > maintenant + AVANCE_MAX) return null;
  if (!Number.isFinite(e.ts)) return null;
  if (e.ferme !== undefined && typeof e.ferme !== 'boolean') return null;
  if (!Array.isArray(e.contenus) || e.contenus.length > MAX_CONTENUS) return null;
  const contenus: Contenu[] = [];
  const vus = new Set<string>();
  for (const brut of e.contenus as unknown[]) {
    const c = validerContenu(brut);
    if (!c || vus.has(c.id)) return null;
    vus.add(c.id);
    contenus.push(c);
  }
  const etat: Etat = { app: 'relais', v: 2, code: e.code, version: e.version as number, ts: e.ts as number, contenus };
  if (e.ferme) etat.ferme = true;
  if (e.envois !== undefined) {
    if (!REGLAGES.includes(e.envois)) return null;
    etat.envois = e.envois;
  }
  if (e.cle !== undefined) {
    const { x: cx, y: cy } = (e.cle ?? {}) as Partial<ClePublique>;
    if (typeof cx !== 'string' || typeof cy !== 'string' || cx.length !== 43 || cy.length !== 43 || !B64URL.test(cx) || !B64URL.test(cy)) return null;
    etat.cle = { x: cx, y: cy };
  }
  if (e.ecran !== undefined) {
    if (!Number.isSafeInteger(e.ecran) || (e.ecran as number) <= 0) return null;
    etat.ecran = e.ecran;
  }
  if (e.accuses !== undefined) {
    if (!Array.isArray(e.accuses) || e.accuses.length > MAX_ACCUSES) return null;
    const accuses: Accuse[] = [];
    for (const a of e.accuses as unknown[]) {
      const { id, s } = (a ?? {}) as Partial<Accuse>;
      if (typeof id !== 'string' || !ID.test(id) || !SORTS.includes(s as Sort)) return null;
      accuses.push({ id, s: s as Sort });
    }
    etat.accuses = accuses;
  }
  return octets(JSON.stringify(etat)) <= MAX_OCTETS ? etat : null;
}

/** Une salle encore occupée : état valide, non fermé, republié depuis moins de 24 h. */
export const estActive = (etat: Etat | null, maintenant = Date.now()) => !!etat && !etat.ferme && maintenant - etat.ts < DUREE_ACTIVE;

/** Même contenu (indépendamment de la version et de l'heure de publication). */
export const memeContenu = (a: Etat, b: Etat) =>
  !!a.ferme === !!b.ferme &&
  JSON.stringify([a.contenus, a.envois ?? null, a.cle ?? null, a.accuses ?? [], a.ecran ?? null]) ===
    JSON.stringify([b.contenus, b.envois ?? null, b.cle ?? null, b.accuses ?? [], b.ecran ?? null]);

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

/**
 * Prépare un contenu à partir d'une saisie : texte deviné ou imposé, ou documents avec leur légende.
 * Lève une erreur lisible si la saisie ne convient pas.
 */
export function preparerContenu(
  texte: string,
  type: TypeContenu = deviner(texte),
  options: { docs?: Fiche[]; de?: string; maintenant?: number } = {},
): Contenu {
  const { docs, de, maintenant = Date.now() } = options;
  const t = texte.trim();
  if (t.length > MAX_CARACTERES) throw new Error(`Trop long : ${MAX_CARACTERES} caractères au plus.`);
  let contenu: Contenu;
  if (docs?.length) {
    if (docs.length > MAX_DOCS) throw new Error(`${MAX_DOCS} documents au plus par envoi.`);
    contenu = { id: nouvelId(), type: 'documents', t, h: maintenant, docs };
  } else {
    if (!t) throw new Error('Rien à envoyer.');
    const sur = type === 'lien' ? adresseSure(t) : null;
    const choisi = type === 'documents' || (type === 'lien' && !sur) ? 'texte' : type;
    contenu = { id: nouvelId(), type: choisi, t: sur ?? t, h: maintenant };
  }
  if (de !== undefined) {
    const p = nettoyerPrenom(de);
    if (!p) throw new Error(`Prénom : 1 à ${MAX_PRENOM} caractères.`);
    contenu.de = p;
  }
  return contenu;
}

/** Ajoute un contenu prêt en haut. `retires` : anciens contenus retirés pour rester dans les limites. */
export const ajouterContenu = (etat: Etat, contenu: Contenu, maintenant = Date.now()) =>
  changer(etat, [contenu, ...etat.contenus], maintenant);

/** Ajoute un contenu en haut. `retires` : anciens contenus retirés pour rester dans les limites. */
export function ajouter(etat: Etat, texte: string, type: TypeContenu = deviner(texte), maintenant = Date.now()) {
  return ajouterContenu(etat, preparerContenu(texte, type, { maintenant }), maintenant);
}

/** Change une partie de l'état autre que les contenus (réglage, clé, accusés) : nouvelle version. */
export function regler(etat: Etat, changement: Partial<Pick<Etat, 'envois' | 'cle' | 'accuses' | 'ecran'>>, maintenant = Date.now()): Etat {
  return { ...etat, ...changement, version: versionSuivante(etat.version, maintenant), ts: maintenant };
}

/** Note le sort d'un envoi d'apprenant en tête des accusés (100 au plus). */
export function accuser(etat: Etat, id: string, s: Sort, maintenant = Date.now()): Etat {
  const accuses = [{ id, s }, ...(etat.accuses ?? []).filter((a) => a.id !== id)].slice(0, MAX_ACCUSES);
  return regler(etat, { accuses }, maintenant);
}

/** Remplace les fiches d'un document (nouvelles sources après un redépôt), sans changer l'ordre. */
export function majFiche(etat: Etat, fiche: Fiche, maintenant = Date.now()): Etat {
  let change = false;
  const contenus = etat.contenus.map((c) => {
    if (!c.docs?.some((f) => f.id === fiche.id)) return c;
    change = true;
    return { ...c, docs: c.docs.map((f) => (f.id === fiche.id ? fiche : f)) };
  });
  return change ? { ...etat, contenus, version: versionSuivante(etat.version, maintenant), ts: maintenant } : etat;
}

/** Toutes les fiches de documents de l'état. */
export const fiches = (etat: Etat) => etat.contenus.flatMap((c) => c.docs ?? []);

/** Taille totale des documents en ligne dans la salle. */
export const tailleDocuments = (etat: Etat) => fiches(etat).reduce((n, f) => n + f.taille, 0);

/** Expiration la plus tardive des sources d’une fiche ; 0 si aucune. */
export const expiration = (f: Fiche) => Math.max(0, ...f.src.map((s) => s.x));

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
  accuses: undefined,
  ecran: undefined,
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
