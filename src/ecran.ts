/**
 * Partage d'écran en images (spec 003) : découpage d'une image JPEG en morceaux de 32 Ko au plus
 * (shiftr.io et TBMQ coupent la connexion au-delà de 56 Ko), réassemblage et validation côté
 * apprenant, détection d'un changement et débit. Logique pure, sans navigateur.
 * Format d'un morceau : `RE1 <n> <i>/<k> <largeur>x<hauteur>\n` puis les octets.
 */

export const TAILLE_MORCEAU = 32 * 1024;
export const MAX_MORCEAUX = 8;
export const MAX_IMAGE = 256 * 1024;
const ENTETE = /^RE1 (\d{1,16}) (\d)\/(\d) (\d{1,5})x(\d{1,5})$/;

export interface Image {
  /** Numéro de l'image (heure de capture en ms). */
  n: number;
  largeur: number;
  hauteur: number;
  octets: Uint8Array;
}

/** Vrai si les octets commencent comme un JPEG. */
export const estJpeg = (o: Uint8Array) => o.length > 3 && o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff;

/** Découpe une image en morceaux d'au plus 32 Ko (en-tête compris). */
export function decouper(image: Image): Uint8Array[] {
  if (image.octets.length > MAX_IMAGE) throw new Error('Image trop lourde');
  const k = Math.max(1, Math.ceil(image.octets.length / (TAILLE_MORCEAU - 64)));
  const pas = Math.ceil(image.octets.length / k);
  return Array.from({ length: k }, (_, i) => {
    const entete = new TextEncoder().encode(`RE1 ${image.n} ${i + 1}/${k} ${image.largeur}x${image.hauteur}\n`);
    const part = image.octets.subarray(i * pas, (i + 1) * pas);
    const morceau = new Uint8Array(entete.length + part.length);
    morceau.set(entete);
    morceau.set(part, entete.length);
    return morceau;
  });
}

interface Morceau {
  n: number;
  i: number;
  k: number;
  largeur: number;
  hauteur: number;
  part: Uint8Array;
}

export function lireMorceau(m: Uint8Array): Morceau | null {
  if (m.length > TAILLE_MORCEAU) return null;
  const fin = m.indexOf(0x0a);
  if (fin < 0 || fin > 64) return null;
  const r = ENTETE.exec(new TextDecoder().decode(m.subarray(0, fin)));
  if (!r) return null;
  const [n, i, k, largeur, hauteur] = r.slice(1).map(Number);
  if (!Number.isSafeInteger(n) || k < 1 || k > MAX_MORCEAUX || i < 1 || i > k || !largeur || !hauteur) return null;
  return { n, i, k, largeur, hauteur, part: m.slice(fin + 1) };
}

/** Rassemble les morceaux ; rend une image complète et plus récente que la dernière rendue. */
export class AssembleurEcran {
  private enCours = new Map<number, { k: number; largeur: number; hauteur: number; parts: Uint8Array[] }>();
  private derniere = 0;

  recevoir(m: Uint8Array): Image | null {
    const p = lireMorceau(m);
    if (!p || p.n <= this.derniere) return null;
    let v = this.enCours.get(p.n);
    if (!v || v.k !== p.k) {
      v = { k: p.k, largeur: p.largeur, hauteur: p.hauteur, parts: [] };
      this.enCours.set(p.n, v);
    }
    v.parts[p.i - 1] = p.part;
    for (let i = 0; i < v.k; i++) if (!v.parts[i]) return null;
    const total = v.parts.reduce((s, x) => s + x.length, 0);
    for (const cle of [...this.enCours.keys()]) if (cle <= p.n) this.enCours.delete(cle);
    if (total > MAX_IMAGE) return null;
    const octets = new Uint8Array(total);
    let pos = 0;
    for (const x of v.parts) {
      octets.set(x, pos);
      pos += x.length;
    }
    if (!estJpeg(octets)) return null;
    this.derniere = p.n;
    return { n: p.n, largeur: v.largeur, hauteur: v.hauteur, octets };
  }

  /** Oublie tout (fin du partage, changement de relais écouté). */
  vider() {
    this.enCours.clear();
  }
}

/**
 * Nombre de points qui ont changé entre deux vignettes en niveaux de gris (160 × 90) : l'écran a
 * changé dès qu'un point bouge nettement (une lettre tapée suffit) ; toute la vignette si elles diffèrent de taille.
 */
export function pointsChanges(a: Uint8Array | null, b: Uint8Array, seuil = 10): number {
  if (!a || a.length !== b.length) return b.length;
  let n = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > seuil) n++;
  return n;
}

/** Délai minimal avant l'image suivante : 1 s, et 250 Ko/s au plus vers six relais. */
export const delaiApres = (octets: number) => Math.max(1000, Math.round((6 * octets * 1000) / (250 * 1024)));
