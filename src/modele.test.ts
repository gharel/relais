import { describe, expect, it } from 'vitest';
import {
  accuser,
  adresseSure,
  ajouter,
  ajouterContenu,
  majFiche,
  nettoyerNom,
  nettoyerPrenom,
  preparerContenu,
  regler,
  tailleDocuments,
  validerContenu,
  validerFiche,
  type Fiche,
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

describe('état v2 : documents, auteurs, réglage, accusés', () => {
  const fiche = (x: Record<string, unknown> = {}) => ({
    id: 'doc1',
    nom: 'cours.pdf',
    taille: 1000,
    e: 'a'.repeat(64),
    k: 'b'.repeat(43),
    src: [{ u: 'https://ntfy.adminforge.de/file/AbC123.bin', x: T0 + 3600_000 }],
    ...x,
  });

  it('un état v1 gardé reste lisible et devient v2', () => {
    const v1 = { app: 'relais', v: 1, code: '4821', version: T0, ts: T0, contenus: [{ id: 'a1', type: 'texte', t: 'x', h: T0 }] };
    expect(valider(v1, '4821', T0)?.v).toBe(2);
  });
  it('accepte des documents avec légende vide et un auteur', () => {
    const c = preparerContenu('', 'documents', { docs: [fiche() as Fiche], de: 'Léa', maintenant: T0 });
    const e = ajouterContenu(etatVide('4821', T0), c, T0 + 1).etat;
    expect(valider(JSON.parse(JSON.stringify(e)), '4821', T0)?.contenus[0]).toMatchObject({ type: 'documents', de: 'Léa', t: '' });
  });
  it('refuse une source hors des serveurs connus, un type interdit, un nom avec chemin', () => {
    expect(validerFiche(fiche())).not.toBeNull();
    expect(validerFiche(fiche({ src: [{ u: 'https://ntfy.sh/file/abc.bin', x: 1 }] }))).toBeNull();
    expect(validerFiche(fiche({ src: [{ u: 'javascript:alert(1)', x: 1 }] }))).toBeNull();
    expect(validerFiche(fiche({ nom: 'virus.exe' }))).toBeNull();
    expect(validerFiche(fiche({ nom: '../../cours.pdf' }))).toBeNull();
    expect(validerFiche(fiche({ taille: 11 * 1024 * 1024 }))).toBeNull();
    expect(validerContenu({ id: 'a1', type: 'documents', t: '', h: 1, docs: [] })).toBeNull();
    expect(validerContenu({ id: 'a1', type: 'texte', t: 'x', h: 1, docs: [fiche()] })).toBeNull();
  });
  it('nettoie les noms de fichiers et les prénoms', () => {
    expect(nettoyerNom('C:\\Users\\moi\\cours final.pdf')).toBe('cours final.pdf');
    expect(nettoyerNom('a'.repeat(200) + '.docx')).toHaveLength(120);
    expect(nettoyerNom('a'.repeat(200) + '.docx').endsWith('.docx')).toBe(true);
    expect(nettoyerPrenom('  Léa   Martin ')).toBe('Léa Martin');
    expect(nettoyerPrenom('')).toBeNull();
    expect(nettoyerPrenom('x'.repeat(31))).toBeNull();
  });
  it('réglage et accusés : changent la version, sont validés', () => {
    let e = regler(etatVide('4821', T0), { envois: 'tous' }, T0 + 1);
    e = accuser(e, 'env1', 'a', T0 + 2);
    e = accuser(e, 'env1', 'p', T0 + 3);
    expect(e.accuses).toEqual([{ id: 'env1', s: 'p' }]);
    expect(valider(e, '4821', T0)?.envois).toBe('tous');
    expect(valider({ ...e, envois: 'nimporte' }, '4821', T0)).toBeNull();
    expect(valider({ ...e, accuses: [{ id: 'x', s: 'z' }] }, '4821', T0)).toBeNull();
  });
  it('majFiche remplace les sources d’un document', () => {
    const c = preparerContenu('', 'documents', { docs: [fiche() as Fiche], maintenant: T0 });
    const e = ajouterContenu(etatVide('4821', T0), c, T0).etat;
    const nouvelle = { ...(fiche() as Fiche), src: [{ u: 'https://push.tchncs.de/file/Zz9.bin', x: T0 + 9e6 }] };
    const m = majFiche(e, nouvelle, T0 + 5);
    expect(m.contenus[0].docs![0].src[0].u).toContain('tchncs');
    expect(m.version).toBeGreaterThan(e.version);
    expect(tailleDocuments(m)).toBe(1000);
  });
});
