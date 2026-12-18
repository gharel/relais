import { describe, expect, it } from 'vitest';
import { delaisPresence, FENETRE_PRESENCE, lirePresence, PERIODE_PRESENCE, signePresence } from './presence';

describe('présence', () => {
  it('lit un signe de vie bien formé', () => {
    expect(lirePresence(signePresence('ab12cd'))).toBe('ab12cd');
  });
  it('ignore un signe de vie mal formé', () => {
    for (const t of ['', 'x', '[]', 'null', '{"ap":1}', '{"ap":"AB"}', '{"ap":"a b"}', `{"ap":"${'a'.repeat(25)}"}`, `{"ap":"a","x":"${'y'.repeat(120)}"}`])
      expect(lirePresence(t)).toBeNull();
  });
  it('délais de la spec hors des tests', () => {
    expect(delaisPresence()).toEqual({ periode: PERIODE_PRESENCE, fenetre: FENETRE_PRESENCE });
    expect(FENETRE_PRESENCE).toBeGreaterThanOrEqual(3 * PERIODE_PRESENCE);
  });
});
