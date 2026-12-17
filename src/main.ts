/**
 * Point d'entrée : lit la page demandée (accueil, salle, espace formateur) et l'affiche.
 * Une salle mémorisée ramène directement l'apprenant dans sa salle, sans code.
 */
import './style.css';
import { dossier, lireRoute, type Route } from './adresse';
import { ecrireApprenant, lireApprenant } from './memoire';
import { installerTheme } from './theme';
import { vueAccueil } from './vues/accueil';
import { vueApprenant } from './vues/apprenant';
import { vueFormateur } from './vues/formateur';

installerTheme();

let arret: () => void = () => {};
/** Page affichée, pour ne pas la refaire quand popstate et hashchange arrivent ensemble. */
let affichee = '';

/** Adresse propre d'une page : `/relais/#4821`, `/relais/#formateur` ou `/relais/`. */
const adresse = (route: Route) =>
  dossier(location.pathname) + (route.nom === 'salle' ? `#${route.code}` : route.nom === 'formateur' ? '#formateur' : '');

function aller(route: Route, remplacer = false) {
  const cible = adresse(route);
  if (location.pathname + location.search + location.hash !== cible) history[remplacer ? 'replaceState' : 'pushState'](null, '', cible);
  rendre(route);
}

function rendre(route: Route) {
  affichee = adresse(route);
  arret();
  arret = () => {};
  document.getElementById('app')!.focus({ preventScroll: true });
  window.scrollTo(0, 0);
  if (route.nom === 'formateur') {
    arret = vueFormateur();
    return;
  }
  if (route.nom === 'salle') {
    arret = vueApprenant(route.code, () => {
      ecrireApprenant(null);
      aller({ nom: 'accueil' });
    });
    return;
  }
  // Accueil : une salle gardée sur l'appareil ramène directement dedans.
  const gardee = lireApprenant();
  if (gardee) return aller({ nom: 'salle', code: gardee.code }, true);
  vueAccueil((code) => aller({ nom: 'salle', code }));
}

function depuisAdresse() {
  // `?4821` et `/4821` (servi par 404.html) deviennent `#4821` : une seule forme d'adresse.
  const route = lireRoute(location);
  if (adresse(route) === affichee && route.nom !== 'accueil') return;
  aller(route, true);
}

addEventListener('popstate', depuisAdresse);
addEventListener('hashchange', depuisAdresse);
depuisAdresse();
