# AGENTS.md : Relais · Skazy Formation

Consignes pour les agents de code (Claude Code, Codex, Copilot…) et pour les humains qui travaillent sur ce dépôt.

## Le projet

Relais fait arriver un lien, un texte ou un extrait de code sur le téléphone ou le PC de chaque apprenant en quelques secondes, pendant une formation. Une **salle** = un code à 4 chiffres. Trois entrées, une seule fois par jour : QR code, adresse (`gharel.github.io/relais/4821`) ou code tapé sur l’accueil. Ensuite la salle est mémorisée jusqu’à minuit et la connexion maintenue.

Outil de Skazy Formation, rangé dans les **Outils généraux** de https://gharel.github.io/pro/ (couleur rose). Publication : https://gharel.github.io/relais/ (GitHub Pages).

État : **spécifié, pas encore codé**. Spec : `docs/specs/001-relais.md`. Maquettes : `maquette/index.html` (téléphone, formateur, projection), `maquette/web.html` (PC de l’apprenant), `maquette/icones.html` (icône retenue : B, l’avion en papier).

## Pile (ADR 0001)

- Vite + TypeScript, sans framework. Vitest pour les unités, Playwright pour les parcours.
- Aucun serveur à nous : transport MQTT sur WebSocket repris de Quiz (`../quiz/src/live/transport.ts`), diffusé sur **tous les relais à la fois**, plus ntfy.sh (HTTP, port 443). Liste et règles dans la spec, section « Relais réseau ».
- QR code : paquet `qrcode`, comme Quiz.
- Hébergement GitHub Pages : `/relais/4821` est servi par `404.html`, qui lit le code dans le chemin. Aucun code ne dépend de l’adresse (chemins relatifs, QR calculé depuis la page ouverte), pour passer plus tard à une adresse plus courte.

## Commandes (prévues)

| Commande        | Rôle                                         |
| --------------- | -------------------------------------------- |
| `npm run dev`   | Serveur de développement                     |
| `npm test`      | Tests unitaires Vitest                       |
| `npm run e2e`   | Parcours Playwright (muets)                  |
| `npm run build` | Vérification TypeScript et build `dist/`     |

Avant chaque commit : `npm test` et `npm run build`. Un push sur `main` déploiera https://gharel.github.io/relais/.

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
- **Typographie** : apostrophe ’, guillemets « », espace insécable avant `: ; ! ?` et `·`, pas de tiret cadratin.
- **Page Perso** : pas concernée (outil Skazy). À la publication, mettre à jour la carte de /pro/ : lien, « Ouvrir » et entrée de l’accès direct (voir l’AGENTS.md de `pro`).
- Fins de ligne CRLF (`core.autocrlf=true`). Sous Git Bash, `sed -i` les retire : les rétablir avant de commiter.
