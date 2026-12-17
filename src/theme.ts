/**
 * Thème commun aux outils Skazy Formation (même origine : un choix fait dans l'un vaut pour tous).
 * Bouton : système, clair, sombre, puis de nouveau système. Repris de pro/site/assets/js/theme.js.
 */
export const CLE_THEME = 'skazy-outils:theme';
export type Theme = 'auto' | 'light' | 'dark';

const THEMES: Record<Theme, { suivant: Theme; icone: string; nom: string }> = {
  auto: { suivant: 'light', icone: 'circle-half-stroke', nom: 'Thème : celui du système' },
  light: { suivant: 'dark', icone: 'sun', nom: 'Thème : clair' },
  dark: { suivant: 'auto', icone: 'moon', nom: 'Thème : sombre' },
};
const BARRE = { light: '#ffffff', dark: '#1f1f1f' };

export function lireTheme(brut: string | null): Theme {
  try {
    const t: unknown = JSON.parse(brut ?? 'null');
    return t === 'light' || t === 'dark' ? t : 'auto';
  } catch {
    return 'auto';
  }
}

export const nomTheme = (t: Theme) => `${THEMES[t].nom}. Changer de thème`;
export const themeSuivant = (t: Theme) => THEMES[t].suivant;

function lire(): Theme {
  try {
    return lireTheme(localStorage.getItem(CLE_THEME));
  } catch {
    return 'auto';
  }
}

export function installerTheme() {
  const bouton = document.getElementById('bouton-theme') as HTMLButtonElement;
  const usage = bouton.querySelector('use')!;
  let theme = lire();
  const appliquer = () => {
    if (theme === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      const schema = meta.media.includes('dark') ? 'dark' : 'light';
      meta.content = BARRE[theme === 'auto' ? schema : theme];
    }
    usage.setAttribute('href', `#i-${THEMES[theme].icone}`);
    bouton.setAttribute('aria-label', nomTheme(theme));
    bouton.title = nomTheme(theme);
  };
  appliquer();
  bouton.hidden = false;
  bouton.addEventListener('click', () => {
    theme = themeSuivant(theme);
    try {
      if (theme === 'auto') localStorage.removeItem(CLE_THEME);
      else localStorage.setItem(CLE_THEME, JSON.stringify(theme));
    } catch {
      /* le choix vaut pour cette visite */
    }
    appliquer();
  });
  const resynchroniser = () => {
    theme = lire();
    appliquer();
  };
  addEventListener('storage', (ev) => {
    if (ev.key === CLE_THEME || ev.key === null) resynchroniser();
  });
  addEventListener('pageshow', (ev) => {
    if (ev.persisted) resynchroniser();
  });
}
