/**
 * Spec 003 : partage d'écran en images, sur de faux relais, avec un faux partage d'écran
 * (`getDisplayMedia` remplacé par un canevas). Aucun son.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { EMPREINTE } from '../src/acces';

declare global {
  interface Window {
    __ECRAN__?: string;
  }
}

async function preparer(context: BrowserContext) {
  await context.addInitScript((empreinte) => {
    window.__RELAIS_FAUX__ = true;
    if ('speechSynthesis' in window) window.speechSynthesis.speak = () => {};
    // La vidéo d'aperçu (muette, sans piste audio) doit jouer : Chromium est de toute façon coupé (--mute-audio).
    localStorage.setItem('relais:acces', empreinte);
    // Faux écran : un canevas qui affiche le texte de window.__ECRAN__.
    window.__ECRAN__ = 'Diapo 1';
    if (navigator.mediaDevices) {
      navigator.mediaDevices.getDisplayMedia = async () => {
        const c = document.createElement('canvas');
        c.width = 1280;
        c.height = 720;
        const g = c.getContext('2d')!;
        const dessiner = () => {
          g.fillStyle = '#fff';
          g.fillRect(0, 0, c.width, c.height);
          g.fillStyle = '#d81b72';
          g.font = 'bold 120px sans-serif';
          g.fillText(window.__ECRAN__ ?? '', 80, 360);
        };
        dessiner();
        window.setInterval(dessiner, 200);
        return c.captureStream(5);
      };
    }
  }, EMPREINTE);
}

async function ouvrirFormateur(page: Page) {
  await page.goto('./#formateur');
  const code = page.locator('.salle-carte .gros-code');
  await expect(code).toHaveText(/^\d{4}$/, { timeout: 10_000 });
  return (await code.textContent())!;
}

const pannes = (page: Page, liste: number[]) => page.evaluate((l) => (window.__RELAIS_PANNES__ = l), liste);

test('le formateur partage son écran : image en direct, changement, arrivée en cours, arrêt', async ({ context, page }) => {
  await preparer(context);
  const code = await ouvrirFormateur(page);
  const eleve = await context.newPage();
  await eleve.goto(`./#${code}`);
  await expect(eleve.getByRole('heading', { name: 'Écran du formateur' })).toBeHidden();

  await page.getByRole('button', { name: 'Partager mon écran' }).click();
  await expect(page.getByRole('button', { name: 'Arrêter le partage' })).toBeVisible();
  await expect(page.locator('.bloc-ecran [role="status"]')).toContainText('dernière image à', { timeout: 5000 });

  const image = eleve.locator('.ecran__image');
  await expect(eleve.getByRole('heading', { name: 'Écran du formateur' })).toBeVisible();
  await expect(image).toBeVisible({ timeout: 5000 });
  await expect(image).toHaveAttribute('src', /^blob:/);
  await expect(image).toHaveJSProperty('naturalWidth', 1280);
  const premiere = await eleve.locator('.ecran__haut .heure').textContent();

  // L'écran change : nouvelle image en moins de 3 s.
  await page.evaluate(() => (window.__ECRAN__ = 'Diapo 2'));
  await expect(eleve.locator('.ecran__haut .heure')).not.toHaveText(premiere!, { timeout: 4000 });
  // Une image ne compte pas comme une nouveauté.
  await expect(eleve).toHaveTitle('Relais · Skazy Formation');

  // Qui arrive en cours de partage voit l'image tout de suite.
  await eleve.evaluate(() => localStorage.removeItem('relais:apprenant'));
  const retard = await context.newPage();
  await retard.goto(`./#${code}`);
  await expect(retard.locator('.ecran__image')).toBeVisible({ timeout: 3000 });

  // Agrandir, puis Échap.
  await eleve.getByRole('button', { name: 'Agrandir' }).click();
  await expect(eleve.getByRole('dialog', { name: 'Écran du formateur en grand' })).toBeVisible();
  await eleve.keyboard.press('Escape');
  await expect(eleve.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Arrêter le partage' }).click();
  await expect(eleve.getByRole('heading', { name: 'Écran du formateur' })).toBeHidden();
  await expect(retard.getByRole('heading', { name: 'Écran du formateur' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Partager mon écran' })).toBeVisible();
});

test('écran immobile : aucune image envoyée ; le relais écouté tombe, l’image revient par un autre', async ({ context, page }) => {
  await preparer(context);
  const code = await ouvrirFormateur(page);
  const eleve = await context.newPage();
  await eleve.goto(`./#${code}`);
  await page.getByRole('button', { name: 'Partager mon écran' }).click();
  await expect(eleve.locator('.ecran__image')).toBeVisible({ timeout: 5000 });

  // Rien ne bouge pendant 4 s : l'heure de la dernière image ne change pas.
  const statut = page.locator('.bloc-ecran [role="status"]');
  const avant = await statut.textContent();
  await page.waitForTimeout(4000);
  await expect(statut).toHaveText(avant!);

  // Tous les relais MQTT tombent sauf un : l'apprenant le trouve et reçoit la nouvelle image.
  for (const p of [page, eleve]) await pannes(p, [0, 1, 2, 3, 4]);
  const heure = await eleve.locator('.ecran__haut .heure').textContent();
  await page.evaluate(() => (window.__ECRAN__ = 'Après la panne'));
  await expect(eleve.locator('.ecran__haut .heure')).not.toHaveText(heure!, { timeout: 15_000 });
});

for (const theme of ['light', 'dark'] as const) {
  test(`écran partagé : mise en page et accessibilité, thème ${theme === 'light' ? 'clair' : 'sombre'}`, async ({ context, page }) => {
    await preparer(context);
    await context.addInitScript((t) => localStorage.setItem('skazy-outils:theme', JSON.stringify(t)), theme);
    const code = await ouvrirFormateur(page);
    const eleve = await context.newPage();
    await eleve.goto(`./#${code}`);
    await page.getByRole('button', { name: 'Partager mon écran' }).click();
    await expect(eleve.locator('.ecran__image')).toBeVisible({ timeout: 5000 });
    for (const largeur of [320, 360, 390, 820, 1280, 1920]) {
      for (const p of [page, eleve]) {
        await p.setViewportSize({ width: largeur, height: 800 });
        const deborde = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        expect(deborde, `débordement à ${largeur}px sur ${p.url()}`).toBe(false);
      }
    }
    for (const p of [page, eleve]) {
      await p.setViewportSize({ width: 1280, height: 800 });
      const { violations } = await new AxeBuilder({ page: p }).analyze();
      expect(violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target).join(', ')}`), p.url()).toEqual([]);
    }
  });
}
