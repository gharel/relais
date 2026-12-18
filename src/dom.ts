/**
 * Petits outils d'affichage. Tout texte passe par textContent : aucun contenu reçu n'est jamais
 * interprété comme du HTML.
 */
type Enfant = Node | string | null | undefined | false;
type Attributs = Record<string, string | number | boolean | undefined | ((ev: Event) => void)>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attributs = {}, ...enfants: Enfant[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [cle, valeur] of Object.entries(attrs)) {
    if (valeur === undefined || valeur === false) continue;
    if (typeof valeur === 'function') el.addEventListener(cle.replace(/^on/, ''), valeur);
    else if (cle === 'class') el.className = String(valeur);
    else if (valeur === true) el.setAttribute(cle, '');
    else el.setAttribute(cle, String(valeur));
  }
  for (const e of enfants) if (e !== null && e !== undefined && e !== false) el.append(e);
  return el;
}

/** Copie dans le presse-papiers, avec un repli pour les navigateurs qui refusent l'API. */
export async function copier(texte: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texte);
    return true;
  } catch {
    const zone = h('textarea', { readonly: true, 'aria-hidden': 'true', class: 'hors-ecran' });
    zone.value = texte;
    document.body.append(zone);
    zone.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    zone.remove();
    return ok;
  }
}

/** Bouton Copier, qui affiche « Copié » un instant. */
export function boutonCopier(texte: () => string, classe = 'bouton bouton--doux bouton--petit') {
  const b = h('button', { type: 'button', class: classe }, 'Copier');
  b.addEventListener('click', async () => {
    const ok = await copier(texte());
    b.textContent = ok ? 'Copié' : 'Copie impossible';
    b.classList.toggle('copie', ok);
    window.setTimeout(() => {
      b.textContent = 'Copier';
      b.classList.remove('copie');
    }, 1600);
  });
  return b;
}

const heureFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
export const heure = (ms: number) => heureFmt.format(new Date(ms));
const secondesFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const heureSecondes = (ms: number) => secondesFmt.format(new Date(ms));

export const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** Change le contenu de la page. */
export function afficher(...enfants: Enfant[]) {
  const app = document.getElementById('app')!;
  app.replaceChildren(...(enfants.filter(Boolean) as (Node | string)[]));
}

/** Icône du jeu de symboles de la page (index.html), décorative : le bouton porte le nom. */
export function icone(id: string, taille = 16) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(taille));
  svg.setAttribute('height', String(taille));
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
}
