/**
 * Spec 004 : retouches de l'interface et appareils connectés, sur de faux relais. Aucun son.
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
    // Délais de présence raccourcis : un signe de vie toutes les 0,5 s, compté 2 s.
    window.__RELAIS_PRESENCE__ = { periode: 500, fenetre: 2000 };
    if ('speechSynthesis' in window) window.speechSynthesis.speak = () => {};
    localStorage.setItem('relais:acces', empreinte);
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
          g.fillStyle = '#333';
          g.font = 'bold 80px sans-serif';
          g.fillText(window.__ECRAN__ ?? '', 60, 300);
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

async function envoyer(page: Page, texte: string) {
  await page.locator('#saisie').fill(texte);
  await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
}

/** Ouvre un apprenant avec son propre identifiant d'appareil (les onglets partagent le localStorage). */
async function apprenant(context: BrowserContext, code: string, ap: string) {
  const p = await context.newPage();
  await p.addInitScript((a) => localStorage.setItem('relais:appareil', JSON.stringify(a)), ap);
  await p.goto(`./#${code}`);
  await expect(p.getByRole('heading', { name: `Salle ${code}` })).toBeVisible();
  return p;
}

test('appareils connectés : comptés chez le formateur, retirés quand ils partent', async ({ context, page }) => {
  await preparer(context);
  const code = await ouvrirFormateur(page);
  const presents = page.locator('.salle-carte .presents');
  await expect(presents).toHaveText('Aucun appareil connecté pour l’instant');
  const lea = await apprenant(context, code, 'lea1');
  await expect(presents).toHaveText('1 appareil connecté');
  const tom = await apprenant(context, code, 'tom2');
  await expect(presents).toHaveText('2 appareils connectés');
  await tom.close();
  await expect(presents).toHaveText('1 appareil connecté', { timeout: 5000 });
  await lea.close();
  await expect(presents).toHaveText('Aucun appareil connecté pour l’instant', { timeout: 5000 });
});

test('apprenant sur téléphone : le bouton flottant mène au formulaire, absent sur grand écran et envois fermés', async ({ context, page }) => {
  await preparer(context);
  const code = await ouvrirFormateur(page);
  for (const t of ['un', 'deux', 'trois', 'quatre', 'cinq', 'six']) await envoyer(page, `Message ${t}, assez long pour remplir l’écran du téléphone de l’apprenant.`);
  const eleve = await apprenant(context, code, 'ap1');
  await eleve.setViewportSize({ width: 390, height: 700 });
  const flottant = eleve.getByRole('button', { name: 'Envoyer quelque chose' });
  await expect(flottant).toBeVisible();
  await flottant.click();
  await expect(eleve.getByLabel('Votre prénom')).toBeFocused();
  await expect(flottant).toBeHidden();
  await eleve.evaluate(() => window.scrollTo(0, 0));
  await expect(flottant).toBeVisible();
  await eleve.setViewportSize({ width: 1280, height: 800 });
  await expect(flottant).toBeHidden();
  await eleve.setViewportSize({ width: 390, height: 700 });
  await page.getByLabel('Envois des apprenants').selectOption({ label: 'Fermés' });
  await expect(eleve.getByText('Le formateur n’accepte pas d’envois pour l’instant.')).toBeVisible();
  await eleve.evaluate(() => window.scrollTo(0, 0));
  await expect(flottant).toBeHidden();
});

test('formateur : À valider avant les contenus, compté dans le titre ; l’apprenant voit le sort annoncé', async ({ context, page }) => {
  await preparer(context);
  const code = await ouvrirFormateur(page);
  await envoyer(page, 'Bienvenue');
  const lea = await apprenant(context, code, 'lea1');
  await lea.getByLabel('Votre prénom').fill('Léa');
  await lea.locator('#envoi-saisie').fill('https://developer.mozilla.org/fr/docs/Web/JavaScript/Reference/Global_Objects/Array');
  await lea.locator('.panneau-envoi').getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(lea.getByRole('heading', { name: 'Mes envois' })).toBeVisible();
  await expect(lea.locator('.mes-envois .sort')).toHaveText('En attente de validation');

  const titres = page.locator('.colonne-principale h2:visible');
  await expect(titres).toHaveText(['À valider', 'Contenus de la salle']);
  await expect(page).toHaveTitle('(1) Relais · Skazy Formation');
  const carte = page.locator('.boite .contenu');
  // Ouvrir et Copier discrets, Refuser à contour, Publier en dernier.
  await expect(carte.getByRole('link', { name: 'Ouvrir' })).toHaveClass(/bouton--doux/);
  await expect(carte.locator('.contenu__actions > *').last()).toHaveText('Publier');
  await expect(carte.getByRole('button', { name: /^Refuser/ })).toHaveClass(/bouton--contour/);
  // Le lien long se coupe aux « / », jamais au milieu d'un mot.
  expect(await carte.locator('.contenu__lien wbr').count()).toBeGreaterThan(5);

  await carte.getByRole('button', { name: /^Publier/ }).click();
  await expect(page).toHaveTitle('Relais · Skazy Formation');
  await expect(lea.locator('.mes-envois .sort')).toHaveText('Publié');
  await expect(lea.locator('.panneau-envoi .message')).toHaveText('Votre envoi a été publié.');
  // Boutons icônes de la liste, nom accessible inchangé.
  await expect(page.getByRole('button', { name: /^Renvoyer en haut : Bienvenue/ })).toHaveAttribute('title', 'Renvoyer en haut');
});

test('écran partagé : l’image s’agrandit au toucher, taille réelle ; la projection le signale', async ({ context, page }) => {
  await preparer(context);
  const code = await ouvrirFormateur(page);
  const eleve = await apprenant(context, code, 'ap1');
  await page.getByRole('button', { name: 'Partager mon écran' }).click();
  await expect(page.locator('.bloc-ecran [role="status"]')).toHaveText(/^Écran partagé · dernière image à \d\d:\d\d:\d\d$/, { timeout: 5000 });

  await page.getByRole('button', { name: 'Projeter' }).click();
  await expect(page.locator('.projection__ecran')).toHaveText('Écran partagé en direct sur les appareils');
  await page.keyboard.press('Escape');

  await expect(eleve.locator('.ecran__image')).toBeVisible({ timeout: 5000 });
  await eleve.locator('.ecran__image').click();
  const plein = eleve.getByRole('dialog', { name: 'Écran du formateur en grand' });
  await expect(plein).toBeVisible();
  const taille = plein.getByRole('button', { name: 'Taille réelle' });
  await taille.click();
  await expect(taille).toHaveAttribute('aria-pressed', 'true');
  await expect(plein).toHaveClass(/ecran-plein--reel/);
  const { violations } = await new AxeBuilder({ page: eleve }).include('.ecran-plein').analyze();
  expect(violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.failureSummary).join(' | ')}`)).toEqual([]);
  await eleve.keyboard.press('Escape');
  await expect(plein).toBeHidden();

  await page.getByRole('button', { name: 'Arrêter le partage' }).click();
  await page.getByRole('button', { name: 'Projeter' }).click();
  await expect(page.locator('.projection__ecran')).toBeHidden();
});

for (const theme of ['light', 'dark'] as const) {
  test(`retouches : mise en page et accessibilité, thème ${theme === 'light' ? 'clair' : 'sombre'}`, async ({ context, page }) => {
    await preparer(context);
    await context.addInitScript((t) => localStorage.setItem('skazy-outils:theme', JSON.stringify(t)), theme);
    const code = await ouvrirFormateur(page);
    await envoyer(page, 'SELECT nom, prenom\nFROM apprenants\nWHERE present = 1;');
    await envoyer(page, 'https://gharel.github.io/une-adresse-tres-longue-pour-voir-si-elle-deborde/sur/un/petit/telephone/index.html');
    const lea = await apprenant(context, code, 'lea1');
    await lea.getByLabel('Votre prénom').fill('Léa');
    await lea.locator('#envoi-saisie').fill('https://developer.mozilla.org/fr/docs/Web/JavaScript/Reference/Global_Objects/Array/prototype/flatMap');
    await lea.locator('.panneau-envoi').getByRole('button', { name: 'Envoyer', exact: true }).click();
    await expect(page.locator('.boite .contenu')).toHaveCount(1);
    await expect(page.locator('.presents')).toHaveText('1 appareil connecté');

    for (const largeur of [320, 360, 390, 820, 1280, 1920]) {
      for (const p of [page, lea]) {
        await p.setViewportSize({ width: largeur, height: 800 });
        const deborde = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        expect(deborde, `débordement à ${largeur}px sur ${p.url()}`).toBe(false);
      }
    }
    for (const largeur of [390, 1280]) {
      for (const p of [page, lea]) {
        await p.setViewportSize({ width: largeur, height: 800 });
        await p.evaluate(() => window.scrollTo(0, 0));
        const { violations } = await new AxeBuilder({ page: p }).analyze();
        expect(violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target).join(', ')}`), `${p.url()} à ${largeur}px`).toEqual([]);
      }
    }
  });
}

for (const [largeur, hauteur] of [
  [844, 390],
  [390, 844],
] as const) {
  test(`écran agrandi sur téléphone (${largeur}×${hauteur}) : l’image remplit l’écran sans déborder`, async ({ context, page }) => {
    await preparer(context);
    const code = await ouvrirFormateur(page);
    const eleve = await apprenant(context, code, 'ap1');
    // Avant le plein écran : le navigateur refuse de redimensionner une fenêtre en plein écran.
    await eleve.setViewportSize({ width: largeur, height: hauteur });
    await page.getByRole('button', { name: 'Partager mon écran' }).click();
    await eleve.locator('.ecran__image').click({ timeout: 8000 });
    const img = eleve.locator('.ecran-plein img');
    await expect(img).toBeVisible();
    // Image 16:9 ajustée : elle touche les bords en largeur ou en hauteur, et tient dans l'écran.
    const r = await img.evaluate((i: HTMLImageElement) => {
      const b = i.getBoundingClientRect();
      const echelle = Math.min(b.width / i.naturalWidth, b.height / i.naturalHeight);
      return { bas: b.bottom, droite: b.right, l: i.naturalWidth * echelle, h: i.naturalHeight * echelle };
    });
    expect(r.bas).toBeLessThanOrEqual(hauteur + 1);
    expect(r.droite).toBeLessThanOrEqual(largeur + 1);
    expect(Math.max(r.l / largeur, r.h / hauteur)).toBeGreaterThan(0.95);
  });
}

test('colonnes latérales : tiennent dans la fenêtre, « Mes envois » limité à trois', async ({ context, page }) => {
  test.setTimeout(90_000);
  await preparer(context);
  const code = await ouvrirFormateur(page);
  const lea = await apprenant(context, code, 'lea1');
  await page.setViewportSize({ width: 1280, height: 800 });
  await lea.setViewportSize({ width: 1280, height: 800 });
  // Colonne du formateur au repos : entière à l'écran, sans défilement.
  const carte = await page.locator('.salle-carte').evaluate((e) => ({ h: e.scrollHeight, bas: e.getBoundingClientRect().bottom }));
  expect(carte.bas).toBeLessThanOrEqual(800);
  expect(carte.h).toBeLessThan(700);
  await lea.getByLabel('Votre prénom').fill('Léa');
  for (const t of ['un', 'deux', 'trois', 'quatre']) {
    await lea.locator('#envoi-saisie').fill(`Envoi ${t}`);
    await lea.locator('.panneau-envoi').getByRole('button', { name: 'Envoyer', exact: true }).click();
    await expect(lea.locator('.mes-envois li').first()).toContainText(`Envoi ${t}`, { timeout: 15_000 });
    // Débit : un envoi toutes les 10 s.
    if (t !== 'quatre') await lea.waitForTimeout(10_200);
  }
  await expect(lea.locator('.mes-envois li')).toHaveCount(3);
  await lea.getByRole('button', { name: 'Voir l’autre envoi' }).click();
  await expect(lea.locator('.mes-envois li')).toHaveCount(4);
  await lea.getByRole('button', { name: 'Voir moins' }).click();
  await expect(lea.locator('.mes-envois li')).toHaveCount(3);
});

test('envoi du formateur : « Joindre » et le type sur une ligne, même sur téléphone, sans vide dessous', async ({ context, page }) => {
  await preparer(context);
  await ouvrirFormateur(page);
  for (const largeur of [360, 390, 820, 1280]) {
    await page.setViewportSize({ width: largeur, height: 800 });
    const joindre = (await page.locator('.panneau-formateur .envoi > :first-child').boundingBox())!;
    const type = (await page.locator('#type').boundingBox())!;
    expect(Math.abs(joindre.y + joindre.height / 2 - (type.y + type.height / 2)), `largeur ${largeur}`).toBeLessThan(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  // Message vide : la carte se termine sous l'aide.
  const panneau = (await page.locator('.panneau-formateur').boundingBox())!;
  const aide = (await page.locator('#saisie-aide').boundingBox())!;
  expect(panneau.y + panneau.height - (aide.y + aide.height)).toBeLessThan(24);
});

test('formateur : « Se déconnecter » redemande le mot de passe, la salle reste ouverte', async ({ context, page }) => {
  await preparer(context);
  await context.addInitScript((e) => localStorage.setItem('skq.acces', e), EMPREINTE);
  const code = await ouvrirFormateur(page);
  await envoyer(page, 'Reste visible');
  const lea = await apprenant(context, code, 'lea1');
  await expect(lea.getByText('Reste visible')).toBeVisible();
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByRole('heading', { name: 'Espace formateur' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText(`La salle ${code} reste ouverte`);
  expect(await page.evaluate(() => [localStorage.getItem('relais:acces'), localStorage.getItem('skq.acces')])).toEqual([null, null]);
  await expect(lea.getByText('Reste visible')).toBeVisible();
});
