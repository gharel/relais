import { describe, expect, it } from 'vitest';
import {
  adresseSure,
  ajouter,
  deviner,
  estActive,
  etatVide,
  fermer,
  MAX_CARACTERES,
  MAX_CONTENUS,
  MAX_OCTETS,
  octets,
  remonter,
  reprendre,
  supprimer,
  tirerCode,
  toutEffacer,
  valider,
  type Etat,
} from './modele';

const T0 = new Date(2026, 11, 18, 9, 0, 0).getTime();

describe('type deviné', () => {
  it('une adresse seule est un lien', () => {
    expect(deviner('https://gharel.github.io/quiz/')).toBe('lien');
    expect(deviner('  http://exemple.nc  ')).toBe('lien');
    expect(deviner('www.skazy.nc')).toBe('lien');
  });
  it('plusieurs lignes ou des caractères de code donnent du code', () => {
    expect(deviner('SELECT nom\nFROM apprenants;')).toBe('code');
    expect(deviner('const a = () => 1')).toBe('code');
    expect(deviner('npm install vite')).toBe('code');
    expect(deviner('<div class="x">')).toBe('code');
  });
  it('une phrase reste un texte, même avec une ponctuation française', () => {
    expect(deviner('Pause de 10 minutes ; reprise à 10 h 30 !')).toBe('texte');
    expect(deviner('Wi-Fi : Skazy-Formation, mot de passe au tableau.')).toBe('texte');
    expect(deviner('Voir https://a.b et https://c.d')).toBe('texte');
  });
});

describe('adresses sûres', () => {
  it('n’accepte que http et https', () => {
    expect(adresseSure('javascript:alert(1)')).toBeNull();
    expect(adresseSure('data:text/html,<b>x</b>')).toBeNull();
    expect(adresseSure('ftp://x.y')).toBeNull();
    expect(adresseSure('https://x.nc/a b')).toBeNull();
    expect(adresseSure('www.skazy.nc')).toBe('https://www.skazy.nc/');
  });
});

describe('validation d’un état reçu', () => {
  const bon = (): Etat => ajouter(etatVide('4821', T0), 'https://gharel.github.io/', undefined, T0 + 1).etat;

  it('accepte un état bien formé', () => {
    const e = bon();
    expect(valider(e, '4821', T0)).toEqual(JSON.parse(JSON.stringify(e)));
  });
  it('refuse un autre code, une autre appli, une forme fausse', () => {
    expect(valider(bon(), '1234', T0)).toBeNull();
    expect(valider({ ...bon(), app: 'quiz' }, '4821', T0)).toBeNull();
    expect(valider(null)).toBeNull();
    expect(valider('texte')).toBeNull();
    expect(valider({ ...bon(), contenus: [{ id: 'a', type: 'image', t: 'x', h: 1 }] }, '4821', T0)).toBeNull();
    expect(valider({ ...bon(), contenus: [{ id: '<b>', type: 'texte', t: 'x', h: 1 }] }, '4821', T0)).toBeNull();
  });
  it('refuse une version géante (plus d’un jour d’avance)', () => {
    expect(valider({ ...bon(), version: T0 + 2 * 24 * 3600 * 1000 }, '4821', T0)).toBeNull();
  });
  it('refuse les dépassements de taille', () => {
    const long = { ...bon(), contenus: [{ id: 'a1', type: 'texte', t: 'x'.repeat(MAX_CARACTERES + 1), h: 1 }] };
    expect(valider(long, '4821', T0)).toBeNull();
    const nombreux = { ...bon(), contenus: Array.from({ length: MAX_CONTENUS + 1 }, (_, i) => ({ id: `a${i}`, type: 'texte', t: 'x', h: 1 })) };
    expect(valider(nombreux, '4821', T0)).toBeNull();
  });
});

describe('changements de la salle', () => {
  it('ajoute en haut, avec une version plus haute', () => {
    const e0 = etatVide('4821', T0);
    const { etat: e1 } = ajouter(e0, 'Bonjour', undefined, T0 + 10);
    const { etat: e2 } = ajouter(e1, 'https://a.nc', undefined, T0 + 20);
    expect(e2.contenus.map((c) => c.t)).toEqual(['https://a.nc/', 'Bonjour']);
    expect(e2.contenus[0].type).toBe('lien');
    expect(e2.version).toBeGreaterThan(e1.version);
    expect(e1.version).toBeGreaterThan(e0.version);
  });
  it('la version monte même si l’horloge recule', () => {
    const { etat } = ajouter(etatVide('4821', T0), 'a', undefined, T0 - 5000);
    expect(etat.version).toBe(T0 + 1);
  });
  it('un lien forcé mais dangereux devient un texte', () => {
    const { etat } = ajouter(etatVide('4821', T0), 'javascript:alert(1)', 'lien', T0);
    expect(etat.contenus[0].type).toBe('texte');
  });
  it('refuse un texte vide ou trop long', () => {
    expect(() => ajouter(etatVide('4821', T0), '   ')).toThrow();
    expect(() => ajouter(etatVide('4821', T0), 'x'.repeat(MAX_CARACTERES + 1))).toThrow();
  });
  it('garde 30 contenus au plus, en retirant les plus anciens', () => {
    let e = etatVide('4821', T0);
    let retires = 0;
    for (let i = 0; i < MAX_CONTENUS + 3; i++) ({ etat: e, retires } = ajouter(e, `n° ${i}`, undefined, T0 + i));
    expect(e.contenus).toHaveLength(MAX_CONTENUS);
    expect(retires).toBe(1);
    expect(e.contenus[0].t).toBe(`n° ${MAX_CONTENUS + 2}`);
  });
  it('reste sous 32 Ko', () => {
    let e = etatVide('4821', T0);
    for (let i = 0; i < 25; i++) e = ajouter(e, `${i} ${'é'.repeat(1900)}`, 'texte', T0 + i).etat;
    expect(octets(JSON.stringify(e))).toBeLessThanOrEqual(MAX_OCTETS);
    expect(valider(e, '4821', T0)).not.toBeNull();
  });
  it('supprime, renvoie en haut, efface, ferme', () => {
    let e = etatVide('4821', T0);
    for (const t of ['a', 'b', 'c']) e = ajouter(e, t, undefined, T0).etat;
    const idA = e.contenus[2].id;
    const r = remonter(e, idA, T0 + 5);
    expect(r.contenus.map((c) => c.t)).toEqual(['a', 'c', 'b']);
    expect(r.contenus[0].id).not.toBe(idA);
    expect(supprimer(r, r.contenus[1].id).contenus.map((c) => c.t)).toEqual(['a', 'b']);
    expect(toutEffacer(r).contenus).toEqual([]);
    const f = fermer(r, T0 + 9);
    expect(f.ferme).toBe(true);
    expect(f.contenus).toEqual([]);
    expect(estActive(f, T0 + 10)).toBe(false);
  });
});

describe('le formateur fait foi', () => {
  const mien = ajouter(etatVide('4821', T0), 'vrai', undefined, T0).etat;
  it('reprend la main sur un faux état de version supérieure', () => {
    const faux = { ...ajouter(etatVide('4821', T0), 'faux', undefined, T0).etat, version: mien.version + 50 };
    const r = reprendre(mien, faux, T0)!;
    expect(r.version).toBeGreaterThan(faux.version);
    expect(r.contenus[0].t).toBe('vrai');
  });
  it('ignore un état plus ancien, adopte la version d’un état identique', () => {
    expect(reprendre(mien, { ...mien, version: mien.version - 1 })).toBeNull();
    expect(reprendre(mien, mien)).toBeNull();
    expect(reprendre(mien, { ...mien, version: mien.version + 3 })!.version).toBe(mien.version + 3);
  });
});

describe('code de la salle', () => {
  it('tire un code à 4 chiffres libre', () => {
    let n = 0;
    const suite = [0, 0, 0.5];
    const code = tirerCode(new Set(['1000']), () => suite[n++] ?? 0.5);
    expect(code).toBe('5500');
    for (let i = 0; i < 50; i++) expect(tirerCode(new Set())).toMatch(/^[1-9]\d{3}$/);
  });
  it('une salle est active 24 h après sa dernière publication', () => {
    const e = etatVide('4821', T0);
    expect(estActive(e, T0 + 23 * 3600 * 1000)).toBe(true);
    expect(estActive(e, T0 + 25 * 3600 * 1000)).toBe(false);
    expect(estActive(null)).toBe(false);
  });
});
