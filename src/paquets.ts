/**
 * Découpage de l'état pour ntfy, qui refuse les messages de plus de 4 096 octets : l'état est
 * compressé si le navigateur le permet, encodé en base64 puis coupé en paquets numérotés.
 * Format d'un paquet : `relais1 <version> <i>/<n> <encodage> <morceau>`.
 */

const TAILLE = 3000;
const PREFIXE = 'relais1';

const versBase64 = (o: Uint8Array) => {
  let s = '';
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(s);
};
const depuisBase64 = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

async function transformer(octets: Uint8Array, flux: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const sortie = new Blob([octets as BlobPart]).stream().pipeThrough(flux);
  return new Uint8Array(await new Response(sortie).arrayBuffer());
}

const compressionPossible = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

export async function emballer(texte: string, version: number): Promise<string[]> {
  const brut = new TextEncoder().encode(texte);
  let encodage = 'b';
  let charge: Uint8Array = brut;
  if (compressionPossible()) {
    encodage = 'z';
    charge = await transformer(brut, new CompressionStream('deflate-raw'));
  }
  const b64 = versBase64(charge);
  const n = Math.max(1, Math.ceil(b64.length / TAILLE));
  return Array.from({ length: n }, (_, i) => `${PREFIXE} ${version} ${i + 1}/${n} ${encodage} ${b64.slice(i * TAILLE, (i + 1) * TAILLE)}`);
}

export interface Paquet {
  version: number;
  i: number;
  n: number;
  encodage: string;
  morceau: string;
}

export function lirePaquet(message: string): Paquet | null {
  const m = /^relais1 (\d{1,16}) (\d{1,2})\/(\d{1,2}) ([bz]) ([A-Za-z0-9+/=]*)$/.exec(message);
  if (!m) return null;
  const [version, i, n] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (!Number.isSafeInteger(version) || i < 1 || i > n || n > 20) return null;
  return { version, i, n, encodage: m[4], morceau: m[5] };
}

/** Rassemble les paquets reçus ; rend le texte d'une version dès qu'elle est complète. */
export class Assembleur {
  private enCours = new Map<number, { n: number; encodage: string; morceaux: string[] }>();
  private faites = new Set<number>();

  async recevoir(message: string): Promise<string | null> {
    const p = lirePaquet(message);
    if (!p || this.faites.has(p.version)) return null;
    let v = this.enCours.get(p.version);
    if (!v || v.n !== p.n || v.encodage !== p.encodage) {
      v = { n: p.n, encodage: p.encodage, morceaux: [] };
      this.enCours.set(p.version, v);
    }
    v.morceaux[p.i - 1] = p.morceau;
    for (let i = 0; i < v.n; i++) if (v.morceaux[i] === undefined) return null;
    this.enCours.delete(p.version);
    this.faites.add(p.version);
    // Ne garde que les dernières versions en cours (paquets perdus d'anciennes versions).
    for (const cle of [...this.enCours.keys()].sort((a, b) => a - b).slice(0, -5)) this.enCours.delete(cle);
    try {
      let octets: Uint8Array = depuisBase64(v.morceaux.join(''));
      if (v.encodage === 'z') {
        if (!compressionPossible()) return null;
        octets = await transformer(octets, new DecompressionStream('deflate-raw'));
      }
      return new TextDecoder('utf-8', { fatal: true }).decode(octets);
    } catch {
      return null;
    }
  }
}
