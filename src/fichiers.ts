/**
 * Documents : chiffrés dans le navigateur puis déposés en pièces jointes sur les deux serveurs ntfy
 * (15 Mo par fichier, gardés 3 h, quota par adresse IP). L'apprenant télécharge depuis l'un, au
 * hasard, l'autre en secours, et vérifie l'empreinte avant de proposer le fichier.
 */
import { chiffrerFichier, dechiffrerFichier } from './chiffre';
import {
  extension,
  MAX_TAILLE_DOC,
  MESSAGE_TYPE_REFUSE,
  nettoyerNom,
  extensionPermise,
  nouvelId,
  SERVEURS_FICHIERS,
  type Fiche,
  type Source,
} from './modele';

export const sujetDocs = (code: string) => `skazy-relais-v1-${code}-docs`;

/** Conservation d'une pièce jointe sur les serveurs ntfy utilisés (3 h). */
export const DUREE_PIECE_JOINTE = 3 * 3600 * 1000;
/** Redépôt quand l'expiration est à moins de ce délai. */
export const AVANCE_REDEPOT = 30 * 60 * 1000;

export type Progres = (fraction: number) => void;

/** Taille lisible : « 850 Ko », « 2,4 Mo ». */
export function tailleLisible(octets: number): string {
  if (octets < 1024) return `${octets} o`;
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} Ko`;
  return `${(octets / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
}

/** Contrôle un fichier choisi : message d'erreur, ou null s'il convient. */
export function controler(f: { name: string; size: number }): string | null {
  if (!extensionPermise(nettoyerNom(f.name))) return `${nettoyerNom(f.name)} : ${MESSAGE_TYPE_REFUSE}`;
  if (f.size > MAX_TAILLE_DOC) return `${nettoyerNom(f.name)} : trop lourd pour Relais (${tailleLisible(MAX_TAILLE_DOC)} au plus). Déposez-le sur un Drive et envoyez le lien.`;
  return null;
}

function requete(
  methode: 'PUT' | 'GET',
  url: string,
  corps: Blob | null,
  progres?: Progres,
  entetes: Record<string, string> = {},
): Promise<XMLHttpRequest> {
  return new Promise((resoudre, rejeter) => {
    const xhr = new XMLHttpRequest();
    xhr.open(methode, url);
    xhr.timeout = 180_000;
    if (methode === 'GET') xhr.responseType = 'arraybuffer';
    for (const [k, v] of Object.entries(entetes)) xhr.setRequestHeader(k, v);
    const suivre = (ev: ProgressEvent) => {
      if (ev.lengthComputable && ev.total) progres?.(ev.loaded / ev.total);
    };
    if (methode === 'PUT') xhr.upload.onprogress = suivre;
    else xhr.onprogress = suivre;
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resoudre(xhr) : rejeter(new Error(String(xhr.status))));
    xhr.onerror = () => rejeter(new Error('réseau'));
    xhr.ontimeout = () => rejeter(new Error('délai'));
    xhr.send(corps);
  });
}

/** Dépose un fichier chiffré sur chaque serveur ntfy ; rend les sources obtenues (au moins une, sinon erreur). */
export async function deposer(code: string, chiffre: Uint8Array, progres?: Progres, maintenant = () => Date.now()): Promise<Source[]> {
  const parts = SERVEURS_FICHIERS.map(() => 0);
  const blob = new Blob([chiffre as BlobPart], { type: 'application/octet-stream' });
  const essais = SERVEURS_FICHIERS.map(async (base, i): Promise<Source> => {
    const xhr = await requete('PUT', `${base}/${sujetDocs(code)}`, blob, (f) => {
      parts[i] = f;
      progres?.(Math.max(...parts));
    }, { Filename: `${nouvelId()}.bin` });
    const rep = JSON.parse(xhr.responseText) as { attachment?: { url?: string; expires?: number } };
    const u = rep.attachment?.url;
    if (typeof u !== 'string' || !u.startsWith(`${base}/file/`)) throw new Error('réponse inattendue');
    const x = typeof rep.attachment?.expires === 'number' ? rep.attachment.expires * 1000 : maintenant() + DUREE_PIECE_JOINTE;
    return { u, x };
  });
  const resultats = await Promise.allSettled(essais);
  const sources = resultats.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (!sources.length) {
    const refus = resultats.some((r) => r.status === 'rejected' && /^(413|429|507)$/.test((r.reason as Error).message));
    throw new Error(
      refus
        ? 'Les serveurs de documents refusent le dépôt (quota atteint pour ce réseau). Réessayez plus tard ou envoyez un lien.'
        : 'Aucun serveur de documents joignable. Réessayez dans un instant.',
    );
  }
  progres?.(1);
  return sources;
}

/** Chiffre et dépose un fichier : sa fiche, et le fichier chiffré (que le formateur garde). */
export async function preparerFichier(code: string, fichier: File, progres?: Progres): Promise<{ fiche: Fiche; chiffre: Uint8Array }> {
  const erreur = controler(fichier);
  if (erreur) throw new Error(erreur);
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const { chiffre, cle, empreinte } = await chiffrerFichier(octets);
  const src = await deposer(code, chiffre, progres);
  return { fiche: { id: nouvelId(), nom: nettoyerNom(fichier.name), taille: octets.length, e: empreinte, k: cle, src }, chiffre };
}

const melanger = <T>(t: T[]) => t.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

/** Télécharge le fichier chiffré depuis une source encore valide (au hasard, puis les autres). */
export async function telechargerChiffre(fiche: Fiche, progres?: Progres, maintenant = Date.now()): Promise<Uint8Array> {
  const sources = fiche.src.filter((s) => s.x > maintenant);
  if (!sources.length) throw new Error('expire');
  let derniere: unknown;
  for (const s of melanger(sources)) {
    try {
      const xhr = await requete('GET', s.u, null, progres);
      return new Uint8Array(xhr.response as ArrayBuffer);
    } catch (e) {
      derniere = e;
    }
  }
  throw derniere instanceof Error ? derniere : new Error('réseau');
}

const caches = new Map<string, Promise<Uint8Array>>();

/** Fichier en clair, vérifié ; gardé en mémoire le temps de la page. */
export function obtenir(fiche: Fiche, progres?: Progres): Promise<Uint8Array> {
  const cle = `${fiche.id}:${fiche.e}`;
  let p = caches.get(cle);
  if (!p) {
    p = telechargerChiffre(fiche, progres).then((c) => dechiffrerFichier(c, fiche.k, fiche.e));
    caches.set(cle, p);
    p.catch(() => caches.delete(cle));
  }
  return p;
}

/** Fichier en clair fourni par l'appareil lui-même (le formateur a déjà le fichier). */
export function deposerEnCache(fiche: Fiche, clair: Uint8Array) {
  caches.set(`${fiche.id}:${fiche.e}`, Promise.resolve(clair));
}

export type Apercu = 'image' | 'pdf' | null;

const IMAGES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

/** Ce qui peut s'ouvrir dans le navigateur, d'après l'extension (le SVG n'en fait pas partie). */
export const apercu = (nom: string): Apercu => (IMAGES[extension(nom)] ? 'image' : extension(nom) === 'pdf' ? 'pdf' : null);

const commence = (o: Uint8Array, ...octets: number[]) => octets.every((b, i) => o[i] === b);

/** Type réel d'après les premiers octets : seules ces images et le PDF sont affichés, jamais le reste. */
export function typeReel(o: Uint8Array): string | null {
  if (commence(o, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (commence(o, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (commence(o, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (commence(o, 0x52, 0x49, 0x46, 0x46) && commence(o.subarray(8), 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (commence(o, 0x25, 0x50, 0x44, 0x46)) return 'application/pdf';
  return null;
}

/** Fait télécharger le fichier sous son nom, sans jamais l'afficher dans la page. */
export function enregistrer(nom: string, clair: Uint8Array) {
  const url = URL.createObjectURL(new Blob([clair as BlobPart], { type: 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Adresse `blob:` d'un fichier à afficher (image ou PDF vérifiés), ou null. */
export function adresseApercu(clair: Uint8Array): string | null {
  const type = typeReel(clair);
  return type ? URL.createObjectURL(new Blob([clair as BlobPart], { type })) : null;
}
