/**
 * Chiffrement dans le navigateur (WebCrypto) :
 * - documents : AES-GCM 256, une clé tirée au hasard par document, empreinte SHA-256 du fichier en clair ;
 * - envois réservés au formateur : ECDH P-256 (clé éphémère de l'apprenant, clé publique du formateur)
 *   puis AES-GCM. Seul l'appareil du formateur, qui garde sa clé privée, peut les lire.
 */
import type { ClePublique } from './modele';

const sub = () => globalThis.crypto.subtle;

export function versB64url(o: Uint8Array): string {
  let s = '';
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function depuisB64url(b: string): Uint8Array {
  const s = b.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
}

const hex = (o: ArrayBuffer) => [...new Uint8Array(o)].map((x) => x.toString(16).padStart(2, '0')).join('');

export const empreinte = async (octets: Uint8Array) => hex(await sub().digest('SHA-256', octets as BufferSource));

export interface FichierChiffre {
  /** Vecteur d'initialisation (12 octets) suivi du texte chiffré. */
  chiffre: Uint8Array;
  cle: string;
  empreinte: string;
}

export async function chiffrerFichier(octets: Uint8Array): Promise<FichierChiffre> {
  const brute = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const cle = await sub().importKey('raw', brute as BufferSource, 'AES-GCM', false, ['encrypt']);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await sub().encrypt({ name: 'AES-GCM', iv }, cle, octets as BufferSource));
  const chiffre = new Uint8Array(12 + ct.length);
  chiffre.set(iv);
  chiffre.set(ct, 12);
  return { chiffre, cle: versB64url(brute), empreinte: await empreinte(octets) };
}

/** Déchiffre et vérifie l'empreinte ; lève une erreur si le fichier a été abîmé ou remplacé. */
export async function dechiffrerFichier(chiffre: Uint8Array, cle: string, attendue: string): Promise<Uint8Array> {
  const k = await sub().importKey('raw', depuisB64url(cle) as BufferSource, 'AES-GCM', false, ['decrypt']);
  const clair = new Uint8Array(await sub().decrypt({ name: 'AES-GCM', iv: chiffre.subarray(0, 12) as BufferSource }, k, chiffre.subarray(12) as BufferSource));
  if ((await empreinte(clair)) !== attendue) throw new Error('Empreinte différente');
  return clair;
}

const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const;

/** Paire de clés du formateur : la clé privée n'est pas exportable. */
export const nouvellePaire = () => sub().generateKey(ECDH, false, ['deriveKey']) as Promise<CryptoKeyPair>;

export async function exporterPublique(cle: CryptoKey): Promise<ClePublique> {
  const jwk = await sub().exportKey('jwk', cle);
  return { x: jwk.x!, y: jwk.y! };
}

const importerPublique = (c: ClePublique) =>
  sub().importKey('jwk', { kty: 'EC', crv: 'P-256', x: c.x, y: c.y, ext: true }, ECDH, false, []);

const deriver = (prive: CryptoKey, publique: CryptoKey, usage: KeyUsage) =>
  sub().deriveKey({ name: 'ECDH', public: publique }, prive, { name: 'AES-GCM', length: 256 }, false, [usage]);

/** Chiffre un texte pour le formateur : `<x>.<y>.<iv>.<chiffré>` en base64url. */
export async function chiffrerPour(destinataire: ClePublique, texte: string): Promise<string> {
  const ephemere = (await sub().generateKey(ECDH, true, ['deriveKey'])) as CryptoKeyPair;
  const cle = await deriver(ephemere.privateKey, await importerPublique(destinataire), 'encrypt');
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await sub().encrypt({ name: 'AES-GCM', iv }, cle, new TextEncoder().encode(texte)));
  const pub = await exporterPublique(ephemere.publicKey);
  return [pub.x, pub.y, versB64url(iv), versB64url(ct)].join('.');
}

/** Déchiffre un texte chiffré pour ce formateur ; null s'il n'est pas lisible. */
export async function dechiffrerPourMoi(prive: CryptoKey, message: string): Promise<string | null> {
  try {
    const [x, y, iv, ct] = message.split('.');
    if (!x || !y || !iv || !ct) return null;
    const cle = await deriver(prive, await importerPublique({ x, y }), 'decrypt');
    const clair = await sub().decrypt({ name: 'AES-GCM', iv: depuisB64url(iv) as BufferSource }, cle, depuisB64url(ct) as BufferSource);
    return new TextDecoder('utf-8', { fatal: true }).decode(clair);
  } catch {
    return null;
  }
}
