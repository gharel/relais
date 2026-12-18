/**
 * Essai sur les vrais relais publics (MQTT et ntfy). Lancé seulement à la main :
 * RELAIS_RESEAU_REEL=1 npx playwright test reseau-reel
 */
import { expect, test } from '@playwright/test';
import { EMPREINTE } from '../src/acces';

test.skip(!process.env.RELAIS_RESEAU_REEL, 'réseau réel : à la main seulement');

test('un envoi passe par les vrais relais, et par ntfy seul', async ({ browser }) => {
  test.setTimeout(120_000);
  const formateur = await browser.newContext();
  await formateur.addInitScript((e) => localStorage.setItem('relais:acces', e), EMPREINTE);
  const page = await formateur.newPage();
  await page.goto('./#formateur');
  const code = (await page.locator('.salle-carte .gros-code').textContent({ timeout: 20_000 }))!;
  await expect(page.locator('.salle-carte .gros-code')).toHaveText(/^\d{4}$/);
  await expect(page.locator('.salle-carte .relais-etat summary')).toContainText(/[1-8] relais sur 8/, { timeout: 20_000 });
  console.log('formateur :', await page.locator('.salle-carte .relais-etat summary').textContent());

  // Apprenant dans un autre navigateur : rien en commun que les relais.
  const apprenant = await browser.newContext();
  const eleve = await apprenant.newPage();
  await eleve.goto(`./${code}`);
  await expect(eleve.locator('#etat-direct')).toHaveText('En direct', { timeout: 20_000 });
  const t0 = Date.now();
  await page.locator('#saisie').fill('https://gharel.github.io/quiz/');
  await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(eleve.locator('.contenu').first()).toContainText('gharel.github.io/quiz', { timeout: 10_000 });
  console.log('délai d’arrivée :', Date.now() - t0, 'ms');
  console.log('apprenant :', await eleve.locator('.relais-etat summary').textContent());

  // ntfy seul : un nouvel apprenant qui bloque tous les relais MQTT.
  const seul = await browser.newContext();
  await seul.route(/wss?:\/\//, (r) => r.abort());
  await seul.addInitScript(() => {
    const W = window.WebSocket;
    // @ts-expect-error remplacement volontaire pour l'essai
    window.WebSocket = function () {
      throw new Error('bloqué');
    };
    void W;
  });
  const p3 = await seul.newPage();
  await p3.goto(`./#${code}`);
  await expect(p3.locator('.contenu').first()).toContainText('gharel.github.io/quiz', { timeout: 20_000 });
  await page.locator('#saisie').fill('Par ntfy seul ?');
  await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(p3.locator('.contenu').first()).toContainText('Par ntfy seul', { timeout: 20_000 });

  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Fermer la salle' }).click();
  await expect(eleve.getByText('Le formateur a fermé cette salle.')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(4500);
});

test('documents par les vrais serveurs ntfy, et envois d’un apprenant par la boîte', async ({ browser }) => {
  test.setTimeout(180_000);
  const formateur = await browser.newContext();
  await formateur.addInitScript((e) => localStorage.setItem('relais:acces', e), EMPREINTE);
  const page = await formateur.newPage();
  await page.goto('./#formateur');
  await expect(page.locator('.salle-carte .gros-code')).toHaveText(/^\d{4}$/, { timeout: 20_000 });
  const code = (await page.locator('.salle-carte .gros-code').textContent())!;

  const contenu = `Essai Relais ${Date.now()}`;
  await page.locator('#joindre').setInputFiles([{ name: 'essai.txt', mimeType: 'text/plain', buffer: Buffer.from(contenu) }]);
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(page.locator('.message')).toHaveText('Envoyé à la salle.', { timeout: 60_000 });
  console.log('dépôt du document :', Date.now() - t0, 'ms');

  const apprenant = await browser.newContext({ acceptDownloads: true });
  const eleve = await apprenant.newPage();
  await eleve.goto(`./${code}`);
  await expect(eleve.locator('.doc')).toContainText('essai.txt', { timeout: 20_000 });
  const [dl] = await Promise.all([eleve.waitForEvent('download'), eleve.getByRole('button', { name: 'Télécharger essai.txt' }).click()]);
  const { readFileSync } = await import('node:fs');
  expect(readFileSync((await dl.path())!).toString()).toBe(contenu);

  // Envoi au formateur (chiffré) puis à la salle (après validation).
  await eleve.getByLabel('Votre prénom').fill('Essai');
  await eleve.getByLabel('Au formateur').check();
  await eleve.locator('#envoi-saisie').fill('Question privée');
  await eleve.locator('.panneau-envoi').getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(page.getByText('Question privée')).toBeVisible({ timeout: 20_000 });
  await expect(eleve.locator('.mes-envois li').first()).toContainText('Reçu par le formateur', { timeout: 20_000 });
  await eleve.waitForTimeout(10_500);
  await eleve.getByLabel('À toute la salle').check();
  await eleve.locator('#envoi-saisie').fill('Pour la salle');
  await eleve.locator('.panneau-envoi').getByRole('button', { name: 'Envoyer', exact: true }).click();
  await page.getByRole('button', { name: 'Publier : Pour la salle' }).click({ timeout: 20_000 });
  await expect(eleve.locator('.flux .contenu').first()).toContainText('Pour la salle', { timeout: 20_000 });

  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Fermer la salle' }).click();
  await expect(eleve.getByText('Le formateur a fermé cette salle.')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(4500);
});
