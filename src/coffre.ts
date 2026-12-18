/**
 * Coffre de l'appareil (IndexedDB) : documents chiffrés que le formateur garde pour les redéposer
 * avant leur expiration, et sa paire de clés. Si IndexedDB est refusé (navigation privée), tout
 * reste en mémoire le temps de la page.
 */

const BASE = 'relais';
const FICHIERS = 'fichiers';
const CLES = 'cles';

let base: Promise<IDBDatabase | null> | null = null;
const memoire = new Map<string, unknown>();

function ouvrir(): Promise<IDBDatabase | null> {
  base ??= new Promise((resoudre) => {
    try {
      const req = indexedDB.open(BASE, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(FICHIERS);
        req.result.createObjectStore(CLES);
      };
      req.onsuccess = () => resoudre(req.result);
      req.onerror = () => resoudre(null);
      req.onblocked = () => resoudre(null);
    } catch {
      resoudre(null);
    }
  });
  return base;
}

async function action<T>(magasin: string, mode: IDBTransactionMode, fn: (m: IDBObjectStore) => IDBRequest, repli: () => T): Promise<T> {
  const db = await ouvrir();
  if (!db) return repli();
  return new Promise((resoudre) => {
    try {
      const req = fn(db.transaction(magasin, mode).objectStore(magasin));
      req.onsuccess = () => resoudre(req.result as T);
      req.onerror = () => resoudre(repli());
    } catch {
      resoudre(repli());
    }
  });
}

export const garderFichier = (id: string, chiffre: Uint8Array) =>
  action<unknown>(FICHIERS, 'readwrite', (m) => m.put(chiffre, id), () => memoire.set(`f:${id}`, chiffre)).then(() => undefined);

export const lireFichier = (id: string) =>
  action<Uint8Array | undefined>(FICHIERS, 'readonly', (m) => m.get(id), () => memoire.get(`f:${id}`) as Uint8Array | undefined);

export const oublierFichier = (id: string) =>
  action<unknown>(FICHIERS, 'readwrite', (m) => m.delete(id), () => memoire.delete(`f:${id}`)).then(() => undefined);

export const idsFichiers = () =>
  action<IDBValidKey[]>(FICHIERS, 'readonly', (m) => m.getAllKeys(), () => [...memoire.keys()].filter((k) => k.startsWith('f:')).map((k) => k.slice(2))).then(
    (cles) => cles.map(String),
  );

export const garderPaire = (code: string, paire: CryptoKeyPair) =>
  action<unknown>(CLES, 'readwrite', (m) => m.put(paire, code), () => memoire.set(`k:${code}`, paire)).then(() => undefined);

export const lirePaire = (code: string) =>
  action<CryptoKeyPair | undefined>(CLES, 'readonly', (m) => m.get(code), () => memoire.get(`k:${code}`) as CryptoKeyPair | undefined);

export const oublierPaire = (code: string) =>
  action<unknown>(CLES, 'readwrite', (m) => m.delete(code), () => memoire.delete(`k:${code}`)).then(() => undefined);
