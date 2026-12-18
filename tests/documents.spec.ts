/**
 * Spec 002 : documents et envois des apprenants, sur de faux relais et de faux serveurs de pièces
 * jointes (routes Playwright à la place de ntfy.adminforge.de et push.tchncs.de). Aucun son.
 */
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { EMPREINTE } from '../src/acces';

async function preparer(context: BrowserContext, { formateur = true } = {}) {
  await context.addInitScript(
    ({ empreinte, formateur }) => {
      window.__RELAIS_FAUX__ = true;
      if ('speechSynthesis' in window) window.speechSynthesis.speak = () => {};
      HTMLMediaElement.prototype.play = () => Promise.resolve();
      if (formateur) localStorage.setItem('relais:acces', empreinte);
    },
    { empreinte: EMPREINTE, formateur },
  );
}

/** Faux serveurs ntfy pour les pièces jointes : `pannes` contient les hôtes à couper. */
async function fauxServeurs(context: BrowserContext) {
  const fichiers = new Map<string, Buffer>();
  const pannes = new Set<string>();
  let n = 0;
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, PUT, POST' };
  await context.route(/^https:\/\/(ntfy\.adminforge\.de|push\.tchncs\.de)\//, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (pannes.has(url.host)) return route.fulfill({ status: 503, headers: cors, body: '' });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors, body: '' });
    if (req.method() === 'PUT') {
      const adresse = `${url.origin}/file/f${++n}.bin`;
      fichiers.set(adresse, req.postDataBuffer() ?? Buffer.alloc(0));
      return route.fulfill({
        status: 200,
        headers: { ...cors, 'content-type': 'application/json' },
        body: JSON.stringify({ attachment: { url: adresse, expires: Math.floor(Date.now() / 1000) + 10800 } }),
      });
    }
    const corps = fichiers.get(url.origin + url.pathname);
    return route.fulfill({ status: corps ? 200 : 404, headers: cors, body: corps ?? '' });
  });
  return { fichiers, pannes };
}

async function ouvrirFormateur(page: Page) {
  await page.goto('./#formateur');
  const code = page.locator('.salle-carte .gros-code');
  await expect(code).toHaveText(/^\d{4}$/, { timeout: 10_000 });
  return (await code.textContent())!;
}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

async function telecharger(page: Page, nom: string) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: `Télécharger ${nom}` }).click()]);
  return { nom: dl.suggestedFilename(), octets: readFileSync((await dl.path())!) };
}

/** Choisit un réglage des envois des apprenants. */
const regler = (page: Page, libelle: string) => page.getByLabel('Envois des apprenants').selectOption({ label: libelle });

async function envoyerApprenant(eleve: Page, texte: string, { pour = 'À toute la salle', prenom }: { pour?: string; prenom?: string } = {}) {
  if (prenom) await eleve.getByLabel('Votre prénom').fill(prenom);
  await eleve.getByLabel(pour).check();
  await eleve.locator('#envoi-saisie').fill(texte);
  await eleve.locator('.panneau-envoi').getByRole('button', { name: 'Envoyer', exact: true }).click();
}

test('le formateur envoie plusieurs documents ; l’apprenant les télécharge et ouvre l’image', async ({ context, page }) => {
  await preparer(context);
  const { fichiers } = await fauxServeurs(context);
  const code = await ouvrirFormateur(page);
  const eleve = await context.newPage();
  await eleve.goto(`./#${code}`);

  await page.locator('#joindre').setInputFiles([
    { name: 'cours.pdf', mimeType: 'application/pdf', buffer: PDF },
    { name: 'schema.png', mimeType: 'image/png', buffer: PNG },
    { name: 'exercice.zip', mimeType: 'application/zip', buffer: Buffer.from('PK\u0003\u0004 exercice') },
  ]);
  await expect(page.locator('.pastille')).toHaveCount(3);
  await page.locator('#saisie').fill('Supports du matin');
  await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(page.locator('.message')).toHaveText('Envoyé à la salle.');
  await expect(page.locator('.jauge')).toContainText('Documents en ligne');
  // Chiffrés sur les deux serveurs : rien de lisible chez eux.
  expect(fichiers.size).toBe(6);
  for (const o of fichiers.values()) expect(o.includes(Buffer.from('%PDF')) || o.includes(Buffer.from('exercice'))).toBe(false);

  const carte = eleve.locator('.contenu').first();
  await expect(carte.locator('.badge').first()).toHaveText('Documents');
  await expect(carte).toContainText('Supports du matin');
  await expect(carte.locator('.doc')).toHaveCount(3);
  const pdf = await telecharger(eleve, 'cours.pdf');
  expect(pdf.nom).toBe('cours.pdf');
  expect(pdf.octets.equals(PDF)).toBe(true);
  expect((await telecharger(eleve, 'exercice.zip')).octets.toString()).toContain('exercice');
  await eleve.getByRole('button', { name: 'Ouvrir schema.png' }).click();
  await expect(carte.locator('.doc__apercu img')).toHaveAttribute('src', /^blob:/);
  await expect(carte.locator('.doc__apercu img')).toHaveJSProperty('naturalWidth', 1);
});

test('documents : un seul serveur suffit ; types refusés ; HTML téléchargé sans être affiché', async ({ context, page }) => {
  await preparer(context);
  const { pannes } = await fauxServeurs(context);
  const code = await ouvrirFormateur(page);
  await page.locator('#joindre').setInputFiles([{ name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') }]);
  await expect(page.locator('.message')).toContainText('Type de fichier non accepté');
  await expect(page.locator('.pastille')).toHaveCount(0);

  pannes.add('ntfy.adminforge.de');
  const html = '<script>document.title="pirate"</script>';
  await page.locator('#joindre').setInputFiles([{ name: 'page.html', mimeType: 'text/html', buffer: Buffer.from(html) }]);
  await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(page.locator('.message')).toHaveText('Envoyé à la salle.');
  const eleve = await context.newPage();
  await eleve.goto(`./#${code}`);
  await expect(eleve.getByRole('button', { name: 'Ouvrir page.html' })).toHaveCount(0);
  expect((await telecharger(eleve, 'page.html')).octets.toString()).toBe(html);
  await expect(eleve).toHaveTitle('Relais · Skazy Formation');

  // Les deux serveurs coupés : message clair, les textes passent toujours.
  pannes.add('push.tchncs.de');
  await page.locator('#joindre').setInputFiles([{ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') }]);
  await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(page.locator('.message')).toContainText('Aucun serveur de documents joignable');
  await page.locator('.pastille').getByRole('button', { name: 'Retirer notes.txt' }).click();
  await page.locator('#saisie').fill('Le texte passe');
  await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(eleve.locator('.contenu').first()).toContainText('Le texte passe');
});

test('envoi d’un apprenant à la salle : validé par le formateur, puis publié sous son prénom', async ({ context, page }) => {
  await preparer(context);
  await fauxServeurs(context);
  const code = await ouvrirFormateur(page);
  const lea = await context.newPage();
  await lea.goto(`./#${code}`);
  await expect(lea.locator('#envoi-mention')).toContainText('Le formateur validera avant publication.');
  await envoyerApprenant(lea, 'https://developer.mozilla.org/', { prenom: 'Léa' });
  await expect(lea.locator('.mes-envois li').first()).toContainText('En attente de validation');

  const attente = page.locator('.boite', { has: page.getByRole('heading', { name: 'À valider' }) });
  await expect(attente.locator('.contenu')).toContainText('De Léa');
  await page.getByRole('button', { name: 'Publier : https://developer.mozilla.org/' }).click();
  await expect(attente).toBeHidden();
  await expect(lea.locator('.mes-envois li').first()).toContainText('Publié');
  const carte = lea.locator('.flux .contenu').first();
  await expect(carte).toContainText('De Léa');
  await expect(carte.getByRole('link', { name: 'Ouvrir' })).toHaveAttribute('href', 'https://developer.mozilla.org/');
  await expect(page.locator('.envoyes .auteur')).toHaveText(['Léa']);

  // Prénom gardé ; un refus est signalé.
  await expect(lea.locator('.sous-nom')).toContainText('Léa');
  await lea.waitForTimeout(10_000);
  await envoyerApprenant(lea, 'Hors sujet');
  await page.getByRole('button', { name: 'Refuser : Hors sujet' }).click();
  await expect(lea.locator('.mes-envois li').first()).toContainText('Refusé');
});

test('envoi au formateur : chiffré, dans ses Reçus, partageable avec la salle', async ({ context, page }) => {
  await preparer(context);
  await fauxServeurs(context);
  const code = await ouvrirFormateur(page);
  const tom = await context.newPage();
  await tom.goto(`./#${code}`);
  await expect(tom.getByLabel('Au formateur')).toBeVisible();
  await tom.getByLabel('Votre prénom').fill('Tom');
  await tom.getByLabel('Au formateur').check();
  await expect(tom.locator('#envoi-mention')).toHaveText('Lisible par le formateur seulement.');
  await tom.locator('#envoi-joindre').setInputFiles([{ name: 'rendu.py', mimeType: 'text/x-python', buffer: Buffer.from('print("ok")') }]);
  await tom.locator('#envoi-saisie').fill('Mon exercice secret');
  await tom.locator('.panneau-envoi').getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(tom.locator('.mes-envois li').first()).toContainText('Reçu par le formateur');

  // La boîte ne contient rien de lisible.
  const boite = await tom.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('relais-faux-boite')).map((k) => localStorage.getItem(k)).join(''));
  expect(boite).not.toContain('secret');
  expect(boite).not.toContain('Tom');

  const recus = page.locator('.boite', { has: page.getByRole('heading', { name: 'Reçus' }) });
  await expect(recus.locator('.contenu')).toContainText('Mon exercice secret');
  await expect(recus.locator('.contenu')).toContainText('De Tom');
  expect((await telecharger(page, 'rendu.py')).octets.toString()).toBe('print("ok")');
  // Rien dans la salle tant que le formateur ne partage pas.
  await expect(tom.locator('.flux .contenu')).toHaveCount(0);
  await page.getByRole('button', { name: /^Partager avec la salle/ }).click();
  await expect(tom.locator('.flux .contenu').first()).toContainText('Mon exercice secret');
  expect((await telecharger(tom, 'rendu.py')).octets.toString()).toBe('print("ok")');
});

test('réglages : directement à la salle, au formateur seulement, fermés ; débit limité', async ({ context, page }) => {
  await preparer(context);
  await fauxServeurs(context);
  const code = await ouvrirFormateur(page);
  const lea = await context.newPage();
  await lea.goto(`./#${code}`);

  await regler(page, 'À la salle directement');
  await expect(lea.locator('#envoi-mention')).toHaveText('Visible par toute personne qui a le code.');
  await envoyerApprenant(lea, 'Direct', { prenom: 'Léa' });
  await expect(lea.locator('.flux .contenu').first()).toContainText('Direct');
  await expect(lea.locator('.mes-envois li').first()).toContainText('Publié');
  // Deuxième envoi en moins de 10 s : « Doucement ».
  await envoyerApprenant(lea, 'Trop vite');
  await expect(lea.locator('.mes-envois li').first()).toContainText('Doucement');

  await regler(page, 'Au formateur seulement');
  await expect(lea.getByLabel('À toute la salle')).toBeHidden();
  await expect(lea.getByLabel('Au formateur')).toBeChecked();

  await regler(page, 'Fermés');
  await expect(lea.getByText('Le formateur n’accepte pas d’envois pour l’instant.')).toBeVisible();
  await expect(lea.locator('#envoi-saisie')).toBeHidden();
});

test('formateur absent : l’envoi est traité à son retour', async ({ context, page }) => {
  await preparer(context);
  await fauxServeurs(context);
  const code = await ouvrirFormateur(page);
  await page.goto('./');
  const lea = await context.newPage();
  await lea.goto(`./#${code}`);
  await envoyerApprenant(lea, 'Envoyé pendant l’absence', { prenom: 'Léa' });
  await expect(lea.locator('.mes-envois li').first()).toContainText('Envoi…');
  await page.goto('./#formateur');
  await expect(page.getByRole('button', { name: 'Publier : Envoyé pendant l’absence' })).toBeVisible();
  await expect(lea.locator('.mes-envois li').first()).toContainText('En attente de validation');
});

for (const theme of ['light', 'dark'] as const) {
  test(`documents et envois : mise en page et accessibilité, thème ${theme === 'light' ? 'clair' : 'sombre'}`, async ({ context, page }) => {
    await preparer(context);
    await fauxServeurs(context);
    await context.addInitScript((t) => localStorage.setItem('skazy-outils:theme', JSON.stringify(t)), theme);
    const code = await ouvrirFormateur(page);
    await page.locator('#joindre').setInputFiles([
      { name: 'un-nom-de-document-vraiment-tres-long-pour-voir-si-la-ligne-deborde-sur-un-petit-telephone.pdf', mimeType: 'application/pdf', buffer: PDF },
      { name: 'schema.png', mimeType: 'image/png', buffer: PNG },
    ]);
    await expect(page.locator('.pastille')).toHaveCount(2);
    await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
    await expect(page.locator('.message')).toHaveText('Envoyé à la salle.');
    const lea = await context.newPage();
    await lea.goto(`./#${code}`);
    await envoyerApprenant(lea, 'Une question pour toute la salle', { prenom: 'Léa' });
    await expect(page.getByRole('heading', { name: 'À valider' })).toBeVisible();
    await lea.waitForTimeout(10_000);
    await envoyerApprenant(lea, 'Une question pour le formateur', { pour: 'Au formateur' });
    await expect(page.getByRole('heading', { name: 'Reçus' })).toBeVisible();
    await lea.getByRole('button', { name: 'Ouvrir schema.png' }).click();
    await expect(lea.locator('.doc__apercu img')).toBeVisible();

    for (const largeur of [320, 360, 390, 820, 1280, 1920]) {
      for (const p of [page, lea]) {
        await p.setViewportSize({ width: largeur, height: 800 });
        const deborde = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        expect(deborde, `débordement à ${largeur}px sur ${p.url()}`).toBe(false);
      }
    }
    for (const p of [page, lea]) {
      await p.setViewportSize({ width: 1280, height: 800 });
      const { violations } = await new AxeBuilder({ page: p }).analyze();
      expect(violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target).join(', ')}`), p.url()).toEqual([]);
    }
  });
}
