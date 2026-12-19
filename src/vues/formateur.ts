/**
 * Espace formateur : mot de passe de l'animateur, puis « Ma salle » (code gardé sur l'appareil),
 * l'envoi, la liste des contenus, la projection, et l'état des relais. L'appareil du formateur
 * fait foi : il republie l'état à chaque ouverture et toutes les 5 minutes.
 */
import { blockMessage, currentFailures, isUnlocked, lock, unlock } from '../acces';
import { adresseCourte, adresseSalle, dossier } from '../adresse';
import { decider, Debit, SORT_DECISION, validerCorps, validerEnvoi, type Corps } from '../boite';
import { partagePossible, PartageEcran } from '../capture';
import { dechiffrerFichier, dechiffrerPourMoi, exporterPublique, nouvellePaire } from '../chiffre';
import { garderFichier, garderPaire, idsFichiers, lireFichier, lirePaire, oublierFichier, oublierPaire } from '../coffre';
import { afficher, boutonCopier, h, heure, heureSecondes, icone } from '../dom';
import { adresseApercu, apercu, AVANCE_REDEPOT, deposer, deposerEnCache, obtenir, preparerFichier, tailleLisible, telechargerChiffre, type Progres } from '../fichiers';
import { ecrireFormateur, lireFormateur, type Recu, type SalleFormateur } from '../memoire';
import { delaisPresence, lirePresence, MAX_PRESENTS } from '../presence';
import {
  accuser,
  ajouterContenu,
  deviner,
  etatVide,
  expiration,
  fermer,
  fiches,
  majFiche,
  MAX_CARACTERES,
  MAX_TAILLE_SALLE,
  nouvelId,
  preparerContenu,
  rafraichir,
  regler,
  REGLAGE_DEFAUT,
  remonter,
  reprendre,
  supprimer,
  tailleDocuments,
  tirerCode,
  toutEffacer,
  type Contenu,
  type Etat,
  type Fiche,
  type ReglageEnvois,
  type TypeContenu,
} from '../modele';
import { Salle, sonderCodesPris } from '../salle';
import { carteContenu, compteContenus, etatRelais, NOM_TYPE, nomType, qrCode, resume, temoinDirect, type Chargeur } from './communs';
import { zoneJoindre } from './joindre';

const REPUBLICATION = 5 * 60 * 1000;
const ENTRETIEN = 60 * 1000;
const TITRE = 'Relais · Skazy Formation';

const LIBELLES_REGLAGE: Record<ReglageEnvois, string> = {
  ferme: 'Fermés',
  formateur: 'Au formateur seulement',
  valides: 'À la salle après validation',
  tous: 'À la salle directement',
};

export function vueFormateur(): () => void {
  let arret: () => void = () => {};
  let fini = false;
  const lancer = (fn: () => () => void) => {
    arret();
    arret = fini ? () => {} : fn();
  };

  const ouvrirConsole = async () => {
    const gardee = lireFormateur();
    if (gardee) return lancer(() => consoleFormateur(gardee, recommencer, deconnecter));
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
    lancer(() => consoleFormateur(salle, recommencer, deconnecter));
  };
  const recommencer = () => void ouvrirConsole();
  /** Déconnexion : l'accès est effacé, la console se coupe, la salle reste ouverte. */
  const deconnecter = (code: string) => {
    lock();
    lancer(() => {
      formulaireMotDePasse(
        () => void ouvrirConsole(),
        `Vous êtes déconnecté. La salle ${code} reste ouverte : les apprenants gardent ses contenus. Sur ce navigateur, Quiz redemandera aussi le mot de passe.`,
      );
      return () => {};
    });
  };

  if (isUnlocked()) void ouvrirConsole();
  else formulaireMotDePasse(() => void ouvrirConsole());

  return () => {
    fini = true;
    arret();
  };
}

function formulaireMotDePasse(ouvert: () => void, annonce = '') {
  const champ = h('input', { id: 'mdp', type: 'password', autocomplete: 'current-password', required: true, 'aria-describedby': 'mdp-erreur' });
  const erreur = h('p', { id: 'mdp-erreur', class: 'erreur', role: 'alert' }, blockMessage(currentFailures(), Date.now()));
  const bouton = h('button', { type: 'submit', class: 'bouton' }, 'Entrer');
  afficher(
    h(
      'section',
      { class: 'accueil' },
      h('img', { src: './favicon.svg', width: 72, height: 72, alt: '' }),
      h('h1', {}, 'Espace formateur'),
      annonce ? h('p', { class: 'annonce-deconnexion', role: 'status' }, annonce) : null,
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

function consoleFormateur(memoire: SalleFormateur, recommencer: () => void, deconnecter: (code: string) => void): () => void {
  const { code } = memoire;
  let mien: Etat = rafraichir(memoire.etat);
  let recus: Recu[] = memoire.recus ?? [];
  let attente: Recu[] = memoire.attente ?? [];
  const traites = new Set(memoire.traites ?? []);
  const debit = new Debit();
  const adresse = adresseSalle(location, code);
  let fermee = false;
  /** Reçus et envois à valider arrivés pendant que l'onglet était caché. */
  const nonVus = new Set<string>();

  const sauver = () => {
    if (!fermee) ecrireFormateur({ code, etat: mien, recus, attente, traites: [...traites].slice(-500) });
  };
  const publier = (etat: Etat, periodique = false) => {
    mien = etat;
    sauver();
    salle.publier(etat, periodique);
    rendre();
  };

  /** Le formateur lit d'abord son coffre (ses documents, ceux qu'il a récupérés), puis les serveurs. */
  const charger: Chargeur = async (f: Fiche, progres: Progres) => {
    const garde = await lireFichier(f.id);
    if (garde) {
      try {
        const clair = await dechiffrerFichier(garde, f.k, f.e);
        deposerEnCache(f, clair);
        return clair;
      } catch {
        /* abîmé : on passe par le réseau */
      }
    }
    return obtenir(f, progres);
  };

  // Paire de clés de la salle : la clé publique est publiée pour les envois réservés au formateur.
  const paire: Promise<CryptoKeyPair | null> = (async () => {
    try {
      let p = await lirePaire(code);
      if (!p) {
        p = await nouvellePaire();
        await garderPaire(code, p);
      }
      const cle = await exporterPublique(p.publicKey);
      if (!fermee && (mien.cle?.x !== cle.x || mien.cle?.y !== cle.y)) publier(regler(mien, { cle }));
      return p;
    } catch {
      return null;
    }
  })();

  // Saisie
  const saisie = h('textarea', { id: 'saisie', rows: 4, maxlength: MAX_CARACTERES, 'aria-describedby': 'saisie-aide' });
  const choixType = h(
    'select',
    { id: 'type', 'aria-label': 'Type du contenu' },
    h('option', { value: 'auto' }, 'Type : automatique'),
    h('option', { value: 'lien' }, 'Lien'),
    h('option', { value: 'texte' }, 'Texte'),
    h('option', { value: 'code' }, 'Code'),
  );
  const compteur = h('span', { class: 'compteur', 'aria-live': 'polite' });
  const message = h('p', { class: 'message', role: 'status' });
  const boutonEnvoyer = h('button', { type: 'button', class: 'bouton' }, 'Envoyer');
  const joindre = zoneJoindre('joindre', (m) => (message.textContent = m), () => majSaisie(), 'Joindre');
  const majSaisie = () => {
    const t = saisie.value.trim();
    const docs = joindre.fichiers().length;
    compteur.textContent = `${saisie.value.length} / ${MAX_CARACTERES}`;
    choixType.hidden = docs > 0;
    choixType.options[0].textContent = t ? `Type : ${NOM_TYPE[deviner(t)].toLowerCase()} (automatique)` : 'Type : automatique';
    etiquetteSaisie.textContent = docs ? 'Une légende pour les documents (facultative)' : 'Un lien, un texte ou un extrait de code';
  };
  const etiquetteSaisie = h('label', { for: 'saisie', class: 'etiquette' }, 'Un lien, un texte ou un extrait de code');
  let envoiEnCours = false;
  const envoyer = async () => {
    if (envoiEnCours) return;
    const t = saisie.value.trim();
    const choisis = joindre.fichiers();
    if (!t && !choisis.length) {
      message.textContent = 'Écrivez d’abord un lien, un texte ou un extrait de code, ou joignez des documents.';
      saisie.focus();
      return;
    }
    try {
      let contenu: Contenu;
      if (choisis.length) {
        const total = choisis.reduce((n, f) => n + f.size, 0);
        if (tailleDocuments(mien) + total > MAX_TAILLE_SALLE)
          throw new Error(
            `La salle dépasserait ${tailleLisible(MAX_TAILLE_SALLE)} de documents en ligne. Supprimez d’anciens documents, ou déposez celui-ci sur un Drive et envoyez le lien.`,
          );
        envoiEnCours = true;
        boutonEnvoyer.disabled = true;
        joindre.activer(false);
        const parts = choisis.map(() => 0);
        const afficherProgres = () =>
          (message.textContent = `Dépôt de ${choisis.length > 1 ? `${choisis.length} documents` : 'du document'}… ${Math.round((parts.reduce((a, b) => a + b, 0) / choisis.length) * 100)} %`);
        afficherProgres();
        const prets = await Promise.all(
          choisis.map(async (f, i) => {
            const pret = await preparerFichier(code, f, (x) => {
              parts[i] = x;
              afficherProgres();
            });
            deposerEnCache(pret.fiche, new Uint8Array(await f.arrayBuffer()));
            return pret;
          }),
        );
        for (const p of prets) await garderFichier(p.fiche.id, p.chiffre);
        contenu = preparerContenu(t, 'documents', { docs: prets.map((p) => p.fiche) });
      } else {
        const type = choixType.value === 'auto' ? deviner(t) : (choixType.value as TypeContenu);
        contenu = preparerContenu(t, type);
      }
      const { etat, retires } = ajouterContenu(mien, contenu);
      publier(etat);
      saisie.value = '';
      choixType.value = 'auto';
      joindre.vider();
      majSaisie();
      message.textContent = retires
        ? `Envoyé. ${retires > 1 ? `Les ${retires} plus anciens contenus ont été retirés` : 'Le plus ancien contenu a été retiré'} (30 au plus).`
        : 'Envoyé à la salle.';
      saisie.focus();
    } catch (e) {
      message.textContent = (e as Error).message;
    } finally {
      envoiEnCours = false;
      boutonEnvoyer.disabled = false;
      joindre.activer(true);
    }
  };
  boutonEnvoyer.addEventListener('click', () => void envoyer());
  saisie.addEventListener('input', majSaisie);
  saisie.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      void envoyer();
    }
  });
  majSaisie();

  // Liste des contenus envoyés
  const liste = h('ol', { class: 'envoyes' });
  const compte = h('span', { class: 'compte' });
  const jauge = h('p', { class: 'aide jauge' });
  const effacerTout = h(
    'button',
    {
      type: 'button',
      class: 'lien-action',
      onclick: () => {
        if (confirm('Effacer tous les contenus de la salle, chez tous les apprenants ?')) {
          publier(toutEffacer(mien));
          void nettoyerCoffre();
        }
      },
    },
    'Tout effacer',
  );

  // Envois des apprenants : à valider, et reçus
  const blocAttente = h('section', { class: 'panneau boite', hidden: true, 'aria-labelledby': 'titre-attente' });
  const blocRecus = h('section', { class: 'panneau boite', hidden: true, 'aria-labelledby': 'titre-recus' });

  const retirer = (liste: Recu[], id: string) => liste.filter((r) => r.id !== id);
  const rendreBoite = () => {
    blocAttente.hidden = !attente.length;
    blocAttente.replaceChildren(
      h('div', { class: 'titre-liste titre-liste--haut' }, h('h2', { id: 'titre-attente' }, 'À valider'), h('span', { class: 'badge' }, String(attente.length))),
      h('p', { class: 'aide' }, 'Envois des apprenants pour toute la salle : rien n’est publié sans votre accord.'),
      h(
        'div',
        { class: 'flux' },
        ...attente.map((r) =>
          carteContenu(r.contenu, {
            nonVu: nonVus.has(r.id),
            charger,
            discret: true,
            actions: [
              h(
                'button',
                {
                  type: 'button',
                  class: 'bouton bouton--contour bouton--petit',
                  'aria-label': `Refuser : ${resume(r.contenu).slice(0, 60)}`,
                  onclick: () => {
                    attente = retirer(attente, r.id);
                    nonVus.delete(r.id);
                    publier(accuser(mien, r.id, 'x'));
                    void nettoyerCoffre();
                  },
                },
                'Refuser',
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'bouton bouton--petit',
                  'aria-label': `Publier : ${resume(r.contenu).slice(0, 60)}`,
                  onclick: () => {
                    attente = retirer(attente, r.id);
                    nonVus.delete(r.id);
                    publier(accuser(ajouterContenu(mien, { ...r.contenu, id: nouvelId(), h: Date.now() }).etat, r.id, 'p'));
                    void entretenir();
                  },
                },
                'Publier',
              ),
            ],
          }),
        ),
      ),
    );
    blocRecus.hidden = !recus.length;
    blocRecus.replaceChildren(
      h('div', { class: 'titre-liste titre-liste--haut' }, h('h2', { id: 'titre-recus' }, 'Reçus'), h('span', { class: 'badge' }, String(recus.length))),
      h('p', { class: 'aide' }, 'Envoyés pour vous seul : gardés sur cet appareil, jamais publiés sans votre accord.'),
      h(
        'div',
        { class: 'flux' },
        ...recus.map((r) =>
          carteContenu(r.contenu, {
            nonVu: nonVus.has(r.id),
            charger,
            actions: [
              h(
                'button',
                {
                  type: 'button',
                  class: 'lien-action',
                  'aria-label': `Supprimer le reçu : ${resume(r.contenu).slice(0, 60)}`,
                  onclick: () => {
                    recus = retirer(recus, r.id);
                    nonVus.delete(r.id);
                    sauver();
                    rendre();
                    void nettoyerCoffre();
                  },
                },
                'Supprimer',
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'bouton bouton--doux bouton--petit',
                  'aria-label': `Partager avec la salle : ${resume(r.contenu).slice(0, 60)}`,
                  onclick: (ev) => {
                    publier(ajouterContenu(mien, { ...r.contenu, id: nouvelId(), h: Date.now() }).etat);
                    void entretenir();
                    (ev.currentTarget as HTMLButtonElement).textContent = 'Partagé';
                  },
                },
                'Partager avec la salle',
              ),
            ],
          }),
        ),
      ),
    );
  };

  /** Titre de l'onglet : les envois à valider, plus les reçus arrivés pendant que l'onglet était caché. */
  const titre = () => {
    const n = attente.length + recus.filter((r) => nonVus.has(r.id)).length;
    document.title = (n ? `(${n}) ` : '') + TITRE;
  };

  /** Ligne de la liste : le texte, ou les deux premières lignes d'un extrait de code. */
  const texteLigne = (c: Contenu) => (c.type === 'code' ? c.t.split('\n').slice(0, 2).join('\n') : resume(c));
  const boutonIcone = (nom: string, aide: string, id: string, action: () => void) =>
    h('button', { type: 'button', class: 'bouton-icone bouton-icone--petit', 'aria-label': nom, title: aide, onclick: action }, icone(id, 15));

  const rendre = () => {
    compte.textContent = compteContenus(mien.contenus.length);
    effacerTout.hidden = !mien.contenus.length;
    const taille = tailleDocuments(mien);
    jauge.hidden = !taille;
    jauge.textContent = `Documents en ligne : ${tailleLisible(taille)} sur ${tailleLisible(MAX_TAILLE_SALLE)}`;
    choixReglage.value = mien.envois ?? REGLAGE_DEFAUT;
    rendreBoite();
    titre();
    if (!mien.contenus.length) {
      liste.replaceChildren(h('li', { class: 'vide' }, 'Rien d’envoyé pour l’instant.'));
      return;
    }
    liste.replaceChildren(
      ...mien.contenus.map((c, i) => {
        const r = resume(c);
        return h(
          'li',
          {},
          h('span', { class: 'badge' }, nomType(c)),
          c.de && h('span', { class: 'auteur' }, c.de),
          h('span', { class: `t${c.type === 'code' ? ' t--code' : ''}`, title: c.type === 'documents' ? r : c.t }, texteLigne(c)),
          h('time', { class: 'heure' }, heure(c.h)),
          h(
            'span',
            { class: 'actions' },
            i > 0 && boutonIcone(`Renvoyer en haut : ${r.slice(0, 60)}`, 'Renvoyer en haut', 'i-arrow-up', () => publier(remonter(mien, c.id))),
            boutonIcone(`Supprimer : ${r.slice(0, 60)}`, 'Supprimer', 'i-trash-can', () => {
              publier(supprimer(mien, c.id));
              void nettoyerCoffre();
            }),
          ),
        );
      }),
    );
  };

  // Réglage des envois des apprenants
  const choixReglage = h(
    'select',
    {
      id: 'reglage-envois',
      onchange: () => publier(regler(mien, { envois: choixReglage.value as ReglageEnvois })),
    },
    ...(Object.keys(LIBELLES_REGLAGE) as ReglageEnvois[]).map((r) => h('option', { value: r }, LIBELLES_REGLAGE[r])),
  );

  // Partage d'écran (spec 003) : une image quand l'écran change, par les relais MQTT.
  const blocEcran = h('div', { class: 'bloc-ecran' });
  let partage: PartageEcran | null = null;
  const arreterPartage = () => partage?.arreter();
  const rendreEcran = (etatPartage = '') => {
    if (!partagePossible()) {
      blocEcran.replaceChildren(h('p', { class: 'aide' }, 'Partage d’écran : depuis un ordinateur.'));
      return;
    }
    if (!partage) {
      blocEcran.replaceChildren(
        h('button', { type: 'button', class: 'bouton bouton--doux bouton--petit', onclick: () => void partager() }, 'Partager mon écran'),
        h('p', { class: 'aide', role: 'status' }, etatPartage || 'Visible par qui a le code. Partagez plutôt une fenêtre que l’écran entier.'),
      );
      return;
    }
    blocEcran.replaceChildren(
      partage.video,
      h('p', { class: 'aide', role: 'status' }, etatPartage || 'Écran partagé · en attente de la première image'),
      h('button', { type: 'button', class: 'bouton bouton--petit', onclick: arreterPartage }, 'Arrêter le partage'),
    );
  };
  const partager = async () => {
    if (partage) return;
    const p = new PartageEcran({
      onImage: (image) => {
        if (partage !== p) return;
        salle.publierEcran(image);
        const statut = blocEcran.querySelector('[role="status"]');
        if (statut) statut.textContent = `Écran partagé · dernière image à ${heureSecondes(image.n)}`;
      },
      onFin: () => {
        if (partage !== p) return;
        partage = null;
        salle.publierEcran(null);
        if (!fermee) publier(regler(mien, { ecran: undefined }));
        rendreEcran();
      },
    });
    try {
      partage = p;
      await p.demarrer();
      publier(regler(mien, { ecran: Date.now() }));
      rendreEcran();
    } catch {
      partage = null;
      rendreEcran('Partage annulé ou refusé par le navigateur.');
    }
  };
  rendreEcran();

  // Apprenants connectés (spec 004) : identifiants d'appareils vus depuis 90 s.
  const presence = new Map<string, number>();
  const presents = h('p', { class: 'presents' });
  const majPresents = () => {
    const limite = Date.now() - delaisPresence().fenetre;
    for (const [ap, t] of presence) if (t < limite) presence.delete(ap);
    const n = presence.size;
    presents.textContent = n ? `${n} appareil${n > 1 ? 's' : ''} connecté${n > 1 ? 's' : ''}` : 'Aucun appareil connecté pour l’instant';
  };
  const signeDeVie = (texte: string) => {
    const ap = lirePresence(texte);
    if (!ap || (!presence.has(ap) && presence.size >= MAX_PRESENTS)) return;
    const nouveau = !presence.has(ap);
    presence.set(ap, Date.now());
    if (nouveau) majPresents();
  };
  majPresents();

  // Ma salle
  const relais = etatRelais();
  const projeter = () => ouvrirProjection(code, adresse, () => mien, charger);
  const panneauEnvoi = h(
    'section',
    { class: 'panneau panneau-formateur' },
    h('h1', {}, 'Envoyer à la salle'),
    etiquetteSaisie,
    saisie,
    joindre.pastilles,
    h('div', { class: 'envoi' }, joindre.bouton, choixType, h('span', { class: 'envoi__fin' }, compteur, boutonEnvoyer)),
    h('p', { id: 'saisie-aide', class: 'aide' }, 'Ctrl+Entrée envoie. Glissez des documents ici ou collez une capture d’écran. Visible par toute personne qui a le code : n’envoyez pas de mot de passe personnel.'),
    message,
  );
  joindre.brancher(panneauEnvoi, saisie);
  const panneauContenus = h(
    'section',
    { class: 'panneau', 'aria-labelledby': 'titre-contenus' },
    h('div', { class: 'titre-liste titre-liste--haut' }, h('h2', { id: 'titre-contenus' }, 'Contenus de la salle'), compte, effacerTout),
    jauge,
    liste,
  );
  afficher(
    h(
      'div',
      { class: 'page-formateur' },
      h('div', { class: 'colonne-principale' }, panneauEnvoi, blocAttente, blocRecus, panneauContenus),
      h(
        'aside',
        { class: 'panneau salle-carte' },
        h('div', { class: 'salle-carte__haut' }, h('h2', {}, 'Ma salle'), presents),
        qrCode(adresse, `QR code de la salle ${code}`),
        h('p', { class: 'gros-code', 'aria-label': `Code ${code.split('').join(' ')}`, title: 'Le même code sert d’une séance à l’autre, tant que la salle n’est pas fermée.' }, code),
        h('p', { class: 'adresse' }, adresseCourte(adresse)),
        h('div', { class: 'boutons' }, h('button', { type: 'button', class: 'bouton', onclick: projeter }, 'Projeter'), boutonCopier(() => adresse, 'bouton bouton--doux')),
        h('section', { class: 'salle-section', 'aria-labelledby': 'titre-partage' }, h('h3', { id: 'titre-partage' }, 'Partage d’écran'), blocEcran),
        h('section', { class: 'salle-section reglage' }, h('h3', {}, h('label', { for: 'reglage-envois' }, 'Envois des apprenants')), choixReglage),
        h(
          'div',
          { class: 'salle-carte__pied' },
          relais.bloc,
          h(
            'div',
            { class: 'salle-carte__liens' },
            h('button', { type: 'button', class: 'lien-action', onclick: () => deconnecter(code) }, 'Se déconnecter'),
            h(
              'button',
              {
                type: 'button',
                class: 'lien-action',
                onclick: () => {
                  if (!confirm(`Fermer la salle ${code} ? Les contenus sont effacés chez tous les apprenants et le code est libéré.`)) return;
                  arreterPartage();
                  publier(fermer(mien));
                  fermee = true;
                  ecrireFormateur(null);
                  recus = [];
                  attente = [];
                  void oublierPaire(code);
                  void nettoyerCoffre();
                  window.setTimeout(() => salle.fermer(), 4000);
                  document.title = TITRE;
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
      ),
    ),
  );

  /** Documents encore utiles : ceux de la salle, des reçus et des envois à valider. */
  const fichesUtiles = () => [...fiches(mien), ...[...recus, ...attente].flatMap((r) => r.contenu.docs ?? [])];

  /** Efface du coffre les documents qui ne servent plus. */
  const nettoyerCoffre = async () => {
    const utiles = new Set(fermee ? [] : fichesUtiles().map((f) => f.id));
    for (const id of await idsFichiers()) if (!utiles.has(id)) await oublierFichier(id);
  };

  /** Récupère les documents d'un apprenant dans le coffre (vérifiés), pour les redéposer avant leur expiration. */
  const recuperer = async (docs: Fiche[]) => {
    for (const f of docs) {
      try {
        const chiffre = await telechargerChiffre(f);
        deposerEnCache(f, await dechiffrerFichier(chiffre, f.k, f.e));
        await garderFichier(f.id, chiffre);
      } catch {
        /* resté sur les serveurs : l'apprenant l'y a déposé pour 3 h */
      }
    }
  };

  // Redépôt des documents avant l'expiration des 3 h : l'appareil du formateur les garde.
  let entretien = false;
  const entretenir = async () => {
    if (entretien || fermee) return;
    entretien = true;
    try {
      for (const f of fichesUtiles()) {
        if (fermee || expiration(f) - Date.now() > AVANCE_REDEPOT) continue;
        const chiffre = await lireFichier(f.id);
        if (!chiffre) continue;
        try {
          const nouvelle: Fiche = { ...f, src: await deposer(code, chiffre) };
          const remplacer = (l: Recu[]) =>
            l.map((r) => (r.contenu.docs?.some((x) => x.id === f.id) ? { ...r, contenu: { ...r.contenu, docs: r.contenu.docs.map((x) => (x.id === f.id ? nouvelle : x)) } } : r));
          recus = remplacer(recus);
          attente = remplacer(attente);
          const maj = majFiche(mien, nouvelle);
          if (maj !== mien) publier(maj);
          else {
            sauver();
            rendre();
          }
        } catch {
          /* réessayé à la prochaine minute */
        }
      }
    } finally {
      entretien = false;
    }
  };

  /** Un envoi d'apprenant arrive dans la boîte. */
  const traiterEnvoi = async (texte: string) => {
    if (fermee) return;
    let brut: unknown;
    try {
      brut = JSON.parse(texte);
    } catch {
      return;
    }
    const envoi = validerEnvoi(brut, code);
    if (!envoi || traites.has(envoi.id)) return;
    traites.add(envoi.id);
    let corps: Corps | null = envoi.corps ?? null;
    if (envoi.pour === 'formateur') {
      const p = await paire;
      const clair = p && envoi.x ? await dechiffrerPourMoi(p.privateKey, envoi.x) : null;
      try {
        corps = clair ? validerCorps(JSON.parse(clair)) : null;
      } catch {
        corps = null;
      }
    }
    if (!corps || fermee) return;
    if (!debit.accepter(envoi.ap)) {
      publier(accuser(mien, envoi.id, 'd'));
      return;
    }
    const decision = decider(envoi.pour, mien.envois ?? REGLAGE_DEFAUT);
    const recu: Recu = { id: envoi.id, contenu: { ...corps.contenu, id: nouvelId(), h: Date.now() } };
    let etat = mien;
    if (decision === 'recevoir') recus = [recu, ...recus].slice(0, 100);
    else if (decision === 'attendre') attente = [...attente, recu].slice(-100);
    else if (decision === 'publier') etat = ajouterContenu(etat, recu.contenu).etat;
    if (decision !== 'refuser' && document.visibilityState !== 'visible') nonVus.add(envoi.id);
    publier(accuser(etat, envoi.id, SORT_DECISION[decision]));
    if (decision !== 'refuser' && recu.contenu.docs) void recuperer(recu.contenu.docs);
  };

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
    onEnvoi: (texte) => void traiterEnvoi(texte),
    onPresence: signeDeVie,
  });
  const minuteurPresents = window.setInterval(majPresents, Math.min(5000, delaisPresence().fenetre / 4));
  // À chaque ouverture : l'état de l'appareil fait foi et répare les relais. Un partage d'écran
  // interrompu (page rechargée) est terminé.
  if (mien.ecran) {
    mien = regler(mien, { ecran: undefined });
    salle.publierEcran(null);
  }
  publier(mien);
  relais.maj(salle);
  temoin = temoinDirect(salle);
  void entretenir();
  const minuteur = window.setInterval(() => {
    if (!fermee) publier(rafraichir(mien), true);
  }, REPUBLICATION);
  const minuteurEntretien = window.setInterval(() => void entretenir(), ENTRETIEN);
  let effacement: number | undefined;
  const reveil = () => {
    if (document.visibilityState === 'visible' && !fermee) {
      salle.relire();
      publier(rafraichir(mien), true);
      void entretenir();
      if (nonVus.size) {
        window.clearTimeout(effacement);
        effacement = window.setTimeout(() => {
          nonVus.clear();
          rendre();
        }, 4000);
      }
    }
  };
  document.addEventListener('visibilitychange', reveil);
  addEventListener('online', reveil);
  saisie.focus({ preventScroll: true });

  return () => {
    window.clearInterval(minuteur);
    window.clearInterval(minuteurEntretien);
    window.clearInterval(minuteurPresents);
    window.clearTimeout(effacement);
    document.removeEventListener('visibilitychange', reveil);
    removeEventListener('online', reveil);
    temoin?.arret();
    arreterPartage();
    document.title = TITRE;
    // Salle fermée : le minuteur laisse d'abord partir l'état fermé vers les relais.
    if (!fermee) salle.fermer();
  };
}

/** Projection plein écran : QR géant, adresse, code en gros, dernier contenu envoyé (une image en grand). */
function ouvrirProjection(code: string, adresse: string, etat: () => Etat, charger: Chargeur) {
  const precedent = document.activeElement as HTMLElement | null;
  const dernier = h('b', {});
  const image = h('div', { class: 'projection__image', hidden: true });
  const ecranEnDirect = h('p', { class: 'projection__ecran', hidden: true }, h('span', { class: 'point-direct', 'aria-hidden': 'true' }), 'Écran partagé en direct sur les appareils');
  let montre = '';
  const majDernier = () => {
    ecranEnDirect.hidden = !etat().ecran;
    const c = etat().contenus[0];
    dernier.textContent = c ? resume(c) : 'rien pour l’instant';
    const f = c?.docs?.find((x) => apercu(x.nom) === 'image');
    if ((f?.id ?? '') === montre) return;
    montre = f?.id ?? '';
    image.hidden = true;
    image.replaceChildren();
    if (!f) return;
    void charger(f, () => {})
      .then((clair) => {
        const url = montre === f.id ? adresseApercu(clair) : null;
        if (!url) return;
        image.replaceChildren(h('img', { src: url, alt: f.nom }));
        image.hidden = false;
      })
      .catch(() => {});
  };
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
      ecranEnDirect,
      h('p', { class: 'dernier' }, 'Dernier envoi : ', dernier),
      image,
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
