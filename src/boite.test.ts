import { describe, expect, it } from 'vitest';
import { Debit, decider, validerEnvoi } from './boite';
import { preparerContenu } from './modele';

const corps = () => ({ de: 'Léa', contenu: preparerContenu('Bonjour', 'texte', { de: 'Léa' }) });
const envoi = (x: Record<string, unknown> = {}) => ({ app: 'relais', v: 2, code: '4821', id: 'abc123', ap: 'app1', pour: 'tous', h: 1, corps: corps(), ...x });

describe('boîte du formateur', () => {
  it('accepte un envoi à la salle bien formé', () => {
    expect(validerEnvoi(envoi(), '4821')?.corps?.contenu.t).toBe('Bonjour');
  });
  it('refuse une autre salle, un prénom différent de l’auteur, un envoi au formateur en clair', () => {
    expect(validerEnvoi(envoi(), '1234')).toBeNull();
    expect(validerEnvoi(envoi({ corps: { ...corps(), de: 'Tom' } }), '4821')).toBeNull();
    expect(validerEnvoi(envoi({ pour: 'formateur' }), '4821')).toBeNull();
    expect(validerEnvoi(envoi({ pour: 'formateur', corps: undefined, x: 'a.b.c.d' }), '4821')?.x).toBe('a.b.c.d');
    expect(validerEnvoi(envoi({ pour: 'formateur', corps: undefined, x: '<script>' }), '4821')).toBeNull();
  });
  it('décide selon le réglage', () => {
    expect(decider('tous', 'ferme')).toBe('refuser');
    expect(decider('formateur', 'ferme')).toBe('refuser');
    expect(decider('formateur', 'valides')).toBe('recevoir');
    expect(decider('tous', 'formateur')).toBe('refuser');
    expect(decider('tous', 'valides')).toBe('attendre');
    expect(decider('tous', 'tous')).toBe('publier');
  });
  it('limite le débit : 1 envoi toutes les 10 s, 20 par heure', () => {
    const d = new Debit();
    expect(d.accepter('a', 0)).toBe(true);
    expect(d.accepter('a', 5_000)).toBe(false);
    expect(d.accepter('b', 5_000)).toBe(true);
    let t = 10_000;
    for (let i = 1; i < 20; i++, t += 10_000) expect(d.accepter('a', t)).toBe(true);
    expect(d.accepter('a', t)).toBe(false);
    expect(d.accepter('a', 3600_000 + 1)).toBe(true);
  });
});
