/**
 * La salle de l'apprenant : les contenus, en direct, du plus récent au plus ancien, et l'envoi d'un
 * texte, d'un lien ou de documents à toute la salle ou au formateur seulement (selon son réglage).
 * La salle est gardée sur l'appareil jusqu'à minuit, et la connexion maintenue toute la journée.
 */
import { ABANDON, DELAIS_RENVOI, LIBELLE_SORT, type Destinataire, type Envoi } from '../boite';
import { chiffrerPour } from '../chiffre';
import { afficher, h, heure, heureSecondes, icone } from '../dom';
import type { Image } from '../ecran';
import { preparerFichier } from '../fichiers';
import { appareil, ecrireApprenant, ecrirePrenom, lireApprenant, lirePrenom, minuitSuivant, type EnvoiGarde, type SalleApprenant } from '../memoire';
import { deviner, MAX_CARACTERES, MAX_PRENOM, nettoyerPrenom, nouvelId, preparerContenu, REGLAGE_DEFAUT, type Etat } from '../modele';
import { delaisPresence, signePresence } from '../presence';
import { Salle } from '../salle';
import { carteContenu, compteContenus, etatRelais, resume, temoinDirect } from './communs';
import { zoneJoindre } from './joindre';

const TITRE = 'Relais · Skazy Formation';
const MAX_ENVOIS = 20;
/** Annonce du sort d'un envoi, quand le formateur l'a traité. */
const ANNONCE_SORT: Partial<Record<string, string>> = {
  p: 'Votre envoi a été publié.',
  x: 'Votre envoi a été refusé.',
  r: 'Votre envoi est arrivé chez le formateur.',
};

export function vueApprenant(code: string, changerDeSalle: () => void): () => void {
  // Salle gardée sur l'appareil : la même que la veille de minuit, ou une nouvelle.
  const gardee = lireApprenant();
  const memoire: SalleApprenant = gardee?.code === code ? gardee : { code, expire: minuitSuivant(), etat: null, vus: [], envois: [] };
  memoire.envois ??= [];
  ecrireApprenant(memoire);
  const vus = new Set(memoire.vus);
  /** Arrivés pendant que l'onglet était caché : comptés dans le titre et marqués « Nouveau ». */
  const nonVus = new Set<string>();
  let premier = memoire.etat === null && vus.size === 0;

  const compte = h('span', { class: 'compte' });
  const flux = h('div', { class: 'flux', 'aria-live': 'polite' });
  const alerte = h('p', { class: 'bandeau-alerte', role: 'status', hidden: true }, 'Connexion perdue. Relais se reconnecte tout seul ; les contenus déjà reçus restent là.');
  const relais = etatRelais();

  // Écran du formateur (spec 003)
  const imageEcran = h('img', { class: 'ecran__image', alt: 'Écran du formateur (toucher pour agrandir)', hidden: true });
  imageEcran.addEventListener('click', () => agrandir());
  const attenteEcran = h('p', { class: 'aide ecran__attente' }, 'Connexion à l’écran du formateur…');
  const heureEcran = h('span', { class: 'heure' });
  let urlEcran: string | null = null;
  let plein: HTMLElement | null = null;
  const fermerPlein = () => {
    if (!plein) return;
    document.removeEventListener('keydown', clavierPlein);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    plein.remove();
    plein = null;
    boutonAgrandir.focus();
  };
  const clavierPlein = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') fermerPlein();
  };
  const boutonAgrandir = h('button', { type: 'button', class: 'bouton bouton--doux bouton--petit' }, 'Agrandir');
  /** En grand : l'image ajustée à l'écran, ou à sa taille réelle (on la fait défiler pour lire du code). */
  const agrandir = () => {
    if (!urlEcran || plein) return;
    const fermerBouton = h('button', { type: 'button', class: 'bouton bouton--doux bouton--petit', onclick: fermerPlein }, 'Fermer');
    const boutonTaille = h('button', { type: 'button', class: 'bouton bouton--doux bouton--petit', 'aria-pressed': 'false' }, 'Taille réelle');
    const img = h('img', { src: urlEcran, alt: 'Écran du formateur' });
    // Cadre défilant : atteignable au clavier (flèches) en taille réelle.
    const cadre = h('div', { class: 'ecran-plein__cadre', tabindex: 0, role: 'region', 'aria-label': 'Image de l’écran' }, img);
    const basculer = () => {
      const reelle = !plein!.classList.contains('ecran-plein--reel');
      plein!.classList.toggle('ecran-plein--reel', reelle);
      boutonTaille.setAttribute('aria-pressed', String(reelle));
    };
    boutonTaille.addEventListener('click', basculer);
    img.addEventListener('click', basculer);
    plein = h(
      'div',
      { class: 'ecran-plein', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Écran du formateur en grand' },
      cadre,
      h('div', { class: 'ecran-plein__boutons' }, boutonTaille, fermerBouton),
    );
    document.body.append(plein);
    document.addEventListener('keydown', clavierPlein);
    fermerBouton.focus();
    plein.requestFullscreen?.().catch(() => {});
  };
  boutonAgrandir.addEventListener('click', agrandir);
  const blocEcran = h(
    'section',
    { class: 'ecran-partage', hidden: true, 'aria-labelledby': 'titre-ecran' },
    h('div', { class: 'ecran__haut' }, h('span', { class: 'badge' }, 'En direct'), h('h2', { id: 'titre-ecran' }, 'Écran du formateur'), heureEcran, boutonAgrandir),
    attenteEcran,
    imageEcran,
  );
  const montrerImage = (image: Image) => {
    if (blocEcran.hidden) return;
    const url = URL.createObjectURL(new Blob([image.octets as BlobPart], { type: 'image/jpeg' }));
    const ancienne = urlEcran;
    urlEcran = url;
    imageEcran.src = url;
    imageEcran.width = image.largeur;
    imageEcran.height = image.hauteur;
    imageEcran.hidden = false;
    attenteEcran.hidden = true;
    boutonAgrandir.disabled = false;
    heureEcran.textContent = `Image de ${heureSecondes(image.n)}`;
    const imgPlein = plein?.querySelector('img');
    if (imgPlein) imgPlein.src = url;
    if (ancienne) window.setTimeout(() => URL.revokeObjectURL(ancienne), 5000);
  };
  const majEcran = (etat: Etat | null) => {
    const actif = !!etat?.ecran && !etat.ferme;
    if (actif === !blocEcran.hidden) return;
    blocEcran.hidden = !actif;
    if (!actif) {
      fermerPlein();
      imageEcran.hidden = true;
      imageEcran.removeAttribute('src');
      attenteEcran.hidden = false;
      boutonAgrandir.disabled = true;
      heureEcran.textContent = '';
      if (urlEcran) URL.revokeObjectURL(urlEcran);
      urlEcran = null;
    }
    salle.ecouterEcran(actif);
  };
  boutonAgrandir.disabled = true;

  // Envoyer : à toute la salle ou au formateur
  const message = h('p', { class: 'message', role: 'status' });
  const choixTous = h('input', { type: 'radio', name: 'pour', id: 'pour-tous', value: 'tous', checked: true });
  const choixFormateur = h('input', { type: 'radio', name: 'pour', id: 'pour-formateur', value: 'formateur' });
  const ligneTous = h('span', { class: 'choix' }, choixTous, h('label', { for: 'pour-tous' }, 'À toute la salle'));
  const ligneFormateur = h('span', { class: 'choix' }, choixFormateur, h('label', { for: 'pour-formateur' }, 'Au formateur'));
  const champPrenom = h('input', { id: 'prenom', type: 'text', maxlength: MAX_PRENOM, autocomplete: 'given-name', value: lirePrenom() ?? '' });
  const blocPrenom = h('div', { class: 'champ' }, h('label', { for: 'prenom', class: 'etiquette' }, 'Votre prénom'), champPrenom);
  const nomActuel = h('b', {});
  const blocNom = h(
    'p',
    { class: 'aide sous-nom' },
    'Envoyé sous le nom ',
    nomActuel,
    ' · ',
    h(
      'button',
      {
        type: 'button',
        class: 'lien-action',
        onclick: () => {
          blocNom.hidden = true;
          blocPrenom.hidden = false;
          champPrenom.focus();
        },
      },
      'Modifier',
    ),
  );
  const majNom = () => {
    const p = lirePrenom();
    nomActuel.textContent = p ?? '';
    blocNom.hidden = !p;
    blocPrenom.hidden = !!p;
  };
  majNom();
  const saisie = h('textarea', { id: 'envoi-saisie', rows: 3, maxlength: MAX_CARACTERES, 'aria-describedby': 'envoi-mention' });
  const etiquetteSaisie = h('label', { for: 'envoi-saisie', class: 'etiquette' }, 'Un texte, un lien ou du code');
  const joindre = zoneJoindre(
    'envoi-joindre',
    (m) => (message.textContent = m),
    () => {
      etiquetteSaisie.textContent = joindre.fichiers().length ? 'Une légende (facultative)' : 'Un texte, un lien ou du code';
    },
    'Joindre',
  );
  const mention = h('p', { id: 'envoi-mention', class: 'aide' });
  const boutonEnvoyer = h('button', { type: 'button', class: 'bouton' }, 'Envoyer');
  const mesEnvois = h('ol', { class: 'mes-envois', 'aria-labelledby': 'titre-mes-envois' });
  /** Les 3 derniers envois ; les autres sur demande, pour garder la colonne courte. */
  const VISIBLES = 3;
  let tousEnvois = false;
  const boutonTous = h('button', { type: 'button', class: 'lien-action', 'aria-controls': 'liste-mes-envois', onclick: () => ((tousEnvois = !tousEnvois), rendreEnvois()) });
  mesEnvois.id = 'liste-mes-envois';
  const blocMesEnvois = h('div', { class: 'bloc-mes-envois', hidden: true }, h('h3', { id: 'titre-mes-envois' }, 'Mes envois'), mesEnvois, boutonTous);
  const fermes = h('p', { class: 'aide', hidden: true }, 'Le formateur n’accepte pas d’envois pour l’instant.');
  const formulaire = h(
    'div',
    { class: 'composer' },
    h('fieldset', { class: 'destinataire' }, h('legend', { class: 'etiquette' }, 'Destinataire'), ligneTous, ligneFormateur),
    blocPrenom,
    blocNom,
    etiquetteSaisie,
    saisie,
    joindre.pastilles,
    h('div', { class: 'envoi' }, joindre.bouton, boutonEnvoyer),
    mention,
    message,
  );
  const panneauEnvoi = h('section', { class: 'panneau panneau-envoi', 'aria-labelledby': 'titre-envoi' }, h('h2', { id: 'titre-envoi' }, 'Envoyer quelque chose'), fermes, formulaire, blocMesEnvois);
  joindre.brancher(panneauEnvoi, saisie);

  // Écran étroit : un bouton flottant mène au formulaire d'envoi, tout en bas de la page.
  const flottant = h(
    'button',
    {
      type: 'button',
      class: 'bouton envoi-flottant',
      hidden: true,
      onclick: () => {
        const doux = !matchMedia('(prefers-reduced-motion: reduce)').matches;
        panneauEnvoi.scrollIntoView({ behavior: doux ? 'smooth' : 'auto', block: 'start' });
        (blocPrenom.hidden ? saisie : champPrenom).focus({ preventScroll: true });
      },
    },
    icone('i-paper-plane', 16),
    'Envoyer quelque chose',
  );
  let panneauVu = false;
  const majFlottant = () => (flottant.hidden = formulaire.hidden || panneauEnvoi.hidden || panneauVu);
  const observateur =
    'IntersectionObserver' in window
      ? new IntersectionObserver((entrees) => {
          panneauVu = entrees.some((e) => e.isIntersecting);
          majFlottant();
        })
      : null;
  observateur?.observe(panneauEnvoi);

  afficher(
    h(
      'div',
      { class: 'page-salle' },
      flottant,
      h('section', { class: 'colonne' }, h('div', { class: 'titre' }, h('h1', {}, `Salle ${code}`), compte), alerte, blocEcran, flux),
      h(
        'aside',
        { class: 'colonne-cote' },
        panneauEnvoi,
        h(
          'section',
          { class: 'panneau panneau--discret', 'aria-labelledby': 'titre-cette-salle' },
          h('h2', { id: 'titre-cette-salle' }, 'Cette salle'),
          h('p', { class: 'aide' }, 'Gardée sur cet appareil jusqu’à minuit, sans retaper le code.'),
          h('button', { type: 'button', class: 'bouton bouton--doux bouton--petit', onclick: changerDeSalle }, 'Changer de salle'),
          relais.bloc,
        ),
      ),
    ),
  );

  const titre = () => {
    document.title = (nonVus.size ? `(${nonVus.size}) ` : '') + TITRE;
  };
  const visible = () => document.visibilityState === 'visible';
  const sauver = () => ecrireApprenant(memoire);

  /** Ce que le formateur permet, et la mention sous le bouton. */
  const majEnvoi = () => {
    const etat = memoire.etat;
    const reglage = etat?.envois ?? REGLAGE_DEFAUT;
    const ferme = !etat || !!etat.ferme || reglage === 'ferme';
    fermes.hidden = !ferme || !etat || !!etat.ferme;
    formulaire.hidden = ferme;
    panneauEnvoi.hidden = !!etat?.ferme;
    ligneTous.hidden = reglage === 'formateur';
    ligneFormateur.hidden = !etat?.cle;
    if (ligneTous.hidden) choixFormateur.checked = true;
    if (ligneFormateur.hidden) choixTous.checked = true;
    const pour: Destinataire = choixFormateur.checked ? 'formateur' : 'tous';
    mention.textContent =
      pour === 'formateur'
        ? 'Lisible par le formateur seulement.'
        : reglage === 'valides'
          ? 'Visible par toute personne qui a le code. Le formateur validera avant publication.'
          : 'Visible par toute personne qui a le code.';
    majFlottant();
  };
  choixTous.addEventListener('change', majEnvoi);
  choixFormateur.addEventListener('change', majEnvoi);

  const rendreEnvois = () => {
    const envois = memoire.envois ?? [];
    blocMesEnvois.hidden = !envois.length;
    boutonTous.hidden = envois.length <= VISIBLES;
    const reste = envois.length - VISIBLES;
    boutonTous.textContent = tousEnvois ? 'Voir moins' : reste > 1 ? `Voir les ${reste} autres` : 'Voir l’autre envoi';
    boutonTous.setAttribute('aria-expanded', String(tousEnvois));
    mesEnvois.replaceChildren(
      ...(tousEnvois ? envois : envois.slice(0, VISIBLES)).map((e) =>
        h(
          'li',
          { class: `envoi-${e.sort ?? 'envoi'}` },
          h('span', { class: 't' }, e.resume),
          h('small', {}, `${e.pour === 'formateur' ? 'Au formateur' : 'À la salle'} · ${heure(e.h)}`),
          h('span', { class: 'sort' }, LIBELLE_SORT[e.sort ?? 'envoi']),
          e.sort === 'perdu' &&
            e.texte &&
            h(
              'button',
              {
                type: 'button',
                class: 'lien-action',
                onclick: () => {
                  e.sort = undefined;
                  e.h = Date.now();
                  e.n = 0;
                  salle.deposer(e.texte!);
                  sauver();
                  rendreEnvois();
                },
              },
              'Réessayer',
            ),
        ),
      ),
    );
  };

  /** Lit le sort des envois dans les accusés du formateur. */
  const majSorts = (etat: Etat) => {
    let change = false;
    for (const e of memoire.envois ?? []) {
      const a = etat.accuses?.find((x) => x.id === e.id);
      if (a && a.s !== e.sort) {
        e.sort = a.s;
        const annonce = ANNONCE_SORT[a.s];
        if (annonce) message.textContent = annonce;
        // Plus besoin de renvoyer : le formateur l'a traité.
        delete e.texte;
        change = true;
      }
    }
    if (change) {
      sauver();
      rendreEnvois();
    }
  };

  let envoiEnCours = false;
  const envoyer = async () => {
    if (envoiEnCours) return;
    const etat = memoire.etat;
    const pour: Destinataire = choixFormateur.checked ? 'formateur' : 'tous';
    const prenom = blocPrenom.hidden ? lirePrenom() : nettoyerPrenom(champPrenom.value);
    if (!prenom) {
      message.textContent = 'Indiquez d’abord votre prénom.';
      blocPrenom.hidden = false;
      champPrenom.focus();
      return;
    }
    const t = saisie.value.trim();
    const choisis = joindre.fichiers();
    if (!t && !choisis.length) {
      message.textContent = 'Écrivez d’abord un texte ou un lien, ou joignez des documents.';
      saisie.focus();
      return;
    }
    if (!etat || (pour === 'formateur' && !etat.cle)) {
      message.textContent = 'Le formateur n’est pas encore joignable. Réessayez dans un instant.';
      return;
    }
    envoiEnCours = true;
    boutonEnvoyer.disabled = true;
    joindre.activer(false);
    try {
      ecrirePrenom(prenom);
      majNom();
      const parts = choisis.map(() => 0);
      const progres = () => (message.textContent = `Dépôt… ${Math.round((parts.reduce((a, b) => a + b, 0) / Math.max(1, choisis.length)) * 100)} %`);
      if (choisis.length) progres();
      const docs = await Promise.all(
        choisis.map(async (f, i) => (await preparerFichier(code, f, (x) => ((parts[i] = x), progres()))).fiche),
      );
      const contenu = preparerContenu(t, deviner(t), { docs, de: prenom });
      const corps = { de: prenom, contenu };
      const envoi: Envoi = { app: 'relais', v: 2, code, id: nouvelId(), ap: appareil(), pour, h: Date.now() };
      if (pour === 'tous') envoi.corps = corps;
      else envoi.x = await chiffrerPour(etat.cle!, JSON.stringify(corps));
      const texte = JSON.stringify(envoi);
      salle.deposer(texte);
      const garde: EnvoiGarde = { id: envoi.id, pour, resume: resume(contenu), h: Date.now(), n: 0, texte };
      memoire.envois = [garde, ...(memoire.envois ?? [])].slice(0, MAX_ENVOIS);
      sauver();
      rendreEnvois();
      saisie.value = '';
      joindre.vider();
      message.textContent = pour === 'formateur' ? 'Envoyé au formateur.' : 'Envoyé.';
    } catch (e) {
      message.textContent = (e as Error).message;
    } finally {
      envoiEnCours = false;
      boutonEnvoyer.disabled = false;
      joindre.activer(true);
    }
  };
  boutonEnvoyer.addEventListener('click', () => void envoyer());
  saisie.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      void envoyer();
    }
  });

  /** Renvoie les envois sans accusé (10 s, 30 s, 1 min, puis chaque minute), 10 min au plus. */
  const renvoyer = () => {
    const maintenant = Date.now();
    let change = false;
    for (const e of memoire.envois ?? []) {
      if (e.sort) continue;
      if (maintenant - e.h > ABANDON || !e.texte) {
        e.sort = 'perdu';
        change = true;
      } else if (e.n < DELAIS_RENVOI.length && maintenant - e.h >= DELAIS_RENVOI[e.n]) {
        e.n++;
        salle.deposer(e.texte);
        change = true;
      }
    }
    if (change) {
      sauver();
      rendreEnvois();
    }
  };

  const rendre = (etat: Etat | null, nouveaux: Set<string>) => {
    majEnvoi();
    majEcran(etat);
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
    const avant = memoire.etat;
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
    else sauver();
    majSorts(etat);
    // Un état qui ne change que les accusés ou les sources ne refait pas les cartes (téléchargement en cours, aperçu ouvert).
    const memesCartes = avant && !avant.ferme === !etat.ferme && JSON.stringify(avant.contenus.map((c) => [c.id, c.docs?.map((f) => f.src)])) === JSON.stringify(etat.contenus.map((c) => [c.id, c.docs?.map((f) => f.src)]));
    if (memesCartes && !nouveaux.size) {
      majEnvoi();
      majEcran(etat);
    }
    else rendre(etat, nouveaux);
    titre();
  };

  // Déclaré avant la salle : un relais peut changer d'état dès son ouverture.
  let temoin: ReturnType<typeof temoinDirect> | undefined;
  const salle: Salle = new Salle(code, {
    onEtat: recevoir,
    onEcran: montrerImage,
    onStatut: () => {
      relais.maj(salle);
      temoin?.maj();
    },
  });
  if (memoire.etat) salle.amorcer(memoire.etat);
  rendre(memoire.etat, new Set());
  rendreEnvois();
  relais.maj(salle);
  temoin = temoinDirect(salle, (coupe) => (alerte.hidden = !coupe));
  const minuteurRenvoi = window.setInterval(renvoyer, 2000);

  // Signe de vie (spec 004) : le formateur compte les appareils connectés.
  const signe = signePresence(appareil());
  const signaler = () => {
    if (!memoire.etat?.ferme) salle.signaler(signe);
  };
  signaler();
  const minuteurPresence = window.setInterval(signaler, delaisPresence().periode);

  // Retour sur l'onglet, sortie de veille, retour du réseau : relecture complète de l'état.
  let effacement: number | undefined;
  const reveil = () => {
    if (!visible()) return;
    salle.relire();
    signaler();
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
    window.clearInterval(minuteurRenvoi);
    window.clearInterval(minuteurPresence);
    observateur?.disconnect();
    fermerPlein();
    if (urlEcran) URL.revokeObjectURL(urlEcran);
    temoin?.arret();
    salle.fermer();
    document.title = TITRE;
  };
}
