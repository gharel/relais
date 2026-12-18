import { describe, expect, it } from 'vitest';
import { AssembleurEcran, decouper, delaiApres, lireMorceau, MAX_IMAGE, pointsChanges, TAILLE_MORCEAU } from './ecran';

const jpeg = (taille: number) => {
  const o = new Uint8Array(taille).map((_, i) => (i * 7) % 256);
  o.set([0xff, 0xd8, 0xff]);
  return o;
};

describe('écran partagé', () => {
  it('découpe en morceaux de 32 Ko au plus et réassemble', () => {
    const octets = jpeg(150 * 1024);
    const morceaux = decouper({ n: 1000, largeur: 1600, hauteur: 900, octets });
    expect(morceaux.length).toBe(5);
    for (const m of morceaux) expect(m.length).toBeLessThanOrEqual(TAILLE_MORCEAU);
    const a = new AssembleurEcran();
    // Dans le désordre : rien avant le dernier morceau.
    const ordre = [3, 0, 4, 2, 1];
    ordre.slice(0, 4).forEach((i) => expect(a.recevoir(morceaux[i])).toBeNull());
    const image = a.recevoir(morceaux[ordre[4]])!;
    expect(image).toMatchObject({ n: 1000, largeur: 1600, hauteur: 900 });
    expect(image.octets).toEqual(octets);
  });
  it('ignore une image plus ancienne, des morceaux mélangés, un contenu qui n’est pas un JPEG', () => {
    const a = new AssembleurEcran();
    const nouvelle = decouper({ n: 2000, largeur: 10, hauteur: 10, octets: jpeg(40_000) });
    const ancienne = decouper({ n: 1000, largeur: 10, hauteur: 10, octets: jpeg(40_000) });
    a.recevoir(nouvelle[0]);
    expect(a.recevoir(ancienne[1])).toBeNull();
    expect(a.recevoir(nouvelle[1])?.n).toBe(2000);
    expect(a.recevoir(ancienne[0])).toBeNull();
    const svg = decouper({ n: 3000, largeur: 10, hauteur: 10, octets: new TextEncoder().encode('<svg onload=alert(1)>') });
    expect(a.recevoir(svg[0])).toBeNull();
    expect(lireMorceau(new TextEncoder().encode('RE1 1 9/9 10x10\nxx'))).toBeNull();
    expect(lireMorceau(new TextEncoder().encode('n’importe quoi'))).toBeNull();
  });
  it('refuse une image de plus de 256 Ko', () => {
    expect(() => decouper({ n: 1, largeur: 1, hauteur: 1, octets: jpeg(MAX_IMAGE + 1) })).toThrow();
  });
  it('détecte un changement d’écran, et le débit ralentit avec la taille', () => {
    const a = new Uint8Array(160 * 90).fill(200);
    const b = a.slice();
    expect(pointsChanges(a, b)).toBe(0);
    b[500] = 120;
    expect(pointsChanges(a, b)).toBe(1);
    b[501] = 205;
    expect(pointsChanges(a, b)).toBe(1);
    expect(pointsChanges(null, b)).toBe(b.length);
    expect(delaiApres(10 * 1024)).toBe(1000);
    expect(delaiApres(100 * 1024)).toBe(2400);
  });
});
