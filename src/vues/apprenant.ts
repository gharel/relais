/**
 * La salle de l'apprenant : les contenus du formateur, en direct, du plus récent au plus ancien.
 * La salle est gardée sur l'appareil jusqu'à minuit, et la connexion maintenue toute la journée.
 */
import { afficher, h } from '../dom';
import { ecrireApprenant, lireApprenant, minuitSuivant, type SalleApprenant } from '../memoire';
import type { Etat } from '../modele';
import { Salle } from '../salle';
import { carteContenu, compteContenus, etatRelais, temoinDirect } from './communs';

const TITRE = 'Relais · Skazy Formation';

export function vueApprenant(code: string, changerDeSalle: () => void): () => void {
  // Salle gardée sur l'appareil : la même que la veille de minuit, ou une nouvelle.
  const gardee = lireApprenant();
  const memoire: SalleApprenant = gardee?.code === code ? gardee : { code, expire: minuitSuivant(), etat: null, vus: [] };
  ecrireApprenant(memoire);
  const vus = new Set(memoire.vus);
  /** Arrivés pendant que l'onglet était caché : comptés dans le titre et marqués « Nouveau ». */
  const nonVus = new Set<string>();
  let premier = memoire.etat === null && vus.size === 0;

  const compte = h('span', { class: 'compte' });
  const flux = h('div', { class: 'flux', 'aria-live': 'polite' });
  const alerte = h('p', { class: 'bandeau-alerte', role: 'status', hidden: true }, 'Connexion perdue. Relais se reconnecte tout seul ; les contenus déjà reçus restent là.');
  const relais = etatRelais();
  afficher(
    h(
      'div',
      { class: 'page-salle' },
      h('section', { class: 'colonne' }, h('div', { class: 'titre' }, h('h1', {}, `Salle ${code}`), compte), alerte, flux),
      h(
        'aside',
        { class: 'colonne-cote' },
        h(
          'div',
          { class: 'panneau' },
          h('h2', {}, 'Pour toute la journée'),
          h('p', {}, 'Salle mémorisée jusqu’à minuit sur cet appareil : rouvrez Relais, sans code. Laissez l’onglet ouvert, tout arrive ici, même après une mise en veille.'),
          h('button', { type: 'button', class: 'bouton bouton--doux bouton--petit', onclick: changerDeSalle }, 'Changer de salle'),
        ),
        h('div', { class: 'panneau' }, h('h2', {}, 'Relais réseau'), relais.bloc),
      ),
    ),
  );

  const titre = () => {
    document.title = (nonVus.size ? `(${nonVus.size}) ` : '') + TITRE;
  };
  const visible = () => document.visibilityState === 'visible';

  const rendre = (etat: Etat | null, nouveaux: Set<string>) => {
    if (etat?.ferme) {
      flux.replaceChildren(
        h(
          'div',
          { class: 'vide' },
          h('p', {}, 'Le formateur a fermé cette salle.'),
          h('button', { type: 'button', class: 'bouton', onclick: changerDeSalle }, 'Rejoindre une autre salle'),
        ),
      );
      compte.textContent = '';
      return;
    }
    const contenus = etat?.contenus ?? [];
    compte.textContent = compteContenus(contenus.length);
    if (!contenus.length) {
      flux.replaceChildren(h('p', { class: 'vide' }, 'Rien pour l’instant. Ce que le formateur envoie apparaîtra ici, sans recharger la page.'));
      return;
    }
    flux.replaceChildren(...contenus.map((c) => carteContenu(c, { nouveau: nouveaux.has(c.id), nonVu: nonVus.has(c.id) })));
  };

  const recevoir = (etat: Etat) => {
    const nouveaux = new Set<string>();
    if (!premier) for (const c of etat.contenus) if (!vus.has(c.id)) nouveaux.add(c.id);
    premier = false;
    for (const c of etat.contenus) vus.add(c.id);
    if (!visible()) for (const id of nouveaux) nonVus.add(id);
    // Ne garde que les identifiants encore utiles.
    const actuels = new Set(etat.contenus.map((c) => c.id));
    for (const id of nonVus) if (!actuels.has(id)) nonVus.delete(id);
    memoire.etat = etat;
    memoire.vus = [...actuels];
    if (etat.ferme) ecrireApprenant(null);
    else ecrireApprenant(memoire);
    rendre(etat, nouveaux);
    titre();
  };

  // Déclaré avant la salle : un relais peut changer d'état dès son ouverture.
  let temoin: ReturnType<typeof temoinDirect> | undefined;
  const salle: Salle = new Salle(code, {
    onEtat: recevoir,
    onStatut: () => {
      relais.maj(salle);
      temoin?.maj();
    },
  });
  if (memoire.etat) salle.amorcer(memoire.etat);
  rendre(memoire.etat, new Set());
  relais.maj(salle);
  temoin = temoinDirect(salle, (coupe) => (alerte.hidden = !coupe));

  // Retour sur l'onglet, sortie de veille, retour du réseau : relecture complète de l'état.
  let effacement: number | undefined;
  const reveil = () => {
    if (!visible()) return;
    salle.relire();
    if (nonVus.size) {
      window.clearTimeout(effacement);
      effacement = window.setTimeout(() => {
        nonVus.clear();
        titre();
        flux.querySelectorAll('.non-vu').forEach((el) => el.classList.remove('non-vu'));
      }, 4000);
    }
  };
  document.addEventListener('visibilitychange', reveil);
  addEventListener('pageshow', reveil);
  addEventListener('online', reveil);
  titre();

  return () => {
    document.removeEventListener('visibilitychange', reveil);
    removeEventListener('pageshow', reveil);
    removeEventListener('online', reveil);
    window.clearTimeout(effacement);
    temoin?.arret();
    salle.fermer();
    document.title = TITRE;
  };
}
