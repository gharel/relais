/**
 * Espace formateur : mot de passe de l'animateur, puis « Ma salle » (code gardé sur l'appareil),
 * l'envoi, la liste des contenus, la projection, et l'état des relais. L'appareil du formateur
 * fait foi : il republie l'état à chaque ouverture et toutes les 5 minutes.
 */
import { blockMessage, currentFailures, isUnlocked, unlock } from '../acces';
import { adresseCourte, adresseSalle, dossier } from '../adresse';
import { afficher, boutonCopier, h, heure } from '../dom';
import { ecrireFormateur, lireFormateur, type SalleFormateur } from '../memoire';
import {
  ajouter,
  deviner,
  etatVide,
  fermer,
  MAX_CARACTERES,
  rafraichir,
  remonter,
  reprendre,
  supprimer,
  tirerCode,
  toutEffacer,
  type Etat,
  type TypeContenu,
} from '../modele';
import { Salle, sonderCodesPris } from '../salle';
import { compteContenus, etatRelais, NOM_TYPE, qrCode, temoinDirect } from './communs';

const REPUBLICATION = 5 * 60 * 1000;

export function vueFormateur(): () => void {
  let arret: () => void = () => {};
  let fini = false;
  const lancer = (fn: () => () => void) => {
    arret();
    arret = fini ? () => {} : fn();
  };

  const ouvrirConsole = async () => {
    const gardee = lireFormateur();
    if (gardee) return lancer(() => consoleFormateur(gardee, recommencer));
    afficher(
      h(
        'section',
        { class: 'accueil' },
        h('h1', {}, 'Ma salle'),
        h('p', { role: 'status' }, 'Recherche d’un code libre sur les relais…'),
      ),
    );
    const { pris } = await sonderCodesPris();
    if (fini) return;
    const code = tirerCode(pris);
    const salle: SalleFormateur = { code, etat: etatVide(code) };
    ecrireFormateur(salle);
    lancer(() => consoleFormateur(salle, recommencer));
  };
  const recommencer = () => void ouvrirConsole();

  if (isUnlocked()) void ouvrirConsole();
  else formulaireMotDePasse(() => void ouvrirConsole());

  return () => {
    fini = true;
    arret();
  };
}

function formulaireMotDePasse(ouvert: () => void) {
  const champ = h('input', { id: 'mdp', type: 'password', autocomplete: 'current-password', required: true, 'aria-describedby': 'mdp-erreur' });
  const erreur = h('p', { id: 'mdp-erreur', class: 'erreur', role: 'alert' }, blockMessage(currentFailures(), Date.now()));
  const bouton = h('button', { type: 'submit', class: 'bouton' }, 'Entrer');
  afficher(
    h(
      'section',
      { class: 'accueil' },
      h('img', { src: './favicon.svg', width: 72, height: 72, alt: '' }),
      h('h1', {}, 'Espace formateur'),
      h('p', {}, 'Le mot de passe de l’animateur, le même que pour Quiz et Mini-jeux.'),
      h(
        'form',
        {
          class: 'rejoindre',
          onsubmit: async (ev) => {
            ev.preventDefault();
            bouton.disabled = true;
            const ok = await unlock(champ.value);
            bouton.disabled = false;
            if (ok) return ouvert();
            erreur.textContent = blockMessage(currentFailures(), Date.now()) || 'Mot de passe incorrect.';
            champ.select();
          },
        },
        h('label', { for: 'mdp' }, 'Mot de passe'),
        champ,
        bouton,
        erreur,
      ),
      h('p', { class: 'pied' }, h('a', { href: './' }, 'Rejoindre une salle comme apprenant')),
    ),
  );
  champ.focus({ preventScroll: true });
}

function consoleFormateur(memoire: SalleFormateur, recommencer: () => void): () => void {
  const { code } = memoire;
  let mien: Etat = rafraichir(memoire.etat);
  const adresse = adresseSalle(location, code);

  const sauver = () => ecrireFormateur({ code, etat: mien });
  const publier = (etat: Etat, periodique = false) => {
    mien = etat;
    sauver();
    salle.publier(etat, periodique);
    rendre();
  };

  // Saisie
  const saisie = h('textarea', { id: 'saisie', rows: 4, maxlength: MAX_CARACTERES, 'aria-describedby': 'saisie-aide' });
  const choixType = h(
    'select',
    { id: 'type', 'aria-label': 'Type du contenu' },
    h('option', { value: 'auto' }, 'Type deviné'),
    h('option', { value: 'lien' }, 'Lien'),
    h('option', { value: 'texte' }, 'Texte'),
    h('option', { value: 'code' }, 'Code'),
  );
  const compteur = h('span', { class: 'compteur', 'aria-live': 'polite' });
  const message = h('p', { class: 'message', role: 'status' });
  const majSaisie = () => {
    const t = saisie.value.trim();
    compteur.textContent = `${saisie.value.length} / ${MAX_CARACTERES}`;
    choixType.options[0].textContent = t ? `Type deviné : ${NOM_TYPE[deviner(t)].toLowerCase()}` : 'Type deviné';
  };
  const envoyer = () => {
    const t = saisie.value.trim();
    if (!t) {
      message.textContent = 'Écrivez d’abord un lien, un texte ou un extrait de code.';
      saisie.focus();
      return;
    }
    try {
      const type = choixType.value === 'auto' ? deviner(t) : (choixType.value as TypeContenu);
      const { etat, retires } = ajouter(mien, t, type);
      publier(etat);
      saisie.value = '';
      choixType.value = 'auto';
      majSaisie();
      message.textContent = retires
        ? `Envoyé. ${retires > 1 ? `Les ${retires} plus anciens contenus ont été retirés` : 'Le plus ancien contenu a été retiré'} (30 au plus).`
        : 'Envoyé à la salle.';
      saisie.focus();
    } catch (e) {
      message.textContent = (e as Error).message;
    }
  };
  saisie.addEventListener('input', majSaisie);
  saisie.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      envoyer();
    }
  });
  majSaisie();

  // Liste des contenus envoyés
  const liste = h('ol', { class: 'envoyes' });
  const compte = h('span', { class: 'compte' });
  const effacerTout = h('button', {
    type: 'button',
    class: 'lien-action',
    onclick: () => {
      if (confirm('Effacer tous les contenus de la salle, chez tous les apprenants ?')) publier(toutEffacer(mien));
    },
  }, 'Tout effacer');

  const dernier = h('b', {});
  const rendre = () => {
    compte.textContent = compteContenus(mien.contenus.length);
    effacerTout.hidden = !mien.contenus.length;
    dernier.textContent = mien.contenus[0]?.t.split('\n')[0] ?? 'rien pour l’instant';
    if (!mien.contenus.length) {
      liste.replaceChildren(h('li', { class: 'vide' }, 'Rien d’envoyé pour l’instant.'));
      return;
    }
    liste.replaceChildren(
      ...mien.contenus.map((c, i) =>
        h(
          'li',
          {},
          h('span', { class: 'badge' }, NOM_TYPE[c.type]),
          h('span', { class: 't', title: c.t }, c.t.split('\n')[0]),
          h('time', { class: 'heure' }, heure(c.h)),
          h(
            'span',
            { class: 'actions' },
            i > 0 &&
              h('button', { type: 'button', class: 'lien-action', 'aria-label': `Renvoyer en haut : ${c.t.split('\n')[0].slice(0, 60)}`, onclick: () => publier(remonter(mien, c.id)) }, 'Renvoyer en haut'),
            h('button', { type: 'button', class: 'lien-action', 'aria-label': `Supprimer : ${c.t.split('\n')[0].slice(0, 60)}`, onclick: () => publier(supprimer(mien, c.id)) }, 'Supprimer'),
          ),
        ),
      ),
    );
  };

  // Ma salle
  const relais = etatRelais();
  const projeter = () => ouvrirProjection(code, adresse, () => mien);
  afficher(
    h(
      'div',
      { class: 'page-formateur' },
      h(
        'section',
        { class: 'panneau' },
        h('h1', {}, 'Envoyer à la salle'),
        h('label', { for: 'saisie', class: 'etiquette' }, 'Un lien, un texte ou un extrait de code'),
        saisie,
        h(
          'div',
          { class: 'envoi' },
          h('button', { type: 'button', class: 'bouton', onclick: envoyer }, 'Envoyer'),
          choixType,
          compteur,
        ),
        h('p', { id: 'saisie-aide', class: 'aide' }, 'Ctrl+Entrée envoie. Visible par toute personne qui a le code : n’envoyez pas de mot de passe personnel.'),
        message,
        h('div', { class: 'titre-liste' }, h('h2', {}, 'Contenus de la salle'), compte, effacerTout),
        liste,
      ),
      h(
        'aside',
        { class: 'panneau salle-carte' },
        h('h2', {}, 'Ma salle'),
        qrCode(adresse, `QR code de la salle ${code}`),
        h('p', { class: 'gros-code', 'aria-label': `Code ${code.split('').join(' ')}` }, code),
        h('p', { class: 'adresse' }, adresseCourte(adresse)),
        h('div', { class: 'boutons' }, h('button', { type: 'button', class: 'bouton', onclick: projeter }, 'Projeter'), boutonCopier(() => adresse, 'bouton bouton--doux')),
        relais.bloc,
        h('p', { class: 'aide' }, 'Le même code sert d’une séance à l’autre, tant que la salle n’est pas fermée.'),
        h(
          'button',
          {
            type: 'button',
            class: 'lien-action',
            onclick: () => {
              if (!confirm(`Fermer la salle ${code} ? Les contenus sont effacés chez tous les apprenants et le code est libéré.`)) return;
              publier(fermer(mien));
              ecrireFormateur(null);
              window.setTimeout(() => salle.fermer(), 4000);
              fermee = true;
              afficher(
                h(
                  'section',
                  { class: 'accueil' },
                  h('h1', {}, 'Salle fermée'),
                  h('p', {}, `La salle ${code} est fermée et son code libéré.`),
                  h('button', { type: 'button', class: 'bouton', onclick: recommencer }, 'Ouvrir une nouvelle salle'),
                ),
              );
            },
          },
          'Fermer la salle',
        ),
      ),
    ),
  );

  let fermee = false;
  // Déclaré avant la salle : un relais peut changer d'état dès son ouverture.
  let temoin: ReturnType<typeof temoinDirect> | undefined;
  const salle: Salle = new Salle(code, {
    onEtat: (recu) => {
      const repris = reprendre(mien, recu);
      if (!repris) return;
      if (repris.version === recu.version) {
        mien = repris;
        sauver();
      } else publier(repris);
    },
    onStatut: () => {
      relais.maj(salle);
      temoin?.maj();
    },
  });
  // À chaque ouverture : l'état de l'appareil fait foi et répare les relais.
  publier(mien);
  relais.maj(salle);
  temoin = temoinDirect(salle);
  const minuteur = window.setInterval(() => {
    if (!fermee) publier(rafraichir(mien), true);
  }, REPUBLICATION);
  const reveil = () => {
    if (document.visibilityState === 'visible' && !fermee) {
      salle.relire();
      publier(rafraichir(mien), true);
    }
  };
  document.addEventListener('visibilitychange', reveil);
  addEventListener('online', reveil);
  saisie.focus({ preventScroll: true });

  return () => {
    window.clearInterval(minuteur);
    document.removeEventListener('visibilitychange', reveil);
    removeEventListener('online', reveil);
    temoin?.arret();
    // Salle fermée : le minuteur laisse d'abord partir l'état fermé vers les relais.
    if (!fermee) salle.fermer();
  };
}

/** Projection plein écran : QR géant, adresse, code en gros, dernier contenu envoyé. */
function ouvrirProjection(code: string, adresse: string, etat: () => Etat) {
  const precedent = document.activeElement as HTMLElement | null;
  const dernier = h('b', {});
  const majDernier = () => (dernier.textContent = etat().contenus[0]?.t.split('\n')[0] ?? 'rien pour l’instant');
  majDernier();
  const fermerBouton = h('button', { type: 'button', class: 'bouton bouton--doux projection__fermer' }, 'Fermer');
  const racine = adresseCourte(`${location.origin}${dossier(location.pathname)}`).replace(/\/$/, '');
  const ecran = h(
    'div',
    { class: 'projection', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Projection de la salle ${code}` },
    qrCode(adresse, `QR code de la salle ${code}`),
    h(
      'div',
      { class: 'projection__texte' },
      h('p', { class: 'etape' }, 'Scannez, ou ouvrez'),
      h('p', { class: 'adresse' }, adresseCourte(adresse)),
      h('p', { class: 'etape' }, `ou ${racine}, puis tapez le code`),
      h('p', { class: 'gros-code' }, code),
      h('p', { class: 'dernier' }, 'Dernier envoi : ', dernier),
    ),
    fermerBouton,
  );
  const minuteur = window.setInterval(majDernier, 1000);
  const fermerProjection = () => {
    window.clearInterval(minuteur);
    document.removeEventListener('keydown', clavier);
    document.removeEventListener('fullscreenchange', pleinEcran);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    ecran.remove();
    precedent?.focus();
  };
  const clavier = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') fermerProjection();
  };
  fermerBouton.addEventListener('click', fermerProjection);
  document.addEventListener('keydown', clavier);
  // Sortie du plein écran (Échap du navigateur) : la projection se ferme aussi.
  const pleinEcran = () => {
    if (!document.fullscreenElement && ecran.isConnected) fermerProjection();
  };
  document.addEventListener('fullscreenchange', pleinEcran);
  document.body.append(ecran);
  fermerBouton.focus();
  ecran.requestFullscreen?.().catch(() => {});
}
