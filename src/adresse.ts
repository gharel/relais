/**
 * Adresses de Relais. Aucune adresse n'est écrite en dur : tout se calcule depuis la page ouverte,
 * pour passer un jour à une adresse plus courte sans toucher au code.
 */

export type Route = { nom: 'accueil' } | { nom: 'salle'; code: string } | { nom: 'formateur' };

/** Lit la page demandée : `#formateur`, ou un code dans `#4821`, `?4821` ou le chemin `/4821`. */
export function lireRoute(loc: { pathname: string; search: string; hash: string }): Route {
  const hash = decodeURIComponent(loc.hash.replace(/^#\/?/, '')).trim();
  if (/^formateur$/i.test(hash)) return { nom: 'formateur' };
  for (const morceau of [hash, loc.search.replace(/^\?/, ''), loc.pathname.match(/\/(\d{4})\/?$/)?.[1] ?? '']) {
    const code = morceau.match(/^(?:code=)?(\d{4})$/)?.[1];
    if (code) return { nom: 'salle', code };
  }
  return { nom: 'accueil' };
}

/** Dossier de l'appli (`/relais/`), d'après le chemin de la page, code éventuel retiré. */
export const dossier = (pathname: string) => pathname.replace(/\d{4}\/?$/, '').replace(/[^/]*$/, '');

/** Adresse complète d'une salle, celle du QR code : `https://gharel.github.io/relais/4821`. */
export const adresseSalle = (loc: { origin: string; pathname: string }, code: string) =>
  `${loc.origin}${dossier(loc.pathname)}${code}`;

/** La même, sans `https://`, pour l'afficher et la taper. */
export const adresseCourte = (adresse: string) => adresse.replace(/^https?:\/\//, '');
