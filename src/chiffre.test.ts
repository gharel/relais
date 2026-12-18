import { describe, expect, it } from 'vitest';
import { chiffrerFichier, chiffrerPour, dechiffrerFichier, dechiffrerPourMoi, depuisB64url, exporterPublique, nouvellePaire, versB64url } from './chiffre';

describe('chiffrement', () => {
  it('base64url aller-retour', () => {
    const o = Uint8Array.from({ length: 300 }, (_, i) => i % 256);
    expect(depuisB64url(versB64url(o))).toEqual(o);
  });
  it('un document chiffré se déchiffre, et l’empreinte est vérifiée', async () => {
    const clair = new TextEncoder().encode('Bonjour la salle');
    const { chiffre, cle, empreinte } = await chiffrerFichier(clair);
    expect(cle).toHaveLength(43);
    expect(empreinte).toMatch(/^[0-9a-f]{64}$/);
    expect(new TextDecoder().decode(await dechiffrerFichier(chiffre, cle, empreinte))).toBe('Bonjour la salle');
    await expect(dechiffrerFichier(chiffre, cle, '0'.repeat(64))).rejects.toThrow();
    chiffre[20] ^= 1;
    await expect(dechiffrerFichier(chiffre, cle, empreinte)).rejects.toThrow();
  });
  it('un envoi chiffré pour le formateur n’est lisible que par lui', async () => {
    const formateur = await nouvellePaire();
    const autre = await nouvellePaire();
    const message = await chiffrerPour(await exporterPublique(formateur.publicKey), 'Exercice rendu');
    expect(message).toMatch(/^[A-Za-z0-9_.-]+$/);
    expect(await dechiffrerPourMoi(formateur.privateKey, message)).toBe('Exercice rendu');
    expect(await dechiffrerPourMoi(autre.privateKey, message)).toBeNull();
    expect(await dechiffrerPourMoi(formateur.privateKey, 'n.importe.quoi.ici')).toBeNull();
  });
});
