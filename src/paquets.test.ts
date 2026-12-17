import { describe, expect, it } from 'vitest';
import { Assembleur, emballer, lirePaquet } from './paquets';

describe('paquets pour ntfy', () => {
  it('un petit état tient en un paquet de moins de 4 096 octets', async () => {
    const paquets = await emballer(JSON.stringify({ a: 'bonjour' }), 42);
    expect(paquets).toHaveLength(1);
    expect(lirePaquet(paquets[0])).toMatchObject({ version: 42, i: 1, n: 1 });
  });

  it('un gros état est coupé puis rassemblé, dans le désordre et avec des doublons', async () => {
    // Texte peu compressible : forcer plusieurs paquets.
    let graine = 12345;
    const hasard = () => (graine = (graine * 1103515245 + 12345) % 2147483648) / 2147483648;
    const texte = JSON.stringify({ t: Array.from({ length: 12000 }, () => 'aàbcdeéfghijklmnopqrstuvwxyz0123456789'[Math.floor(hasard() * 38)]).join('') });
    const paquets = await emballer(texte, 7);
    expect(paquets.length).toBeGreaterThan(1);
    for (const p of paquets) expect(new TextEncoder().encode(p).length).toBeLessThan(4096);
    const a = new Assembleur();
    const ordre = [...paquets].reverse();
    let resultat: string | null = null;
    for (const p of [ordre[0], ...ordre]) resultat = (await a.recevoir(p)) ?? resultat;
    expect(resultat).toBe(texte);
    // Une version déjà rassemblée n'est pas rendue deux fois.
    expect(await a.recevoir(paquets[0])).toBeNull();
  });

  it('ignore les messages étrangers', async () => {
    const a = new Assembleur();
    expect(await a.recevoir('bonjour')).toBeNull();
    expect(await a.recevoir('relais1 1 2/1 z AAAA')).toBeNull();
    expect(await a.recevoir('relais1 1 1/1 z !!!')).toBeNull();
  });
});
