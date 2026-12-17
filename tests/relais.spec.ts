/**
 * Parcours de Relais, sur de faux relais (BroadcastChannel entre les onglets d'un même navigateur) :
 * aucun réseau réel, aucun son. Le serveur imite GitHub Pages (404.html pour /relais/4821).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { EMPREINTE } from '../src/acces';

async function preparer(context: BrowserContext, { formateur = true } = {}) {
  await context.addInitScript(
    ({ empreinte, formateur }) => {
      window.__RELAIS_FAUX__ = true;
      // Relais ne parle pas ; par précaution, aucune voix ni aucun son pendant les tests.
      if ('speechSynthesis' in window) window.speechSynthesis.speak = () => {};
      HTMLMediaElement.prototype.play = () => Promise.resolve();
      if (formateur) localStorage.setItem('relais:acces', empreinte);
    },
    { empreinte: EMPREINTE, formateur },
  );
}

/** Ouvre l'espace formateur et attend le code de la salle. */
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

const pannes = (page: Page, liste: number[]) => page.evaluate((l) => (window.__RELAIS_PANNES__ = l), liste);

test('le code tapé ouvre la salle, gardée jusqu’à minuit', async ({ context, page }) => {
  await preparer(context, { formateur: false });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Rejoindre une salle' })).toBeVisible();
  await page.getByLabel('Code de la salle').fill('4821');
  await expect(page.getByRole('heading', { name: 'Salle 4821' })).toBeVisible();
  await expect(page).toHaveURL(/\/relais\/#4821$/);
  // Rouvrir l'accueil, l'onglet fermé ou le navigateur relancé : retour direct dans la salle.
  const autre = await context.newPage();
  await autre.goto('./');
  await expect(autre.getByRole('heading', { name: 'Salle 4821' })).toBeVisible();
  // « Changer de salle » en sort.
  await autre.getByRole('button', { name: 'Changer de salle' }).click();
  await expect(autre.getByRole('heading', { name: 'Rejoindre une salle' })).toBeVisible();
  await autre.goto('./');
  await expect(autre.getByRole('heading', { name: 'Rejoindre une salle' })).toBeVisible();
});

test('les trois entrées mènent à la même salle, /relais/4821 compris', async ({ context, page }) => {
  await preparer(context, { formateur: false });
  for (const adresse of ['./4821', './4821/', './?4821', './#4821']) {
    await page.goto(adresse);
    await expect(page.getByRole('heading', { name: 'Salle 4821' })).toBeVisible();
    await expect(page).toHaveURL(/\/relais\/#4821$/);
  }
});

test('un envoi arrive aussitôt, et chez qui arrive ensuite', async ({ context, page }) => {
  await preparer(context);
  const code = await ouvrirFormateur(page);
  await expect(page.locator('.salle-carte .adresse')).toHaveText(`localhost:4190/relais/${code}`);

  const eleve = await context.newPage();
  await eleve.goto(`./${code}`);
  await expect(eleve.getByText('Rien pour l’instant')).toBeVisible();

  const debut = Date.now();
  await envoyer(page, 'https://gharel.github.io/quiz/');
  const carte = eleve.locator('.contenu').first();
  await expect(carte).toContainText('https://gharel.github.io/quiz/', { timeout: 2000 });
  expect(Date.now() - debut).toBeLessThan(2000);
  await expect(carte.locator('.badge').first()).toHaveText('Lien');
  await expect(carte.getByRole('link', { name: 'Ouvrir' })).toHaveAttribute('href', 'https://gharel.github.io/quiz/');
  await expect(carte.getByRole('link', { name: 'Ouvrir' })).toHaveAttribute('rel', 'noopener noreferrer');

  await envoyer(page, 'SELECT nom\nFROM apprenants;');
  await expect(eleve.locator('.contenu').first().locator('pre')).toHaveText('SELECT nom\nFROM apprenants;');
  await envoyer(page, '<img src=x onerror=alert(1)>');
  await expect(eleve.locator('.contenu').first()).toContainText('<img src=x onerror=alert(1)>');
  await expect(eleve.locator('.contenu img')).toHaveCount(0);

  // Copier
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await eleve.locator('.contenu').last().getByRole('button', { name: 'Copier' }).click();
  await expect(eleve.locator('.contenu').last().getByRole('button', { name: 'Copié' })).toBeVisible();
  expect(await eleve.evaluate(() => navigator.clipboard.readText())).toBe('https://gharel.github.io/quiz/');

  // Qui arrive en retard reçoit tout d'un coup.
  await eleve.close();
  await page.evaluate(() => localStorage.removeItem('relais:apprenant'));
  const retard = await context.newPage();
  await retard.goto(`./#${code}`);
  await expect(retard.locator('.contenu')).toHaveCount(3);
  await expect(retard.locator('.compte')).toHaveText('3 contenus');
});

test('le formateur supprime, renvoie en haut, efface tout', async ({ context, page }) => {
  await preparer(context);
  const code = await ouvrirFormateur(page);
  const eleve = await context.newPage();
  await eleve.goto(`./#${code}`);
  for (const t of ['un', 'deux', 'trois']) await envoyer(page, t);
  await expect(eleve.locator('.contenu .contenu__corps')).toHaveText(['trois', 'deux', 'un']);
  await page.getByRole('button', { name: 'Renvoyer en haut : un' }).click();
  await expect(eleve.locator('.contenu .contenu__corps')).toHaveText(['un', 'trois', 'deux']);
  await page.getByRole('button', { name: 'Supprimer : trois' }).click();
  await expect(eleve.locator('.contenu .contenu__corps')).toHaveText(['un', 'deux']);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Tout effacer' }).click();
  await expect(eleve.getByText('Rien pour l’instant')).toBeVisible();
});

test('nouveautés comptées dans le titre quand l’onglet est caché', async ({ context, page }) => {
  await preparer(context);
  const code = await ouvrirFormateur(page);
  const eleve = await context.newPage();
  await eleve.goto(`./#${code}`);
  await expect(eleve.getByText('Rien pour l’instant')).toBeVisible();
  await eleve.evaluate(() => Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }));
  await envoyer(page, 'Pause de 10 minutes.');
  await envoyer(page, 'Reprise à 10 h 30.');
  await expect(eleve).toHaveTitle('(2) Relais · Skazy Formation');
  await expect(eleve.locator('.contenu.non-vu')).toHaveCount(2);
  await eleve.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(eleve).toHaveTitle('Relais · Skazy Formation', { timeout: 8000 });
});

test('fonctionne avec 6 relais sur 8 coupés, puis avec un seul serveur ntfy', async ({ context, page }) => {
  await preparer(context);
  const code = await ouvrirFormateur(page);
  const eleve = await context.newPage();
  await eleve.goto(`./#${code}`);
  for (const p of [page, eleve]) await pannes(p, [0, 1, 2, 3, 4, 5]);
  await envoyer(page, 'Avec deux relais');
  await expect(eleve.locator('.contenu').first()).toContainText('Avec deux relais');
  await expect(page.locator('.salle-carte .relais-etat summary')).toContainText('2 relais sur 8 joignables');
  for (const p of [page, eleve]) await pannes(p, [0, 1, 2, 3, 4, 5, 6]);
  await envoyer(page, 'Avec un seul ntfy');
  await expect(eleve.locator('.contenu').first()).toContainText('Avec un seul ntfy');
});

test('coupure du réseau : « Reconnexion… » après 5 s, puis tout est rattrapé', async ({ context, page }) => {
  await preparer(context);
  const code = await ouvrirFormateur(page);
  const eleve = await context.newPage();
  await eleve.goto(`./#${code}`);
  await expect(eleve.locator('#etat-direct')).toHaveText('En direct');
  await pannes(eleve, [0, 1, 2, 3, 4, 5, 6, 7]);
  await expect(eleve.locator('#etat-direct')).toHaveText('En direct', { timeout: 3000 });
  await expect(eleve.locator('#etat-direct')).toHaveText('Reconnexion…', { timeout: 8000 });
  await expect(eleve.getByText('Connexion perdue.')).toBeVisible();
  await envoyer(page, 'Envoyé pendant la coupure');
  await expect(eleve.locator('.contenu')).toHaveCount(0);
  await pannes(eleve, []);
  await expect(eleve.locator('#etat-direct')).toHaveText('En direct');
  await expect(eleve.locator('.contenu').first()).toContainText('Envoyé pendant la coupure');
  await expect(eleve.getByText('Connexion perdue.')).toBeHidden();
});

test('le formateur retrouve sa salle et fait foi ; fermer la salle prévient les apprenants', async ({ context, page }) => {
  await preparer(context);
  const code = await ouvrirFormateur(page);
  await envoyer(page, 'gardé');
  await page.reload();
  await expect(page.locator('.salle-carte .gros-code')).toHaveText(code);
  await expect(page.locator('.envoyes .t')).toHaveText(['gardé']);

  const eleve = await context.newPage();
  await eleve.goto(`./#${code}`);
  await expect(eleve.locator('.contenu')).toHaveCount(1);
  // Un faux état de version plus haute est remplacé par celui du formateur.
  await eleve.evaluate((c) => {
    const faux = { app: 'relais', v: 1, code: c, version: Date.now() + 1000, ts: Date.now(), contenus: [{ id: 'faux1', type: 'texte', t: 'faux', h: Date.now() }] };
    for (let i = 0; i < 8; i++) {
      localStorage.setItem(`relais-faux:${i}:skazy-relais/v1/${c}/etat`, JSON.stringify(faux));
      new BroadcastChannel(`relais-faux-${i}`).postMessage({ sujet: `skazy-relais/v1/${c}/etat`, texte: JSON.stringify(faux) });
    }
  }, code);
  await expect(eleve.locator('.contenu .contenu__corps')).toHaveText(['gardé']);

  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Fermer la salle' }).click();
  await expect(page.getByRole('heading', { name: 'Salle fermée' })).toBeVisible();
  await expect(eleve.getByText('Le formateur a fermé cette salle.')).toBeVisible();
  await page.getByRole('button', { name: 'Ouvrir une nouvelle salle' }).click();
  await expect(page.locator('.salle-carte .gros-code')).toHaveText(/^\d{4}$/, { timeout: 10_000 });
});

test('projeter : QR, adresse et code en grand, Échap ferme', async ({ context, page }) => {
  await preparer(context);
  const code = await ouvrirFormateur(page);
  await envoyer(page, 'https://gharel.github.io/pro/');
  await page.getByRole('button', { name: 'Projeter' }).click();
  const ecran = page.getByRole('dialog', { name: `Projection de la salle ${code}` });
  await expect(ecran.locator('.gros-code')).toHaveText(code);
  await expect(ecran.locator('.adresse')).toHaveText(`localhost:4190/relais/${code}`);
  await expect(ecran.locator('.dernier')).toContainText('https://gharel.github.io/pro/');
  await expect(ecran.getByRole('img', { name: `QR code de la salle ${code}` })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ecran).toHaveCount(0);
});

test('l’espace formateur demande le mot de passe de l’animateur', async ({ context, page }) => {
  await preparer(context, { formateur: false });
  await page.goto('./#formateur');
  await page.getByLabel('Mot de passe').fill('pas le bon');
  await page.getByRole('button', { name: 'Entrer' }).click();
  await expect(page.getByRole('alert')).toContainText('Mot de passe incorrect');
});

test('thème commun aux outils : système, clair, sombre', async ({ context, page }) => {
  await preparer(context, { formateur: false });
  await page.goto('./');
  const bouton = page.locator('#bouton-theme');
  await expect(bouton).toHaveAttribute('aria-label', 'Thème : celui du système. Changer de thème');
  await bouton.click();
  await expect(bouton).toHaveAttribute('aria-label', 'Thème : clair. Changer de thème');
  expect(await page.evaluate(() => localStorage.getItem('skazy-outils:theme'))).toBe('"light"');
  await bouton.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await bouton.click();
  expect(await page.evaluate(() => localStorage.getItem('skazy-outils:theme'))).toBeNull();
});

for (const theme of ['light', 'dark'] as const) {
  test(`mise en page et accessibilité, thème ${theme === 'light' ? 'clair' : 'sombre'}`, async ({ context, page }) => {
    await preparer(context);
    await context.addInitScript((t) => localStorage.setItem('skazy-outils:theme', JSON.stringify(t)), theme);
    const code = await ouvrirFormateur(page);
    await envoyer(page, 'https://gharel.github.io/une-adresse-tres-longue-pour-voir-si-elle-deborde/sur/un/petit/telephone/index.html');
    await envoyer(page, 'function bonjour() {\n  return "Bonjour la salle, ceci est une ligne de code assez longue pour passer à la ligne";\n}');
    await envoyer(page, 'Wi-Fi de la salle : Skazy-Formation, mot de passe au tableau.');
    const eleve = await context.newPage();
    const vide = await context.newPage();
    await vide.goto('./?vide');
    await eleve.goto(`./#${code}`);
    await expect(eleve.locator('.contenu')).toHaveCount(3);

    for (const largeur of [320, 360, 390, 820, 1280, 1920]) {
      for (const p of [page, eleve, vide]) {
        await p.setViewportSize({ width: largeur, height: 800 });
        const deborde = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        expect(deborde, `débordement à ${largeur}px sur ${p.url()}`).toBe(false);
      }
    }
    for (const p of [page, eleve, vide]) {
      await p.setViewportSize({ width: 1280, height: 800 });
      const { violations } = await new AxeBuilder({ page: p }).analyze();
      expect(violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target).join(', ')}`), p.url()).toEqual([]);
    }
  });
}
