# 001 : Relais, partager un lien ou un texte avec la salle

**Statut** : validée le 17 décembre 2026, codée et publiée en 1.0.0 le 18 décembre 2026. Icône « avion en papier » retenue le 17 décembre.

Nom : **Relais** (retenu le 17 décembre 2026). Neuvième outil de Skazy Formation (page /pro/), aux couleurs du design system Skazy Formation.

## Besoin

En formation, faire arriver un lien ou un texte sur le téléphone ou le PC de chaque apprenant en quelques secondes, sans compte, sans appli à installer, sans demander de numéros ou d’adresses.

## Principe

Une **salle** = un code à 4 chiffres. Les apprenants l’ouvrent **une fois** au début de la journée ; ensuite, tout ce que le formateur envoie y apparaît en direct.

Trois façons d’entrer, qui mènent toutes à la même page :

1. **QR code** projeté → `https://gharel.github.io/relais/4821`.
2. **URL** tapée → `gharel.github.io/relais/4821`.
3. **Code** : `gharel.github.io/relais`, puis les 4 chiffres dans le champ d’accueil (comme Rejoindre dans Quiz).

## Adresse

Hébergement sur GitHub Pages, comme les autres outils : **`https://gharel.github.io/relais/`**.

- GitHub Pages ne réécrit pas les adresses : `/relais/4821` est servi par `404.html`, qui lit le code dans le chemin et affiche la salle. `?4821` et `#4821` sont acceptés aussi.
- Une adresse plus courte sera choisie plus tard (pistes vérifiées le 17 décembre 2026 : `skazy.pages.dev`, `skz.us.to`, `skazy.eu.cc`). Le code ne doit dépendre d’aucune adresse : chemins relatifs, adresse du QR calculée à partir de la page ouverte.

## Relais réseau

Aucun serveur à nous. Le transport de Quiz (`quiz/src/live/transport.ts`) est repris, mais en **diffusion sur tous les relais à la fois**, au lieu d’un relais désigné par le code :

| Relais | Type | Port |
|---|---|---|
| EMQX | MQTT sur WebSocket | 8084 |
| HiveMQ | MQTT sur WebSocket | 8884 |
| shiftr.io | MQTT sur WebSocket | 443 |
| Mosquitto | MQTT sur WebSocket | 8081 |
| TBMQ | MQTT sur WebSocket | 443 |
| ConnectMQ | MQTT sur WebSocket | 8084 |
| **ntfy.adminforge.de** | ntfy : HTTP + flux d’événements (cache 12 h au moins) | 443 : passe les pare-feu qui ne laissent sortir que le web |
| **push.tchncs.de** | ntfy, idem | 443 |

ntfy.sh, prévu au départ, refuse tout envoi venant d’une page web (403 « blocked », vérifié le 18 décembre 2026) : remplacé par ces deux serveurs ntfy publics (ADR 0001, avenant).

Règles :

- **Un seul message par salle** : l’état complet (liste des contenus, numéro de version croissant), publié en message **conservé** sur chaque relais MQTT et en dernier message sur chaque serveur ntfy (découpé en paquets de moins de 4 Ko, compressé). Qui arrive en retard reçoit tout d’un coup.
- **Le formateur écrit partout** ; un relais en panne n’empêche rien tant qu’un seul répond.
- **L’apprenant écoute tous les relais** et garde l’état de **plus haute version** ; les doublons sont ignorés. Reconnexion automatique.
- **L’appareil du formateur fait foi** : à chaque ouverture et toutes les 5 minutes, il republie l’état, ce qui répare un relais qui l’aurait perdu.
- Taille : 30 contenus au plus, 2 000 caractères par contenu, état ≤ 32 Ko (sous les limites des relais gratuits).
- Choix du code : tirage au hasard, puis vérification sur les relais qu’aucune salle n’est déjà active sous ce code (sonde reprise de Quiz).

## Ce que voit l’apprenant

- **Accueil** : un champ « Code de la salle » (4 chiffres, clavier numérique), bouton Rejoindre. Le code est aussi lu dans l’adresse (`/4821`, `?4821` ou `#4821` pour la copie GitHub Pages).
- **Salle** : les contenus, du plus récent au plus ancien. Le nouveau est surligné quelques secondes ; le titre de l’onglet affiche le nombre de nouveautés non vues : « (2) Relais ».
- **Lien** : titre (l’adresse elle-même), boutons **Ouvrir** et **Copier**.
- **Texte ou code** : affiché tel quel (police à chasse fixe pour le code), bouton **Copier**.
- Témoin discret : « En direct » / « Reconnexion… ». Hors connexion, le dernier état reçu reste lisible.

## Une seule entrée pour la journée

L’apprenant scanne ou tape le code **une seule fois** ; ensuite, Relais garde la salle et la connexion sans rien lui redemander.

- **Salle mémorisée** sur l’appareil (`localStorage`) jusqu’à minuit, ou jusqu’à « Fermer la salle » côté formateur. Rouvrir `gharel.github.io/relais`, l’onglet fermé ou le navigateur relancé, ramène directement dans la salle, sans code. Lien « Changer de salle » pour en sortir.
- **Connexion maintenue** : reconnexion automatique à chaque relais tombé (délai croissant, 30 s au plus), et relecture complète de l’état au retour sur l’onglet (`visibilitychange`, `pageshow`, `online`) : un téléphone mis en veille ou un PC sorti de veille rattrape tout ce qui est arrivé entre-temps.
- **Pas d’alerte inutile** : « Reconnexion… » n’apparaît qu’après 5 s sans aucun relais joignable.
- Sur PC, l’onglet peut rester ouvert toute la journée ; endormi par le navigateur (onglets en veille d’Edge, économiseur de mémoire de Chrome), il se remet à jour dès qu’on y revient.
- Aucun son, aucune vibration, aucune notification système.

## Ce que voit le formateur

Accès par le mot de passe de l’animateur (le même que Quiz et Mini-jeux).

- **Ma salle** : créée à la première visite, gardée sur l’appareil jusqu’à « Fermer la salle ». Le même code peut donc servir d’une séance à l’autre (QR imprimé ou puce NFC sur les tables).
- **Envoyer** : une zone de saisie et un bouton. Le type est deviné : une adresse seule → lien ; plusieurs lignes ou caractères de code → code ; sinon texte. Ctrl+Entrée envoie.
- **Liste** des contenus envoyés : Supprimer, Renvoyer en haut.
- **Projeter** : plein écran avec le QR code géant, l’URL courte et le code en gros, plus le dernier contenu envoyé.
- **Tout effacer** (après confirmation) et **Fermer la salle** (efface sur les relais et libère le code).
- État des relais : « 7 relais sur 8 joignables », détail au clic.

## Sécurité

- Les relais publics voient passer les contenus, et quiconque connaît le code peut lire la salle. Avertissement affiché à côté du bouton Envoyer : « Visible par toute personne qui a le code. N’envoyez pas de mot de passe personnel. »
- Risque accepté en version 1 : un apprenant malin pourrait publier un faux état sur le sujet de la salle. L’appareil du formateur le remplace à la republication suivante. Parade possible en version 2 : état signé par le formateur.

## Hors périmètre

Fichiers et images lourdes, chemin inverse apprenant → formateur (repris par la spec 002), comptes, historique sur plusieurs appareils du formateur, Bluetooth, AirDrop, notifications push, mode sans internet, domaine payant. Une puce NFC contenant l’URL de la salle fonctionne sans rien coder : simple conseil d’usage.

## Critères d’acceptation

- Un contenu envoyé apparaît en moins de 2 s chez un apprenant déjà connecté, et immédiatement chez qui arrive ensuite.
- Fermer puis rouvrir l’onglet, ou couper le réseau 2 minutes, ramène dans la salle avec tous les contenus, sans retaper le code.
- Avec 6 relais sur 8 coupés (simulés), tout fonctionne encore ; avec un seul serveur ntfy joignable aussi.
- Les trois entrées (QR, URL, code) mènent à la même salle, y compris l’adresse `/relais/4821` servie par `404.html`.
- iPhone (Brave) et Android : Copier et Ouvrir fonctionnent ; aucun débordement de 320 à 1440 px ; axe-core sans violation en clair et en sombre.
- Tests Playwright muets (`--mute-audio`).

## Questions ouvertes

1. Adresse courte définitive, à décider plus tard.

Réglé : couleur rose sur /pro/ (17 décembre 2026).
