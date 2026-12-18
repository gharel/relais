# AGENTS.md : Relais · Skazy Formation

Consignes pour les agents de code (Claude Code, Codex, Copilot…) et pour les humains qui travaillent sur ce dépôt.

## Le projet

Relais fait arriver un lien, un texte, un extrait de code ou des documents sur le téléphone ou le PC de chaque apprenant en quelques secondes, pendant une formation ; l’apprenant peut aussi envoyer à la salle (après validation du formateur, par défaut) ou au formateur seul. Une **salle** = un code à 4 chiffres. Trois entrées, une seule fois par jour : QR code, adresse (`gharel.github.io/relais/4821`) ou code tapé sur l’accueil. Ensuite la salle est mémorisée jusqu’à minuit et la connexion maintenue.

Outil de Skazy Formation, rangé dans les **Outils généraux** de https://gharel.github.io/pro/ (couleur rose). Publication : https://gharel.github.io/relais/ (GitHub Pages).

État : **1.3.2 publiée le 18 décembre 2026** (specs `docs/specs/001-relais.md`, `002-documents-et-envois.md`, `003-partage-ecran.md` et `004-retouches-et-presence.md` codées). Espace formateur : `#formateur`. Maquettes d’origine : `maquette/index.html` (téléphone, formateur, projection), `maquette/web.html` (PC de l’apprenant), `maquette/icones.html` (icône retenue : B, l’avion en papier).

## Pile (ADR 0001)

- Vite + TypeScript, sans framework. Vitest pour les unités, Playwright pour les parcours.
- Aucun serveur à nous : transport MQTT sur WebSocket repris de Quiz (`../quiz/src/live/transport.ts`), diffusé sur **tous les relais à la fois**, plus deux serveurs ntfy publics (HTTP, port 443 ; **pas ntfy.sh**, qui refuse les envois des pages web). Liste et règles dans la spec, section « Relais réseau », et `src/reseau.ts`.
- Écran partagé : images JPEG en morceaux de 32 Ko au plus sur les relais MQTT (sauf TBMQ), un seul relais écouté par apprenant (spec 003).
- Appareils connectés : signe de vie de chaque apprenant toutes les 30 s sur les relais MQTT (non conservé), compté sur 90 s par le formateur (spec 004).
- Documents : pièces jointes des deux serveurs ntfy, chiffrées dans le navigateur (ADR 0002) ; l’appareil du formateur les garde et les redépose avant les 3 h d’expiration.
- QR code : paquet `qrcode`, comme Quiz.
- Hébergement GitHub Pages : `/relais/4821` est servi par `404.html`, qui lit le code dans le chemin. Aucun code ne dépend de l’adresse (chemins relatifs, QR calculé depuis la page ouverte), pour passer plus tard à une adresse plus courte.

## Code

```
src/modele.ts       État de la salle : types, validation, ajout, suppression, version, limites (logique pure)
src/adresse.ts      Lecture du code dans l’adresse (#4821, ?4821, /4821) et adresse du QR, sans adresse en dur
src/reseau.ts       Les 8 relais : canaux MQTT et ntfy, reconnexion à délai croissant (30 s au plus)
src/paquets.ts      Découpage et compression de l’état pour ntfy (messages < 4 Ko)
src/salle.ts        Une salle sur tous les relais : garde la plus haute version ; boîte des envois ; sonde des codes pris
src/boite.ts        Envois des apprenants : format, validation, décision selon le réglage, débit (logique pure)
src/chiffre.ts      AES-GCM des documents, ECDH P-256 des envois réservés au formateur (WebCrypto)
src/fichiers.ts     Dépôt et téléchargement des documents chiffrés sur ntfy, types autorisés, aperçu sûr
src/ecran.ts        Écran partagé : découpage et réassemblage des images, changement d’écran, débit (logique pure)
src/capture.ts      Capture de l’écran du formateur (getDisplayMedia, minuteur dans un Worker)
src/presence.ts     Signes de vie des apprenants : format, validation, délais (logique pure)
src/coffre.ts       IndexedDB : documents et paire de clés gardés par l’appareil du formateur
src/faux-reseau.ts  Faux relais des tests (BroadcastChannel), actif seulement si window.__RELAIS_FAUX__
src/memoire.ts      Salle de l’apprenant jusqu’à minuit, salle du formateur jusqu’à « Fermer la salle »
src/acces.ts        Mot de passe de l’animateur (copie de quiz/src/lib/access.ts ; accès ouvert dans Quiz valable ici)
src/theme.ts        Thème commun aux outils
src/vues/           Accueil, salle de l’apprenant, espace formateur (et projection), choix des documents (joindre.ts)
public/404.html     /relais/4821 → /relais/#4821 sur GitHub Pages
outils/serveur-pages.mjs  Serveur local qui imite GitHub Pages, pour les tests de parcours
```

## Commandes

| Commande        | Rôle                                         |
| --------------- | -------------------------------------------- |
| `npm run dev`   | Serveur de développement                     |
| `npm test`      | Tests unitaires Vitest                       |
| `npm run e2e`   | Parcours Playwright (muets, faux relais)     |
| `npm run build` | Vérification TypeScript et build `dist/`     |

Avant chaque commit : `npm test`, `npm run build` et `npm run e2e`. Après un changement du transport, essai réel à la main : `RELAIS_RESEAU_REEL=1 npx playwright test reseau-reel`. Un push sur `main` déploie https://gharel.github.io/relais/ ; une version = un tag `vX.Y.Z` et une Release GitHub, puis le numéro dans `package.json`.

## Règles

- **En français** : identifiants, commentaires, textes affichés, messages de commit (Conventional Commits : `feat(salle): …`, `fix: …`).
- **Une spec validée avant le code** : une fonctionnalité = un fichier `docs/specs/NNN-nom.md` (modèle dans `docs/specs/README.md`). Une décision technique durable = un ADR dans `docs/adr/`.
- **Charte Skazy Formation** (comme Quiz et /pro/) : Georama, vert `#50967c` (texte blanc seulement sur `#3d7a62`), boutons en pilule, cartes de 16 px à barre de 6 px, badges en majuscules, pas d’emoji. Couleur de l’outil : rose `#ff7eb6` → `#d81b72` (texte `#b3125d` en clair, `#ff8fc2` en sombre). Jamais le logo « gh. ».
- **Icône** : `public/favicon.svg` = avion en papier blanc (Font Awesome Free, CC BY 4.0) sur le dégradé rose, arrondi 14/64. Copie exacte dans `pro/site/assets/img/outils/relais.svg` : modifier les deux ensemble.
- **Bandeau commun des outils** : pastille et nom à gauche ; à droite l’état « En direct », le lien « Les outils » (https://gharel.github.io/pro/), un filet et le logo Skazy Formation. Titre d’onglet « Relais · Skazy Formation », précédé du nombre de nouveautés non vues : « (2) Relais · Skazy Formation ».
- **Thème commun aux outils** : clé `skazy-outils:theme` du `localStorage` (système, clair, sombre), `<meta name="darkreader-lock" />`, même bouton et mêmes libellés que /pro/ (voir son AGENTS.md).
- **Accès formateur** : mot de passe de l’animateur, le même que Quiz et Mini-jeux (empreinte, jamais le mot de passe en clair dans le dépôt).
- **Robustesse avant tout** : un seul relais joignable doit suffire ; l’appareil du formateur fait foi et republie l’état ; l’apprenant garde l’état de plus haute version. Jamais de rechargement imposé.
- **Sécurité** : tout contenu affiché est échappé (pas de `innerHTML` avec un contenu reçu) ; les liens ne s’ouvrent qu’en `http(s)` ; un état reçu est validé (forme, tailles) avant affichage.
- **Tests muets** : Playwright avec `launchOptions: { args: ['--mute-audio'] }`. Relais ne joue aucun son ; s’il en joue un jour, rien quand `navigator.webdriver` est vrai.
- **Vérifier** à 360, 390, 820, 1280 et 1920 px, en clair et en sombre : pas de défilement horizontal, axe-core sans violation.
- **Typographie** : apostrophe ’, guillemets « », espace insécable avant `: ; ! ?` et `·`, pas de tiret cadratin. `src/typographie.test.ts` refuse une espace ordinaire avant `: ; ! ?` dans les chaînes des sources.
- **Page Perso** : pas concernée (outil Skazy). Carte sur /pro/ : lien, « Ouvrir » et entrée de l’accès direct (faits à la 1.0.0).
- Fins de ligne CRLF (`core.autocrlf=true`). Sous Git Bash, `sed -i` les retire : les rétablir avant de commiter.
