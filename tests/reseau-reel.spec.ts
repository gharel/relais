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
