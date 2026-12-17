import { describe, expect, it } from 'vitest';
import { adresseCourte, adresseSalle, dossier, lireRoute } from './adresse';

const loc = (pathname: string, search = '', hash = '') => ({ pathname, search, hash });

describe('les trois entrées mènent à la même salle', () => {
  it('lit le code dans #4821, ?4821 et /4821', () => {
    expect(lireRoute(loc('/relais/', '', '#4821'))).toEqual({ nom: 'salle', code: '4821' });
    expect(lireRoute(loc('/relais/', '?4821'))).toEqual({ nom: 'salle', code: '4821' });
    expect(lireRoute(loc('/relais/4821'))).toEqual({ nom: 'salle', code: '4821' });
    expect(lireRoute(loc('/relais/4821/'))).toEqual({ nom: 'salle', code: '4821' });
    expect(lireRoute(loc('/relais/', '?code=4821'))).toEqual({ nom: 'salle', code: '4821' });
  });
  it('reconnaît l’espace formateur et l’accueil', () => {
    expect(lireRoute(loc('/relais/', '', '#formateur'))).toEqual({ nom: 'formateur' });
    expect(lireRoute(loc('/relais/'))).toEqual({ nom: 'accueil' });
    expect(lireRoute(loc('/relais/', '', '#12345'))).toEqual({ nom: 'accueil' });
    expect(lireRoute(loc('/relais/', '', '#abcd'))).toEqual({ nom: 'accueil' });
  });
});

describe('adresse de la salle, calculée depuis la page', () => {
  it('sur GitHub Pages', () => {
    expect(dossier('/relais/')).toBe('/relais/');
    expect(dossier('/relais/index.html')).toBe('/relais/');
    expect(dossier('/relais/4821')).toBe('/relais/');
    const a = adresseSalle({ origin: 'https://gharel.github.io', pathname: '/relais/' }, '4821');
    expect(a).toBe('https://gharel.github.io/relais/4821');
    expect(adresseCourte(a)).toBe('gharel.github.io/relais/4821');
  });
  it('sur une future adresse courte, à la racine', () => {
    expect(adresseSalle({ origin: 'https://skazy.pages.dev', pathname: '/' }, '4821')).toBe('https://skazy.pages.dev/4821');
  });
});
